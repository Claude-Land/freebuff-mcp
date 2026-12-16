import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Config } from '../config.js';
import type { Logger } from '../logger.js';
import { SCOPE_DESCRIPTIONS } from '../scopes.js';
import { OAuthError, OAuthService, protectedResourceId, redirectWithOAuthError, type AuthorizeContext } from './oauth.js';
import { safeSummary } from '../redact.js';

class BodyTooLargeError extends Error {
  constructor() {
    super('Request body is too large.');
  }
}

class AttemptLimiter {
  private readonly failures = new Map<string, { count: number; resetAt: number }>();
  private static readonly MAX_KEYS = 5_000;

  constructor(
    private readonly maxFailures: number,
    private readonly windowMs: number,
  ) {}

  private prune(now: number): void {
    if (this.failures.size < 1_000) return;
    for (const [key, entry] of this.failures) {
      if (entry.resetAt <= now) this.failures.delete(key);
    }
    if (this.failures.size >= AttemptLimiter.MAX_KEYS) {
      const oldest = [...this.failures.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
      for (let index = 0; index < oldest.length - 4_000; index += 1) {
        const item = oldest[index];
        if (item) this.failures.delete(item[0]);
      }
    }
  }

  private entry(key: string, now: number): { count: number; resetAt: number } {
    this.prune(now);
    const existing = this.failures.get(key);
    if (!existing || existing.resetAt <= now) {
      const fresh = { count: 0, resetAt: now + this.windowMs };
      this.failures.set(key, fresh);
      return fresh;
    }
    return existing;
  }

  isBlocked(key: string): boolean {
    const now = Date.now();
    const entry = this.entry(key, now);
    return entry.count >= this.maxFailures && entry.resetAt > now;
  }

  fail(key: string): void {
    const entry = this.entry(key, Date.now());
    entry.count += 1;
  }

  clear(key: string): void {
    this.failures.delete(key);
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sha256(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function passwordMatches(input: string, expected: string): boolean {
  const left = sha256(input);
  const right = sha256(expected);
  return timingSafeEqual(left, right);
}

function baseHeaders(extra: Record<string, string> = {}): Record<string, string> {
  return {
    'Cache-Control': 'no-store',
    Pragma: 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function sendJson(res: ServerResponse, status: number, payload: unknown, extra: Record<string, string> = {}): void {
  if (res.headersSent) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...baseHeaders(),
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...extra,
  });
  res.end(body);
}

function sendHtml(res: ServerResponse, status: number, html: string): void {
  if (res.headersSent) return;
  res.writeHead(status, {
    ...baseHeaders(),
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': Buffer.byteLength(html),
    'X-Frame-Options': 'DENY',
    'Content-Security-Policy':
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  });
  res.end(html);
}

function redirect(res: ServerResponse, location: string): void {
  if (res.headersSent) return;
  res.writeHead(303, {
    ...baseHeaders(),
    Location: location,
    'Content-Length': '0',
  });
  res.end();
}

async function readBody(req: IncomingMessage, maxBytes: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let finished = false;
    req.on('data', (chunk: Buffer | string) => {
      if (finished) return;
      const buffer = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      total += buffer.byteLength;
      if (total > maxBytes) {
        finished = true;
        reject(new BodyTooLargeError());
        return;
      }
      chunks.push(buffer);
    });
    req.on('end', () => {
      if (finished) return;
      finished = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });
    req.on('error', (error) => {
      if (finished) return;
      finished = true;
      reject(error);
    });
  });
}

function remoteKey(req: IncomingMessage): string {
  return req.socket.remoteAddress ?? 'unknown';
}

export function buildProtectedResourceMetadata(config: Config): Record<string, unknown> {
  if (!config.publicUrl || !config.oauth) throw new Error('OAuth is not configured.');
  return {
    resource: protectedResourceId(config),
    authorization_servers: [config.publicUrl],
    scopes_supported: [...config.oauth.scopes],
    bearer_methods_supported: ['header'],
    resource_name: 'Freebuff MCP Connector',
  };
}

export function buildAuthorizationServerMetadata(config: Config): Record<string, unknown> {
  if (!config.publicUrl || !config.oauth) throw new Error('OAuth is not configured.');
  return {
    issuer: config.publicUrl,
    authorization_endpoint: `${config.publicUrl}/oauth/authorize`,
    token_endpoint: `${config.publicUrl}/oauth/token`,
    registration_endpoint: `${config.publicUrl}/oauth/register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
    scopes_supported: [...config.oauth.scopes, 'offline_access'],
    authorization_response_iss_parameter_supported: true,
  };
}

function renderConsentPage(ctx: AuthorizeContext, errorMessage?: string): string {
  const hidden = (name: string, value: string | undefined): string =>
    value === undefined ? '' : `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`;
  const scopeItems = ctx.scopes
    .map((scope) => `<li><code>${escapeHtml(scope)}</code> — ${escapeHtml(SCOPE_DESCRIPTIONS[scope])}</li>`)
    .join('');
  const hiddenFields = [
    hidden('response_type', 'code'),
    hidden('client_id', ctx.clientId),
    hidden('redirect_uri', ctx.redirectUri),
    hidden('code_challenge', ctx.codeChallenge),
    hidden('code_challenge_method', 'S256'),
    hidden('scope', ctx.scopeParam || ctx.scopes.join(' ')),
    hidden('state', ctx.state),
    hidden('resource', ctx.resource),
  ].join('\n      ');
  const clientName = escapeHtml(ctx.client.clientName);
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Connect ${clientName} to Freebuff MCP</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f6f7f9; color: #16181d; margin: 0; padding: 2rem 1rem; }
    main { max-width: 34rem; margin: 0 auto; background: #fff; border: 1px solid #dfe3e8; border-radius: 12px; padding: 1.5rem; }
    h1 { font-size: 1.3rem; margin-top: 0; }
    code { background: #f0f2f5; padding: 0.1rem 0.3rem; border-radius: 4px; }
    ul { padding-left: 1.2rem; }
    label { display: block; font-weight: 600; margin: 1rem 0 0.35rem; }
    input[type=password] { width: 100%; box-sizing: border-box; padding: 0.65rem; border: 1px solid #b8c0cc; border-radius: 8px; font-size: 1rem; }
    button { margin-top: 1rem; width: 100%; padding: 0.7rem; border: 0; border-radius: 8px; background: #1f6feb; color: #fff; font-size: 1rem; font-weight: 600; cursor: pointer; }
    .error { background: #fff1f0; border: 1px solid #ffb3ad; color: #8a1c13; padding: 0.7rem; border-radius: 8px; margin-bottom: 1rem; }
    .meta { color: #5b6472; font-size: 0.9rem; }
  </style>
</head>
<body>
  <main>
    <h1>Connect ${clientName} to Freebuff MCP</h1>
    ${errorMessage ? `<div class="error" role="alert">${escapeHtml(errorMessage)}</div>` : ''}
    <p><strong>${clientName}</strong> asks to use the tools of this Freebuff MCP connector.</p>
    <p>It will receive these scopes:</p>
    <ul>${scopeItems}</ul>
    <p class="meta">Redirect destination: <code>${escapeHtml(ctx.redirectUri)}</code></p>
    <p class="meta">Resource: <code>${escapeHtml(ctx.resource)}</code></p>
    <form method="post" action="/oauth/authorize" autocomplete="off">
      ${hiddenFields}
      <label for="owner-password">Connector owner password</label>
      <input id="owner-password" name="password" type="password" required autofocus autocomplete="current-password" maxlength="512">
      <button type="submit">Approve access</button>
    </form>
    <p class="meta">Only approve if you started this connection and recognize the client. The password is the value of FREEBUFF_MCP_OAUTH_PASSWORD on this server.</p>
  </main>
</body>
</html>`;
}

async function parseTokenBody(req: IncomingMessage, maxBytes: number): Promise<{ params: URLSearchParams; isJson: boolean }> {
  const raw = await readBody(req, maxBytes);
  const contentType = String(req.headers['content-type'] ?? '').toLowerCase();
  if (contentType.includes('application/json')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new OAuthError('invalid_request', 'Request body is not valid JSON.');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new OAuthError('invalid_request', 'Request body must be a JSON object.');
    }
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof value === 'string') params.set(key, value);
    }
    return { params, isJson: true };
  }
  return { params: new URLSearchParams(raw), isJson: false };
}

export class OAuthHttpHandler {
  private readonly loginLimiter = new AttemptLimiter(20, 15 * 60 * 1000);
  private readonly registrationLimiter = new AttemptLimiter(30, 15 * 60 * 1000);

  constructor(
    private readonly config: Config,
    private readonly oauth: OAuthService,
    private readonly logger: Logger,
  ) {}

  private get enabled(): boolean {
    return Boolean(this.config.oauth && this.config.publicUrl && this.oauth.enabled);
  }

  async handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<boolean> {
    const pathname = url.pathname;
    const isOAuthPath =
      pathname.startsWith('/oauth/') ||
      pathname === '/oauth' ||
      pathname === '/.well-known/oauth-protected-resource' ||
      pathname === '/.well-known/oauth-protected-resource/mcp' ||
      pathname === '/.well-known/oauth-authorization-server' ||
      pathname === '/.well-known/openid-configuration';
    if (!isOAuthPath) return false;
    if (!this.enabled) {
      sendJson(res, 404, { error: 'not_found', error_description: 'OAuth is not enabled on this connector.' });
      return true;
    }

    try {
      if (req.method === 'GET' && (pathname === '/.well-known/oauth-protected-resource' || pathname === '/.well-known/oauth-protected-resource/mcp')) {
        sendJson(res, 200, buildProtectedResourceMetadata(this.config));
        return true;
      }
      if (req.method === 'GET' && (pathname === '/.well-known/oauth-authorization-server' || pathname === '/.well-known/openid-configuration')) {
        sendJson(res, 200, buildAuthorizationServerMetadata(this.config));
        return true;
      }
      if (pathname === '/oauth/register' && req.method === 'POST') {
        await this.handleRegister(req, res);
        return true;
      }
      if (pathname === '/oauth/authorize' && req.method === 'GET') {
        await this.handleAuthorizeGet(res, url);
        return true;
      }
      if (pathname === '/oauth/authorize' && req.method === 'POST') {
        await this.handleAuthorizePost(req, res);
        return true;
      }
      if (pathname === '/oauth/token' && req.method === 'POST') {
        await this.handleToken(req, res);
        return true;
      }
      if (pathname === '/oauth/register' || pathname === '/oauth/authorize' || pathname === '/oauth/token') {
        sendJson(res, 405, { error: 'invalid_request', error_description: 'Method not allowed.' }, { Allow: pathname === '/oauth/authorize' ? 'GET, POST' : 'POST' });
        return true;
      }
      sendJson(res, 404, { error: 'not_found', error_description: 'Unknown OAuth endpoint.' });
      return true;
    } catch (error) {
      this.handleError(req, res, error);
      return true;
    }
  }

  private handleError(req: IncomingMessage, res: ServerResponse, error: unknown): void {
    if (error instanceof BodyTooLargeError) {
      sendJson(res, 413, { error: 'invalid_request', error_description: 'Request body is too large.' });
      return;
    }
    if (error instanceof OAuthError) {
      if (error.redirectUri && this.config.publicUrl) {
        try {
          redirect(res, redirectWithOAuthError(error.redirectUri, this.config.publicUrl, error));
          return;
        } catch {
          // Fall through to a direct error response if the redirect URI is not usable.
        }
      }
      const headers: Record<string, string> = {};
      if (error.status === 401) headers['WWW-Authenticate'] = 'Bearer realm="freebuff-mcp"';
      sendJson(res, error.status, { error: error.error, error_description: error.description }, headers);
      return;
    }
    this.logger.error('oauth_internal_error', {
      method: req.method ?? 'UNKNOWN',
      message: safeSummary(error instanceof Error ? error.message : String(error), 240),
    });
    sendJson(res, 500, { error: 'server_error', error_description: 'An unexpected OAuth error occurred.' });
  }

  private async handleRegister(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const key = remoteKey(req);
    if (this.registrationLimiter.isBlocked(key)) {
      sendJson(res, 429, {
        error: 'temporarily_unavailable',
        error_description: 'Too many dynamic client registration attempts from this address. Wait 15 minutes and try again.',
      });
      return;
    }
    this.registrationLimiter.fail(key);
    const raw = await readBody(req, Math.min(this.config.limits.maxRequestBodyBytes, 65_536));
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new OAuthError('invalid_client_metadata', 'Registration body must be valid JSON.');
    }
    const result = await this.oauth.registerClient(parsed);
    sendJson(res, 201, result);
  }

  private async handleAuthorizeGet(res: ServerResponse, url: URL): Promise<void> {
    const ctx = await this.oauth.parseAuthorize(url.searchParams);
    sendHtml(res, 200, renderConsentPage(ctx));
  }

  private async handleAuthorizePost(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const raw = await readBody(req, Math.min(this.config.limits.maxRequestBodyBytes, 65_536));
    const params = new URLSearchParams(raw);
    const ctx = await this.oauth.parseAuthorize(params);
    const oauth = this.config.oauth!;
    const key = remoteKey(req);
    if (this.loginLimiter.isBlocked(key)) {
      sendJson(res, 429, { error: 'access_denied', error_description: 'Too many failed approval attempts. Wait 15 minutes and try again.' });
      return;
    }
    const password = params.get('password') ?? '';
    if (!passwordMatches(password, oauth.password)) {
      this.loginLimiter.fail(key);
      this.logger.warn('oauth_authorize_failed', { reason: 'bad_password' });
      sendHtml(res, 401, renderConsentPage(ctx, 'Incorrect password. Check the connector owner password and try again.'));
      return;
    }
    this.loginLimiter.clear(key);
    const code = await this.oauth.createAuthorizationCode(ctx);
    const target = new URL(ctx.redirectUri);
    target.searchParams.set('code', code);
    if (ctx.state !== undefined) target.searchParams.set('state', ctx.state);
    target.searchParams.set('iss', this.config.publicUrl!);
    this.logger.info('oauth_authorized', { clientId: ctx.clientId, clientName: ctx.client.clientName, scopes: ctx.scopes });
    redirect(res, target.toString());
  }

  private async handleToken(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const { params } = await parseTokenBody(req, Math.min(this.config.limits.maxRequestBodyBytes, 65_536));
    const grantType = params.get('grant_type') ?? '';
    let tokens;
    if (grantType === 'authorization_code') {
      tokens = await this.oauth.exchangeCode({
        code: params.get('code') ?? undefined,
        clientId: params.get('client_id') ?? undefined,
        redirectUri: params.get('redirect_uri') ?? undefined,
        codeVerifier: params.get('code_verifier') ?? undefined,
        resource: params.get('resource') ?? undefined,
      });
    } else if (grantType === 'refresh_token') {
      tokens = await this.oauth.refresh({
        refreshToken: params.get('refresh_token') ?? undefined,
        clientId: params.get('client_id') ?? undefined,
        resource: params.get('resource') ?? undefined,
      });
    } else {
      throw new OAuthError('unsupported_grant_type', 'grant_type must be authorization_code or refresh_token.');
    }
    sendJson(res, 200, tokens);
  }
}
