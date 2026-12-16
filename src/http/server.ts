import { randomUUID } from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { OAuthHttpHandler } from '../auth/oauth-http.js';
import { publicPrincipal, type Principal } from '../auth/principal.js';
import type { AppContext } from '../context.js';
import { authenticateBearer } from '../context.js';
import { ConfigError } from '../errors.js';
import { createMcpServer } from '../mcp/server.js';
import { safeSummary } from '../redact.js';
import { SERVER_NAME, SERVER_VERSION } from '../version.js';

interface SessionRecord {
  transport: StreamableHTTPServerTransport;
  server: McpServer;
  sessionBinding: string;
  subject: string;
  lastSeen: number;
}

const SESSION_IDLE_MS = 30 * 60 * 1000;
const MAX_SESSIONS = 200;

/**
 * Static-token sessions bind to the exact token hash. OAuth sessions bind to the
 * client identity so a rotated access token from the same client keeps its session.
 */
function sessionBindingFor(principal: Principal): string {
  return principal.method === 'oauth' ? `oauth:${principal.clientId ?? 'unknown'}` : principal.credentialId;
}

function stripPort(host: string): string {
  if (host.startsWith('[')) {
    const end = host.indexOf(']');
    return end >= 0 ? host.slice(0, end + 1) : host;
  }
  const colon = host.lastIndexOf(':');
  return colon >= 0 && host.indexOf(':') === colon ? host.slice(0, colon) : host;
}

function isWildcardHost(host: string): boolean {
  return host === '0.0.0.0' || host === '::' || host === '[::]';
}

function isLoopbackHost(host: string): boolean {
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]';
}

export interface HttpServerHandle {
  readonly server: http.Server;
  readonly url: string;
  readonly port: number;
  close(): Promise<void>;
}

export async function startHttpServer(context: AppContext): Promise<HttpServerHandle> {
  const { config, logger } = context;
  if (!config.publicUrl && config.allowedHosts.length === 0 && !isLoopbackHost(config.host)) {
    throw new ConfigError('Binding HTTP to a non-loopback host needs FREEBUFF_MCP_PUBLIC_URL or FREEBUFF_MCP_ALLOWED_HOSTS, so incoming Host headers can be verified.');
  }

  const oauthHttp = new OAuthHttpHandler(config, context.oauth, logger);
  const sessions = new Map<string, SessionRecord>();
  let actualPort = config.port;
  const allowedExactHosts = new Set<string>();
  const allowedHostNames = new Set<string>();
  const allowedOrigins = new Set<string>();

  function addAllowedHost(raw: string): void {
    const value = raw.trim().toLowerCase();
    if (!value) return;
    allowedExactHosts.add(value);
    const name = stripPort(value);
    if (name === value) allowedHostNames.add(value);
  }

  function populateAllowedHosts(): void {
    allowedExactHosts.clear();
    allowedHostNames.clear();
    allowedOrigins.clear();
    for (const host of ['localhost', '127.0.0.1', '[::1]']) addAllowedHost(host);
    if (config.host && !isWildcardHost(config.host)) addAllowedHost(config.host);
    if (config.publicUrl) {
      const url = new URL(config.publicUrl);
      addAllowedHost(url.host);
      addAllowedHost(url.hostname);
      allowedOrigins.add(url.origin);
    }
    for (const host of config.allowedHosts) addAllowedHost(host);
    for (const origin of [`http://localhost:${actualPort}`, `http://127.0.0.1:${actualPort}`, `http://[::1]:${actualPort}`]) {
      allowedOrigins.add(origin);
    }
  }

  function hostAllowed(hostHeader: string | undefined): boolean {
    if (!hostHeader) return false;
    const host = hostHeader.trim().toLowerCase();
    if (allowedExactHosts.has(host)) return true;
    return allowedHostNames.has(stripPort(host));
  }

  function originAllowed(origin: string | undefined): boolean {
    if (!origin) return true;
    return allowedOrigins.has(origin);
  }

  function challengeHeader(): string {
    if (config.oauth && config.publicUrl && context.oauth.enabled) {
      return `Bearer resource_metadata="${config.publicUrl}/.well-known/oauth-protected-resource/mcp"`;
    }
    return 'Bearer realm="freebuff-mcp"';
  }

  function sendJson(res: ServerResponse, status: number, payload: unknown, headers: Record<string, string> = {}): void {
    if (res.headersSent) return;
    const body = JSON.stringify(payload);
    res.writeHead(status, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    });
    res.end(body);
  }

  function rpcError(res: ServerResponse, status: number, code: number, message: string, headers: Record<string, string> = {}): void {
    sendJson(res, status, { jsonrpc: '2.0', error: { code, message }, id: null }, headers);
  }

  function extractBearer(req: IncomingMessage): string | undefined {
    const header = req.headers.authorization;
    if (typeof header !== 'string') return undefined;
    const match = /^Bearer\s+([^\s]+)$/i.exec(header.trim());
    return match?.[1];
  }

  function closeSession(sessionId: string): void {
    const session = sessions.get(sessionId);
    if (!session) return;
    sessions.delete(sessionId);
    void session.transport.close().catch(() => undefined);
    void session.server.close().catch(() => undefined);
  }

  async function handleMcp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const method = (req.method ?? 'GET').toUpperCase();
    const token = extractBearer(req);
    if (!token) {
      logger.warn('http_auth_failed', { reason: 'missing_token', path: '/mcp' });
      sendJson(res, 401, { error: 'unauthorized', error_description: 'A valid bearer token is required.' }, { 'WWW-Authenticate': challengeHeader() });
      return;
    }
    let principal: Principal | undefined;
    try {
      principal = await authenticateBearer(context, token);
    } catch (error) {
      logger.error('http_auth_error', { message: safeSummary(error instanceof Error ? error.message : String(error), 200) });
      sendJson(res, 500, { error: 'server_error', error_description: 'Authentication could not be checked.' });
      return;
    }
    if (!principal) {
      logger.warn('http_auth_failed', { reason: 'invalid_token', path: '/mcp' });
      sendJson(res, 401, { error: 'invalid_token', error_description: 'The bearer token is invalid or expired.' }, { 'WWW-Authenticate': challengeHeader() });
      return;
    }
    (req as IncomingMessage & { principal?: Principal }).principal = principal;

    if (method !== 'POST' && method !== 'GET' && method !== 'DELETE') {
      sendJson(res, 405, { error: 'method_not_allowed', error_description: 'Use POST, GET, or DELETE.' }, { Allow: 'POST, GET, DELETE' });
      return;
    }
    if (!originAllowed(typeof req.headers.origin === 'string' ? req.headers.origin : undefined)) {
      sendJson(res, 403, { error: 'forbidden_origin', error_description: 'Origin is not allowed.' });
      return;
    }

    const rawSession = req.headers['mcp-session-id'];
    const sessionId = Array.isArray(rawSession) ? rawSession[0] : rawSession;

    if (sessionId) {
      const existing = sessions.get(sessionId);
      if (!existing) {
        rpcError(res, 404, -32001, 'Session not found. Initialize a new session.');
        return;
      }
      if (existing.sessionBinding !== sessionBindingFor(principal)) {
        logger.warn('http_session_credential_mismatch', { subject: principal.subject });
        sendJson(res, 403, { error: 'forbidden', error_description: 'This session belongs to a different credential.' });
        return;
      }
      existing.lastSeen = Date.now();
      await existing.transport.handleRequest(req, res);
      return;
    }

    if (method !== 'POST') {
      sendJson(res, 400, { error: 'bad_request', error_description: 'The mcp-session-id header is required for GET and DELETE.' }, { 'WWW-Authenticate': challengeHeader() });
      return;
    }
    if (sessions.size >= MAX_SESSIONS) {
      sendJson(res, 503, { error: 'server_busy', error_description: 'Too many active MCP sessions. Try again later.' });
      return;
    }

    let transport: StreamableHTTPServerTransport | undefined;
    let mcpServer: McpServer | undefined;
    let initializedId: string | undefined;
    let failed = false;
    try {
      transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        maxRequestBodySize: config.limits.maxRequestBodyBytes,
        onsessioninitialized: (newSessionId) => {
          initializedId = newSessionId;
          if (transport && mcpServer && principal) {
            sessions.set(newSessionId, {
              transport,
              server: mcpServer,
              sessionBinding: sessionBindingFor(principal),
              subject: principal.subject,
              lastSeen: Date.now(),
            });
          }
        },
        onsessionclosed: (closedId) => {
          closeSession(closedId);
        },
      });
      transport.onclose = () => {
        if (transport?.sessionId) closeSession(transport.sessionId);
      };
      mcpServer = createMcpServer(context, principal);
      await mcpServer.connect(transport);
      await transport.handleRequest(req, res);
    } catch (error) {
      failed = true;
      logger.error('mcp_session_error', {
        subject: principal.subject,
        message: safeSummary(error instanceof Error ? error.message : String(error), 300),
      });
      if (!res.headersSent) {
        rpcError(res, 500, -32603, 'The MCP session could not be started.');
      }
    } finally {
      if (!initializedId && (failed || !transport?.sessionId)) {
        // Initialization failed or this was not an initialize request; release resources.
        void transport?.close().catch(() => undefined);
        void mcpServer?.close().catch(() => undefined);
      }
    }
  }

  async function requestHandler(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const started = Date.now();
    const method = (req.method ?? 'GET').toUpperCase();
    let pathname = '/';
    try {
      const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
      pathname = url.pathname;
      const principal = (req as IncomingMessage & { principal?: Principal }).principal;

      res.on('finish', () => {
        const fields: Record<string, unknown> = {
          method,
          path: pathname,
          status: res.statusCode,
          durationMs: Date.now() - started,
        };
        if (principal) fields.subject = principal.subject;
        if (pathname === '/mcp' || pathname.startsWith('/oauth/')) logger.info('http_request', fields);
        else logger.debug('http_request', fields);
      });

      if (!hostAllowed(req.headers.host)) {
        sendJson(res, 421, { error: 'misdirected_request', error_description: 'The Host header is not allowed for this connector.' });
        return;
      }

      if (pathname === '/healthz') {
        if (method !== 'GET') {
          sendJson(res, 405, { error: 'method_not_allowed' }, { Allow: 'GET' });
          return;
        }
        sendJson(res, 200, { status: 'ok', name: SERVER_NAME, version: SERVER_VERSION });
        return;
      }

      if (await oauthHttp.handle(req, res, url)) {
        return;
      }

      if (pathname === '/mcp') {
        await handleMcp(req, res);
        return;
      }

      sendJson(res, 404, { error: 'not_found', error_description: 'Unknown endpoint. The MCP endpoint is /mcp.' });
    } catch (error) {
      logger.error('http_request_error', {
        method,
        path: pathname,
        message: safeSummary(error instanceof Error ? error.message : String(error), 300),
      });
      if (!res.headersSent) sendJson(res, 500, { error: 'server_error' });
      else res.end();
    }
  }

  const server = http.createServer((req, res) => {
    void requestHandler(req, res);
  });
  server.requestTimeout = 0;
  server.headersTimeout = 30_000;

  const cleanupTimer = setInterval(() => {
    const cutoff = Date.now() - SESSION_IDLE_MS;
    for (const [sessionId, session] of sessions) {
      if (session.lastSeen < cutoff) closeSession(sessionId);
    }
  }, 60_000);
  cleanupTimer.unref?.();

  await new Promise<void>((resolve, reject) => {
    const onError = (error: Error): void => {
      server.off('listening', onListening);
      reject(error);
    };
    const onListening = (): void => {
      server.off('error', onError);
      resolve();
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(config.port, config.host);
  }).catch((error) => {
    clearInterval(cleanupTimer);
    throw new ConfigError(`HTTP server could not listen on ${config.host}:${config.port}: ${(error as Error).message}`);
  });

  const address = server.address() as AddressInfo | null;
  actualPort = address?.port ?? config.port;
  populateAllowedHosts();

  let closed = false;
  const close = async (): Promise<void> => {
    if (closed) return;
    closed = true;
    clearInterval(cleanupTimer);
    for (const sessionId of [...sessions.keys()]) closeSession(sessionId);
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
    await context.operations.shutdown();
  };

  const displayHost = config.host === '0.0.0.0' || config.host === '::' ? '127.0.0.1' : config.host;
  const url = `http://${displayHost.includes(':') && !displayHost.startsWith('[') ? `[${displayHost}]` : displayHost}:${actualPort}`;
  logger.info('http_server_started', {
    url,
    mcpEndpoint: `${url}/mcp`,
    oauthEnabled: Boolean(config.oauth && config.publicUrl && context.oauth.enabled),
    staticTokens: config.staticTokens.length,
  });

  return { server, url, port: actualPort, close };
}

export function describePrincipal(principal: Principal): ReturnType<typeof publicPrincipal> {
  return publicPrincipal(principal);
}
