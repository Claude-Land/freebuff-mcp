import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { afterEach, describe, expect, it } from 'vitest';
import { OAuthService } from '../src/auth/oauth.js';
import { loadConfig } from '../src/config.js';
import { createContext } from '../src/context.js';
import { startHttpServer, type HttpServerHandle } from '../src/http/server.js';
import { silentLogger } from '../src/logger.js';
import { ALL_TOOL_NAMES, baseEnv, callTool, getFreePort, makeTempEnv, successBackend, type TempEnv } from './helpers.js';

const ALL_TOKEN = `fb-test-all-${'a'.repeat(40)}`;
const READ_TOKEN = `fb-test-read-${'b'.repeat(40)}`;
const RUN_TOKEN = `fb-test-run-${'c'.repeat(40)}`;
const OAUTH_PASSWORD = 'correct-owner-password-123';
const CHATGPT_REDIRECT = 'https://chatgpt.com/connector_platform_oauth_redirect';

interface HttpTestServer {
  temp: TempEnv;
  baseUrl: string;
  port: number;
  handle: HttpServerHandle;
  context: Awaited<ReturnType<typeof createContext>>;
  cleanup(): Promise<void>;
}

async function startTestServer(extraEnv: Record<string, string | undefined> = {}): Promise<HttpTestServer> {
  const temp = await makeTempEnv('fbmcp-http-');
  const port = await getFreePort();
  const tokens = [
    { token: ALL_TOKEN, subject: 'admin-client', scopes: ['read', 'write', 'run'] },
    { token: READ_TOKEN, subject: 'reader-client', scopes: ['read'] },
    { token: RUN_TOKEN, subject: 'runner-client', scopes: ['read', 'run'] },
  ];
  const env = baseEnv(temp, {
    FREEBUFF_MCP_TRANSPORT: 'http',
    FREEBUFF_MCP_HOST: '127.0.0.1',
    FREEBUFF_MCP_PORT: String(port),
    FREEBUFF_MCP_PUBLIC_URL: `http://127.0.0.1:${port}`,
    FREEBUFF_MCP_AUTH_TOKENS: JSON.stringify(tokens),
    FREEBUFF_MCP_OAUTH_PASSWORD: OAUTH_PASSWORD,
    FREEBUFF_MCP_OAUTH_SCOPES: 'read,write,run',
    ...extraEnv,
  });
  const config = loadConfig(env);
  const context = await createContext(config, { backend: successBackend(), logger: silentLogger });
  const handle = await startHttpServer(context);
  return {
    temp,
    baseUrl: handle.url,
    port,
    handle,
    context,
    cleanup: async () => {
      await handle.close();
      await temp.cleanup();
    },
  };
}

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

function rawRequest(port: number, options: { method?: string; path?: string; headers?: Record<string, string>; body?: string }): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        method: options.method ?? 'GET',
        path: options.path ?? '/',
        headers: options.headers ?? {},
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

async function connectHttp(baseUrl: string, token: string): Promise<{ client: Client; transport: StreamableHTTPClientTransport; close(): Promise<void> }> {
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'http-compat-test', version: '1.0.0' });
  await client.connect(transport);
  return {
    client,
    transport,
    close: async () => {
      await client.close().catch(() => undefined);
    },
  };
}

function parseSseOrJson(text: string): Record<string, any> | undefined {
  try {
    return JSON.parse(text) as Record<string, any>;
  } catch {
    // Fall through to SSE parsing.
  }
  for (const line of text.split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    try {
      return JSON.parse(line.slice(5).trim()) as Record<string, any>;
    } catch {
      // Ignore malformed data lines.
    }
  }
  return undefined;
}

async function rawMcpPost(
  baseUrl: string,
  token: string,
  body: unknown,
  session?: { sessionId: string; protocolVersion: string },
): Promise<Response> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    'mcp-protocol-version': session?.protocolVersion ?? '2025-03-26',
  };
  if (session) headers['mcp-session-id'] = session.sessionId;
  return fetch(`${baseUrl}/mcp`, { method: 'POST', headers, body: JSON.stringify(body) });
}

function pkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

async function registerOAuthClient(baseUrl: string, redirectUris: string[] = [CHATGPT_REDIRECT], clientName = 'Test MCP Client'): Promise<string> {
  const response = await fetch(`${baseUrl}/oauth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_name: clientName,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: 'none',
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
    }),
  });
  expect(response.status).toBe(201);
  const body = (await response.json()) as { client_id: string; token_endpoint_auth_method: string; redirect_uris: string[] };
  expect(body.client_id).toMatch(/^fbmcp_/);
  expect(body.token_endpoint_auth_method).toBe('none');
  return body.client_id;
}

async function authorizeAndExchange(
  baseUrl: string,
  options: { clientId?: string; scope?: string; redirectUri?: string; clientName?: string } = {},
): Promise<{ clientId: string; redirectUri: string; accessToken: string; refreshToken: string; scope: string; verifier: string; challenge: string }> {
  const redirectUri = options.redirectUri ?? CHATGPT_REDIRECT;
  const clientId = options.clientId ?? (await registerOAuthClient(baseUrl, [redirectUri], options.clientName));
  const { verifier, challenge } = pkce();
  const resource = `${baseUrl}/mcp`;
  const state = `state-${randomBytes(6).toString('hex')}`;
  const authorizeUrl = new URL(`${baseUrl}/oauth/authorize`);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('client_id', clientId);
  authorizeUrl.searchParams.set('redirect_uri', redirectUri);
  authorizeUrl.searchParams.set('code_challenge', challenge);
  authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  authorizeUrl.searchParams.set('state', state);
  authorizeUrl.searchParams.set('resource', resource);
  if (options.scope) authorizeUrl.searchParams.set('scope', options.scope);

  const page = await fetch(authorizeUrl);
  expect(page.status).toBe(200);
  expect(await page.text()).toContain('Connector owner password');

  const form = new URLSearchParams(authorizeUrl.searchParams);
  form.set('password', OAUTH_PASSWORD);
  const approved = await fetch(`${baseUrl}/oauth/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    redirect: 'manual',
  });
  expect(approved.status).toBe(303);
  const location = approved.headers.get('location');
  expect(location).toBeTruthy();
  const redirect = new URL(location!);
  expect(redirect.origin + redirect.pathname).toBe(redirectUri);
  expect(redirect.searchParams.get('state')).toBe(state);
  expect(redirect.searchParams.get('iss')).toBe(baseUrl);
  const code = redirect.searchParams.get('code');
  expect(code).toMatch(/^fbcode_/);

  const tokenResponse = await fetch(`${baseUrl}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: code!,
      client_id: clientId,
      redirect_uri: redirectUri,
      code_verifier: verifier,
      resource,
    }).toString(),
  });
  expect(tokenResponse.status).toBe(200);
  const tokens = (await tokenResponse.json()) as { access_token: string; refresh_token: string; token_type: string; expires_in: number; scope: string };
  expect(tokens.token_type).toBe('Bearer');
  expect(tokens.expires_in).toBe(3600);
  expect(tokens.access_token).toMatch(/^fbat_/);
  expect(tokens.refresh_token).toMatch(/^fbrt_/);
  return { clientId, redirectUri, accessToken: tokens.access_token, refreshToken: tokens.refresh_token, scope: tokens.scope, verifier, challenge };
}

describe('HTTP transport, authentication, and MCP compatibility', () => {
  const servers: HttpTestServer[] = [];

  afterEach(async () => {
    for (const server of servers.splice(0)) await server.cleanup();
  });

  it('serves health, rejects missing or bad credentials, and blocks bad Host and Origin headers', async () => {
    const server = await startTestServer();
    servers.push(server);

    const health = await fetch(`${server.baseUrl}/healthz`);
    expect(health.status).toBe(200);
    expect(await health.json()).toMatchObject({ status: 'ok', name: 'freebuff-mcp' });

    const mcpInit = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'raw', version: '1' } } });
    const mcpHeaders = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };

    const missing = await fetch(`${server.baseUrl}/mcp`, { method: 'POST', headers: mcpHeaders, body: mcpInit });
    expect(missing.status).toBe(401);
    expect(missing.headers.get('www-authenticate')).toContain('resource_metadata');
    expect(missing.headers.get('www-authenticate')).toContain('/.well-known/oauth-protected-resource/mcp');

    const invalid = await fetch(`${server.baseUrl}/mcp`, {
      method: 'POST',
      headers: { ...mcpHeaders, Authorization: 'Bearer not-a-valid-token' },
      body: mcpInit,
    });
    expect(invalid.status).toBe(401);
    expect(invalid.headers.get('www-authenticate')).toContain('Bearer');

    const badHost = await rawRequest(server.port, {
      method: 'POST',
      path: '/mcp',
      headers: { Host: 'evil.example', ...mcpHeaders, Authorization: `Bearer ${ALL_TOKEN}` },
      body: mcpInit,
    });
    expect(badHost.status).toBe(421);

    const badOrigin = await fetch(`${server.baseUrl}/mcp`, {
      method: 'POST',
      headers: { ...mcpHeaders, Authorization: `Bearer ${ALL_TOKEN}`, Origin: 'https://evil.example' },
      body: mcpInit,
    });
    expect(badOrigin.status).toBe(403);

    const unknownSession = await fetch(`${server.baseUrl}/mcp`, {
      method: 'POST',
      headers: { ...mcpHeaders, Authorization: `Bearer ${ALL_TOKEN}`, 'mcp-session-id': 'does-not-exist' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    expect(unknownSession.status).toBe(404);

    const missingSession = await fetch(`${server.baseUrl}/mcp`, {
      method: 'GET',
      headers: { Accept: 'text/event-stream', Authorization: `Bearer ${ALL_TOKEN}` },
    });
    expect(missingSession.status).toBe(400);
  });

  it('accepts the official MCP HTTP client with a static bearer token', async () => {
    const server = await startTestServer();
    servers.push(server);
    const session = await connectHttp(server.baseUrl, ALL_TOKEN);
    try {
      const tools = await session.client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([...ALL_TOOL_NAMES].sort());
      const status = await callTool(session.client, 'freebuff_get_connector_status');
      expect(status.payload.data.connector.transport).toBe('http');
      expect(status.payload.data.principal).toMatchObject({ subject: 'admin-client', method: 'static-token', scopes: ['read', 'write', 'run'] });

      const created = await callTool(session.client, 'freebuff_create_project', { name: 'Http App', initializeGit: false });
      expect(created.isError).toBe(false);
      expect(created.payload.data.project.projectId).toBe('http-app');

      const read = await callTool(session.client, 'freebuff_read_file', { projectId: 'http-app', path: 'missing.txt' });
      expect(read.payload.error.code).toBe('NOT_FOUND');
    } finally {
      await session.close();
    }
  });

  it('enforces per-token scopes and binds MCP sessions to the credential that created them', async () => {
    const server = await startTestServer();
    servers.push(server);
    const admin = await connectHttp(server.baseUrl, ALL_TOKEN);
    const reader = await connectHttp(server.baseUrl, READ_TOKEN);
    const runner = await connectHttp(server.baseUrl, RUN_TOKEN);
    try {
      const created = await callTool(admin.client, 'freebuff_create_project', { name: 'Scoped App', initializeGit: false });
      expect(created.isError).toBe(false);

      const listed = await callTool(reader.client, 'freebuff_list_projects');
      expect(listed.payload.data.projects).toHaveLength(1);
      const readerStatus = await callTool(reader.client, 'freebuff_get_connector_status');
      expect(readerStatus.payload.data.principal.scopes).toEqual(['read']);

      const forbiddenCreate = await callTool(reader.client, 'freebuff_create_project', { name: 'Nope' });
      expect(forbiddenCreate.isError).toBe(true);
      expect(forbiddenCreate.payload.error.code).toBe('FORBIDDEN');
      expect(forbiddenCreate.payload.error.details.requiredScope).toBe('write');

      const forbiddenRun = await callTool(reader.client, 'freebuff_start_agent_run', { projectId: 'scoped-app', prompt: 'Work' });
      expect(forbiddenRun.isError).toBe(true);
      expect(forbiddenRun.payload.error.code).toBe('FORBIDDEN');

      const forbiddenWrite = await callTool(runner.client, 'freebuff_update_project', { projectId: 'scoped-app', name: 'Nope' });
      expect(forbiddenWrite.isError).toBe(true);
      expect(forbiddenWrite.payload.error.code).toBe('FORBIDDEN');

      const sessionId = admin.transport.sessionId;
      expect(sessionId).toBeTruthy();
      const hijack = await fetch(`${server.baseUrl}/mcp`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          Authorization: `Bearer ${READ_TOKEN}`,
          'mcp-session-id': sessionId!,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 5, method: 'tools/list', params: {} }),
      });
      expect(hijack.status).toBe(403);
      await hijack.body?.cancel();
    } finally {
      await admin.close();
      await reader.close();
      await runner.close();
    }
  });

  it('publishes OAuth 2.1 metadata and supports dynamic client registration', async () => {
    const server = await startTestServer();
    servers.push(server);

    const resourceMeta = (await (await fetch(`${server.baseUrl}/.well-known/oauth-protected-resource/mcp`)).json()) as Record<string, any>;
    expect(resourceMeta.resource).toBe(`${server.baseUrl}/mcp`);
    expect(resourceMeta.authorization_servers).toEqual([server.baseUrl]);
    expect(resourceMeta.scopes_supported).toEqual(['read', 'write', 'run']);
    expect(resourceMeta.bearer_methods_supported).toEqual(['header']);
    const rootMeta = (await (await fetch(`${server.baseUrl}/.well-known/oauth-protected-resource`)).json()) as Record<string, any>;
    expect(rootMeta.resource).toBe(`${server.baseUrl}/mcp`);

    const asMeta = (await (await fetch(`${server.baseUrl}/.well-known/oauth-authorization-server`)).json()) as Record<string, any>;
    expect(asMeta).toMatchObject({
      issuer: server.baseUrl,
      authorization_endpoint: `${server.baseUrl}/oauth/authorize`,
      token_endpoint: `${server.baseUrl}/oauth/token`,
      registration_endpoint: `${server.baseUrl}/oauth/register`,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      authorization_response_iss_parameter_supported: true,
    });
    expect(asMeta.scopes_supported).toContain('offline_access');

    const badRegister = await fetch(`${server.baseUrl}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Bad', redirect_uris: ['https://evil.example/callback'] }),
    });
    expect(badRegister.status).toBe(400);
    expect(((await badRegister.json()) as Record<string, any>).error).toBe('invalid_client_metadata');

    const badScheme = await fetch(`${server.baseUrl}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Bad', redirect_uris: ['http://chatgpt.com/callback'] }),
    });
    expect(badScheme.status).toBe(400);

    const secretClient = await fetch(`${server.baseUrl}/oauth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client_name: 'Bad', redirect_uris: [CHATGPT_REDIRECT], token_endpoint_auth_method: 'client_secret_basic' }),
    });
    expect(secretClient.status).toBe(400);

    const clientId = await registerOAuthClient(server.baseUrl, [CHATGPT_REDIRECT], 'Claude <Connector>');
    expect(clientId).toMatch(/^fbmcp_/);

    const { challenge } = pkce();
    const badAuth = await fetch(
      `${server.baseUrl}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(CHATGPT_REDIRECT)}&code_challenge=${challenge}&code_challenge_method=S256&state=abc&resource=${encodeURIComponent(`${server.baseUrl}/mcp`)}&scope=admin`,
      { redirect: 'manual' },
    );
    expect(badAuth.status).toBe(303);
    const badLocation = new URL(badAuth.headers.get('location')!);
    expect(badLocation.origin + badLocation.pathname).toBe(CHATGPT_REDIRECT);
    expect(badLocation.searchParams.get('error')).toBe('invalid_scope');
    expect(badLocation.searchParams.get('state')).toBe('abc');
    expect(badLocation.searchParams.get('iss')).toBe(server.baseUrl);

    const noPkce = await fetch(
      `${server.baseUrl}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(CHATGPT_REDIRECT)}&state=abc`,
      { redirect: 'manual' },
    );
    expect(noPkce.status).toBe(303);
    expect(new URL(noPkce.headers.get('location')!).searchParams.get('error')).toBe('invalid_request');

    const unregisteredRedirect = await fetch(
      `${server.baseUrl}/oauth/authorize?response_type=code&client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent('https://chatgpt.com/other')}&code_challenge=${challenge}&code_challenge_method=S256`,
      { redirect: 'manual' },
    );
    expect(unregisteredRedirect.status).toBe(400);
    expect(((await unregisteredRedirect.json()) as Record<string, any>).error).toBe('invalid_request');
  });

  it('runs the full OAuth authorization-code + PKCE flow and connects an OAuth MCP client', async () => {
    const server = await startTestServer();
    servers.push(server);
    const clientId = await registerOAuthClient(server.baseUrl, [CHATGPT_REDIRECT], 'Claude <Desktop>');
    const { verifier, challenge } = pkce();
    const resource = `${server.baseUrl}/mcp`;
    const authorizeParams = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CHATGPT_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'read write offline_access',
      state: 'state-xyz',
      resource,
    });

    const page = await fetch(`${server.baseUrl}/oauth/authorize?${authorizeParams.toString()}`);
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Claude &lt;Desktop&gt;');
    expect(html).not.toContain('Claude <Desktop>');
    expect(page.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(page.headers.get('cache-control')).toBe('no-store');

    const wrong = new URLSearchParams(authorizeParams);
    wrong.set('password', 'wrong-password');
    const wrongResponse = await fetch(`${server.baseUrl}/oauth/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: wrong.toString(),
      redirect: 'manual',
    });
    expect(wrongResponse.status).toBe(401);
    expect(await wrongResponse.text()).toContain('Incorrect password');

    const correct = new URLSearchParams(authorizeParams);
    correct.set('password', OAUTH_PASSWORD);
    const approved = await fetch(`${server.baseUrl}/oauth/authorize`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: correct.toString(),
      redirect: 'manual',
    });
    expect(approved.status).toBe(303);
    const redirect = new URL(approved.headers.get('location')!);
    const code = redirect.searchParams.get('code')!;
    expect(code).toMatch(/^fbcode_/);
    expect(redirect.searchParams.get('iss')).toBe(server.baseUrl);
    expect(redirect.searchParams.get('state')).toBe('state-xyz');

    const wrongVerifierResponse = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        redirect_uri: CHATGPT_REDIRECT,
        code_verifier: pkce().verifier,
        resource,
      }).toString(),
    });
    expect(wrongVerifierResponse.status).toBe(400);
    expect(((await wrongVerifierResponse.json()) as Record<string, any>).error).toBe('invalid_grant');

    const afterWrong = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: clientId,
        redirect_uri: CHATGPT_REDIRECT,
        code_verifier: verifier,
        resource,
      }).toString(),
    });
    expect(afterWrong.status).toBe(400);
    expect(((await afterWrong.json()) as Record<string, any>).error).toBe('invalid_grant');

    const flow = await authorizeAndExchange(server.baseUrl, { clientId });
    expect(flow.scope.split(' ').sort()).toEqual(['read', 'run', 'write']);

    const replay = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: 'fbcode_replay',
        client_id: clientId,
        redirect_uri: CHATGPT_REDIRECT,
        code_verifier: verifier,
      }).toString(),
    });
    expect(replay.status).toBe(400);

    const oauthSession = await connectHttp(server.baseUrl, flow.accessToken);
    try {
      const status = await callTool(oauthSession.client, 'freebuff_get_connector_status');
      expect(status.payload.data.principal).toMatchObject({
        subject: 'owner',
        method: 'oauth',
        scopes: ['read', 'write', 'run'],
        clientId,
        clientName: 'Claude <Desktop>',
      });
      const created = await callTool(oauthSession.client, 'freebuff_create_project', { name: 'OAuth App', initializeGit: false });
      expect(created.isError).toBe(false);
    } finally {
      await oauthSession.close();
    }

    const badResourceRefresh = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: flow.refreshToken,
        client_id: clientId,
        resource: 'https://wrong.example/mcp',
      }).toString(),
    });
    expect(badResourceRefresh.status).toBe(400);
    expect(((await badResourceRefresh.json()) as Record<string, any>).error).toBe('invalid_grant');

    const refreshedResponse = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: flow.refreshToken,
        client_id: clientId,
        resource,
      }).toString(),
    });
    expect(refreshedResponse.status).toBe(200);
    const refreshed = (await refreshedResponse.json()) as Record<string, any>;
    expect(refreshed.access_token).toMatch(/^fbat_/);
    expect(refreshed.refresh_token).not.toBe(flow.refreshToken);

    const oldRefresh = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: flow.refreshToken,
        client_id: clientId,
      }).toString(),
    });
    expect(oldRefresh.status).toBe(400);

    const refreshedSession = await connectHttp(server.baseUrl, refreshed.access_token as string);
    try {
      const status = await callTool(refreshedSession.client, 'freebuff_get_connector_status');
      expect(status.payload.data.principal.method).toBe('oauth');
    } finally {
      await refreshedSession.close();
    }
  });

  it('keeps an OAuth MCP session usable after the access token is refreshed by the same client', async () => {
    const server = await startTestServer();
    servers.push(server);
    const flow = await authorizeAndExchange(server.baseUrl, { clientName: 'Refresh Session Client' });
    const resource = `${server.baseUrl}/mcp`;
    const init = await rawMcpPost(server.baseUrl, flow.accessToken, {
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'raw-refresh-test', version: '1.0.0' } },
    });
    expect(init.status).toBe(200);
    const sessionId = init.headers.get('mcp-session-id');
    expect(sessionId).toBeTruthy();
    const initPayload = parseSseOrJson(await init.text());
    const protocolVersion = typeof initPayload?.result?.protocolVersion === 'string' ? initPayload.result.protocolVersion : '2025-03-26';
    const initialized = await rawMcpPost(
      server.baseUrl,
      flow.accessToken,
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { sessionId: sessionId!, protocolVersion },
    );
    await initialized.text();
    expect([200, 202]).toContain(initialized.status);

    const refreshedResponse = await fetch(`${server.baseUrl}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: flow.refreshToken,
        client_id: flow.clientId,
        resource,
      }).toString(),
    });
    expect(refreshedResponse.status).toBe(200);
    const refreshed = (await refreshedResponse.json()) as { access_token: string };
    expect(refreshed.access_token).not.toBe(flow.accessToken);

    const listed = await rawMcpPost(
      server.baseUrl,
      refreshed.access_token,
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      { sessionId: sessionId!, protocolVersion },
    );
    const listedBody = await listed.text();
    expect(listed.status).toBe(200);
    expect(listedBody).toContain('freebuff_list_projects');

    const otherFlow = await authorizeAndExchange(server.baseUrl, { clientName: 'Different Client' });
    const forbidden = await rawMcpPost(
      server.baseUrl,
      otherFlow.accessToken,
      { jsonrpc: '2.0', id: 3, method: 'tools/list', params: {} },
      { sessionId: sessionId!, protocolVersion },
    );
    await forbidden.text();
    expect(forbidden.status).toBe(403);
  });

  it('rejects an authorization request whose only scope is offline_access', async () => {
    const server = await startTestServer();
    servers.push(server);
    const clientId = await registerOAuthClient(server.baseUrl, [CHATGPT_REDIRECT], 'Offline Only');
    const { challenge } = pkce();
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CHATGPT_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      scope: 'offline_access',
      state: 's',
      resource: `${server.baseUrl}/mcp`,
    });
    await expect(server.context.oauth.parseAuthorize(params)).rejects.toMatchObject({ error: 'invalid_scope' });
  });

  it('evicts unused dynamic clients at the cap and rejects registration when every slot is active', async () => {
    const server = await startTestServer();
    servers.push(server);
    const oauth = server.context.oauth;
    const oauthConfig = server.context.config.oauth!;
    const originalMax = oauthConfig.maxClients;
    oauthConfig.maxClients = 2;
    try {
      const register = async (name: string): Promise<string> => {
        const result = (await oauth.registerClient({ client_name: name, redirect_uris: [CHATGPT_REDIRECT] })) as { client_id: string };
        return result.client_id;
      };
      const params = (clientId: string, challenge: string): URLSearchParams =>
        new URLSearchParams({
          response_type: 'code',
          client_id: clientId,
          redirect_uri: CHATGPT_REDIRECT,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          state: 's',
          resource: `${server.baseUrl}/mcp`,
        });
      const { verifier, challenge } = pkce();
      const unusedClient = await register('Unused A');
      const activeClient = await register('Active B');
      const activeContext = await oauth.parseAuthorize(params(activeClient, challenge));
      const activeCode = await oauth.createAuthorizationCode(activeContext);
      await oauth.exchangeCode({
        code: activeCode,
        clientId: activeClient,
        redirectUri: CHATGPT_REDIRECT,
        codeVerifier: verifier,
        resource: `${server.baseUrl}/mcp`,
      });

      const pendingClient = await register('Pending C');
      await expect(oauth.parseAuthorize(params(unusedClient, challenge))).rejects.toMatchObject({ error: 'invalid_client' });
      const pendingContext = await oauth.parseAuthorize(params(pendingClient, challenge));
      await oauth.createAuthorizationCode(pendingContext);

      await expect(register('Blocked D')).rejects.toMatchObject({ error: 'temporarily_unavailable', status: 503 });
    } finally {
      oauthConfig.maxClients = originalMax;
    }
  });

  it('rate-limits repeated dynamic client registrations from one address', async () => {
    const server = await startTestServer();
    servers.push(server);
    const body = JSON.stringify({ client_name: 'Bulk Client', redirect_uris: [CHATGPT_REDIRECT] });
    let saw429 = false;
    for (let attempt = 0; attempt < 32; attempt += 1) {
      const response = await fetch(`${server.baseUrl}/oauth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body,
      });
      await response.text();
      if (response.status === 429) {
        saw429 = true;
        break;
      }
      expect(response.status).toBe(201);
    }
    expect(saw429).toBe(true);
  });

  it('restricts OAuth tokens to the scopes approved and returns an insufficient-scope challenge', async () => {
    const server = await startTestServer();
    servers.push(server);
    const flow = await authorizeAndExchange(server.baseUrl, { scope: 'read' });
    expect(flow.scope).toBe('read');

    const session = await connectHttp(server.baseUrl, flow.accessToken);
    try {
      const listed = await callTool(session.client, 'freebuff_list_projects');
      expect(listed.isError).toBe(false);
      const status = await callTool(session.client, 'freebuff_get_connector_status');
      expect(status.payload.data.principal.scopes).toEqual(['read']);

      const denied = await callTool(session.client, 'freebuff_create_project', { name: 'Not Allowed' });
      expect(denied.isError).toBe(true);
      expect(denied.payload.error.code).toBe('FORBIDDEN');
      expect(JSON.stringify(denied.raw._meta ?? {})).toContain('insufficient_scope');
      expect(JSON.stringify(denied.raw._meta ?? {})).toContain('error_description');
    } finally {
      await session.close();
    }
  });

  it('throttles repeated failed OAuth approval attempts', async () => {
    const server = await startTestServer();
    servers.push(server);
    const clientId = await registerOAuthClient(server.baseUrl);
    const { challenge } = pkce();
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: CHATGPT_REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 's',
      password: 'wrong-password',
      resource: `${server.baseUrl}/mcp`,
    });
    let saw429 = false;
    for (let attempt = 0; attempt < 21; attempt += 1) {
      const response = await fetch(`${server.baseUrl}/oauth/authorize`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params.toString(),
        redirect: 'manual',
      });
      await response.text();
      if (response.status === 429) {
        saw429 = true;
        break;
      }
      expect(response.status).toBe(401);
    }
    expect(saw429).toBe(true);
  });

  it('expires OAuth access and refresh tokens according to their lifetime', async () => {
    const temp = await makeTempEnv('fbmcp-oauth-ttl-');
    try {
      const env = baseEnv(temp, {
        FREEBUFF_MCP_PUBLIC_URL: 'http://127.0.0.1:9999',
        FREEBUFF_MCP_OAUTH_PASSWORD: OAUTH_PASSWORD,
        FREEBUFF_MCP_OAUTH_SCOPES: 'read',
      });
      const config = loadConfig(env);
      config.oauth!.accessTokenTtlMs = 30;
      config.oauth!.refreshTokenTtlMs = 30;
      const service = new OAuthService(config);
      const client = (await service.registerClient({ client_name: 'TTL Test', redirect_uris: [CHATGPT_REDIRECT] })) as { client_id: string };
      const { verifier, challenge } = pkce();
      const authorizeUrl = new URL('http://127.0.0.1:9999/oauth/authorize');
      authorizeUrl.searchParams.set('response_type', 'code');
      authorizeUrl.searchParams.set('client_id', client.client_id);
      authorizeUrl.searchParams.set('redirect_uri', CHATGPT_REDIRECT);
      authorizeUrl.searchParams.set('code_challenge', challenge);
      authorizeUrl.searchParams.set('code_challenge_method', 'S256');
      authorizeUrl.searchParams.set('scope', 'read');
      authorizeUrl.searchParams.set('resource', 'http://127.0.0.1:9999/mcp');
      const ctx = await service.parseAuthorize(authorizeUrl.searchParams);
      const code = await service.createAuthorizationCode(ctx);
      const tokens = await service.exchangeCode({
        code,
        clientId: client.client_id,
        redirectUri: CHATGPT_REDIRECT,
        codeVerifier: verifier,
        resource: 'http://127.0.0.1:9999/mcp',
      });
      const principal = await service.authenticate(tokens.access_token);
      expect(principal).toMatchObject({ subject: 'owner', method: 'oauth', scopes: ['read'] });

      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(await service.authenticate(tokens.access_token)).toBeUndefined();
      await expect(service.refresh({ refreshToken: tokens.refresh_token, clientId: client.client_id })).rejects.toMatchObject({ error: 'invalid_grant' });
    } finally {
      await temp.cleanup();
    }
  });
});
