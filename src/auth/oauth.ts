import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import path from 'node:path';
import type { Config, OAuthConfig } from '../config.js';
import { ensurePrivateDir, JsonFileQueue, readJsonFile, writeJsonAtomic } from '../atomic-json.js';
import { AppError } from '../errors.js';
import { isScope, type Scope } from '../scopes.js';
import type { Principal } from './principal.js';

export type OAuthErrorCode =
  | 'invalid_request'
  | 'invalid_client'
  | 'invalid_grant'
  | 'unauthorized_client'
  | 'unsupported_grant_type'
  | 'invalid_scope'
  | 'unsupported_response_type'
  | 'invalid_client_metadata'
  | 'access_denied'
  | 'temporarily_unavailable'
  | 'server_error';

export class OAuthError extends Error {
  constructor(
    readonly error: OAuthErrorCode,
    readonly description: string,
    readonly status = 400,
    readonly redirectUri?: string,
    readonly state?: string,
  ) {
    super(description);
    this.name = 'OAuthError';
  }
}

interface OAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: 'none';
  grantTypes: Array<'authorization_code' | 'refresh_token'>;
  responseTypes: ['code'];
  createdAt: string;
}

interface StoredAccessToken {
  clientId: string;
  scopes: Scope[];
  resource: string;
  createdAt: string;
  expiresAt: number;
}

interface StoredRefreshToken {
  clientId: string;
  scopes: Scope[];
  resource: string;
  createdAt: string;
  expiresAt: number;
}

interface StoredCode {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: Scope[];
  resource: string;
  expiresAt: number;
}

interface OAuthStateFile {
  version: 1;
  clients: Record<string, OAuthClient>;
  accessTokens: Record<string, StoredAccessToken>;
  refreshTokens: Record<string, StoredRefreshToken>;
}

export interface AuthorizeContext {
  client: OAuthClient;
  redirectUri: string;
  state: string | undefined;
  scopes: Scope[];
  offlineAccess: boolean;
  resource: string;
  codeChallenge: string;
  scopeParam: string;
  clientId: string;
  responseType: 'code';
}

export interface TokenResponse {
  access_token: string;
  token_type: 'Bearer';
  expires_in: number;
  refresh_token: string;
  scope: string;
}

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value, 'utf8').digest();
}

function randomToken(prefix: string, bytes = 32): string {
  return `${prefix}${randomBytes(bytes).toString('base64url')}`;
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, 'utf8');
  const right = Buffer.from(b, 'utf8');
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

const PKCE_PATTERN = /^[A-Za-z0-9._~-]{43,128}$/;

function emptyState(): OAuthStateFile {
  return { version: 1, clients: {}, accessTokens: {}, refreshTokens: {} };
}

function normalizeScopeList(values: string[]): Scope[] {
  const scopes: Scope[] = [];
  for (const value of values) {
    if (isScope(value) && !scopes.includes(value)) scopes.push(value);
  }
  return scopes;
}

export function protectedResourceId(config: Config): string {
  if (!config.publicUrl) {
    throw new AppError('CONFIGURATION_ERROR', 'OAuth needs FREEBUFF_MCP_PUBLIC_URL.');
  }
  return `${config.publicUrl}/mcp`;
}

export function validateRedirectUri(raw: unknown, allowedHosts: readonly string[]): string {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) {
    throw new OAuthError('invalid_client_metadata', 'redirect_uris must contain non-empty URL strings up to 2048 characters.');
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new OAuthError('invalid_client_metadata', 'redirect_uris contains an invalid URL.');
  }
  if (url.username || url.password || url.hash) {
    throw new OAuthError('invalid_client_metadata', 'redirect_uris must not include credentials or fragments.');
  }
  const host = url.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new OAuthError('invalid_client_metadata', 'redirect_uris must use https, except for loopback hosts.');
  }
  const allowed = allowedHosts.some((candidate) => {
    const normalized = candidate.toLowerCase();
    if (host === normalized) return true;
    if (!loopback && host.endsWith(`.${normalized}`)) return true;
    return false;
  });
  if (!allowed) {
    throw new OAuthError('invalid_client_metadata', `redirect host "${host}" is not allowed for this connector.`);
  }
  return url.toString();
}

export class OAuthService {
  private readonly statePath: string;
  private readonly queue = new JsonFileQueue();
  private readonly codes = new Map<string, StoredCode>();
  private state: OAuthStateFile | undefined;

  constructor(private readonly config: Config) {
    this.statePath = path.join(config.stateDir, 'oauth.json');
  }

  get enabled(): boolean {
    return Boolean(this.config.oauth && this.config.publicUrl);
  }

  /** Tokens are bound to this resource; changing the public URL invalidates older tokens. */
  private currentResource(): string | undefined {
    return this.config.publicUrl ? `${this.config.publicUrl}/mcp` : undefined;
  }

  private get oauthConfig(): OAuthConfig {
    if (!this.config.oauth || !this.config.publicUrl) {
      throw new OAuthError('invalid_request', 'OAuth is not enabled on this connector.');
    }
    return this.config.oauth;
  }

  private async loadUnlocked(): Promise<OAuthStateFile> {
    if (this.state) return this.state;
    await ensurePrivateDir(this.config.stateDir);
    const loaded = await readJsonFile<OAuthStateFile>(this.statePath, emptyState);
    if (
      !loaded ||
      loaded.version !== 1 ||
      typeof loaded.clients !== 'object' ||
      typeof loaded.accessTokens !== 'object' ||
      typeof loaded.refreshTokens !== 'object' ||
      loaded.clients === null ||
      loaded.accessTokens === null ||
      loaded.refreshTokens === null
    ) {
      throw new AppError('INTERNAL_ERROR', 'OAuth state file has an unsupported format.', {
        hint: 'Check FREEBUFF_STATE_DIR/oauth.json.',
      });
    }
    this.state = loaded;
    return loaded;
  }

  private pruneUnlocked(state: OAuthStateFile, now = Date.now()): boolean {
    let changed = false;
    for (const [key, token] of Object.entries(state.accessTokens)) {
      if (token.expiresAt <= now) {
        delete state.accessTokens[key];
        changed = true;
      }
    }
    for (const [key, token] of Object.entries(state.refreshTokens)) {
      if (token.expiresAt <= now) {
        delete state.refreshTokens[key];
        changed = true;
      }
    }
    return changed;
  }

  private async persistUnlocked(state: OAuthStateFile): Promise<void> {
    await writeJsonAtomic(this.statePath, state);
  }

  async registerClient(body: unknown): Promise<Record<string, unknown>> {
    const oauth = this.oauthConfig;
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new OAuthError('invalid_client_metadata', 'Registration body must be a JSON object.');
    }
    const record = body as Record<string, unknown>;
    if (record.token_endpoint_auth_method !== undefined && record.token_endpoint_auth_method !== 'none') {
      throw new OAuthError('invalid_client_metadata', 'Only public clients with token_endpoint_auth_method "none" are supported.');
    }
    if (record.response_types !== undefined) {
      if (!Array.isArray(record.response_types) || record.response_types.length !== 1 || record.response_types[0] !== 'code') {
        throw new OAuthError('invalid_client_metadata', 'response_types must be ["code"].');
      }
    }
    let grantTypes: Array<'authorization_code' | 'refresh_token'> = ['authorization_code', 'refresh_token'];
    if (record.grant_types !== undefined) {
      if (!Array.isArray(record.grant_types) || record.grant_types.some((item) => item !== 'authorization_code' && item !== 'refresh_token')) {
        throw new OAuthError('invalid_client_metadata', 'grant_types may contain only authorization_code and refresh_token.');
      }
      if (!record.grant_types.includes('authorization_code')) {
        throw new OAuthError('invalid_client_metadata', 'grant_types must include authorization_code.');
      }
      grantTypes = [...new Set(record.grant_types)] as Array<'authorization_code' | 'refresh_token'>;
    }
    if (!Array.isArray(record.redirect_uris) || record.redirect_uris.length === 0 || record.redirect_uris.length > 10) {
      throw new OAuthError('invalid_client_metadata', 'redirect_uris must contain between 1 and 10 URLs.');
    }
    const redirectUris: string[] = [];
    for (const raw of record.redirect_uris) {
      const uri = validateRedirectUri(raw, oauth.redirectHosts);
      if (!redirectUris.includes(uri)) redirectUris.push(uri);
    }
    let clientName = 'MCP client';
    if (record.client_name !== undefined) {
      if (typeof record.client_name !== 'string' || record.client_name.trim().length === 0 || record.client_name.length > 100) {
        throw new OAuthError('invalid_client_metadata', 'client_name must be a non-empty string of at most 100 characters.');
      }
      clientName = record.client_name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) || 'MCP client';
    }

    return this.queue.run(async () => {
      const state = await this.loadUnlocked();
      const now = Date.now();
      const changed = this.pruneUnlocked(state, now);
      if (Object.keys(state.clients).length >= oauth.maxClients) {
        // Evict the oldest client that has no tokens and no pending authorization code.
        // Active clients are never evicted; if every slot is active, reject registration.
        const activeClientIds = new Set<string>();
        for (const token of Object.values(state.accessTokens)) activeClientIds.add(token.clientId);
        for (const token of Object.values(state.refreshTokens)) activeClientIds.add(token.clientId);
        for (const code of this.codes.values()) activeClientIds.add(code.clientId);
        const removable = Object.values(state.clients)
          .filter((client) => !activeClientIds.has(client.clientId))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        if (removable.length === 0) {
          throw new OAuthError('temporarily_unavailable', 'The connector has reached its active dynamic client limit. Try again later.', 503);
        }
        delete state.clients[removable[0]!.clientId];
      }
      const clientId = randomToken('fbmcp_', 18);
      const client: OAuthClient = {
        clientId,
        clientName,
        redirectUris,
        tokenEndpointAuthMethod: 'none',
        grantTypes,
        responseTypes: ['code'],
        createdAt: new Date(now).toISOString(),
      };
      state.clients[clientId] = client;
      await this.persistUnlocked(state);
      void changed;
      return {
        client_id: clientId,
        client_id_issued_at: Math.floor(now / 1000),
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: client.grantTypes,
        response_types: client.responseTypes,
        token_endpoint_auth_method: client.tokenEndpointAuthMethod,
      };
    });
  }

  private async readState<T>(task: (state: OAuthStateFile, now: number) => T): Promise<T> {
    return this.queue.run(async () => {
      const state = await this.loadUnlocked();
      return task(state, Date.now());
    });
  }

  async parseAuthorize(params: URLSearchParams): Promise<AuthorizeContext> {
    const oauth = this.oauthConfig;
    const clientId = params.get('client_id') ?? '';
    const redirectUri = params.get('redirect_uri') ?? '';
    const state = params.get('state') ?? undefined;
    if (state !== undefined && state.length > 1024) {
      throw new OAuthError('invalid_request', 'state is too long.');
    }
    if (!clientId) throw new OAuthError('invalid_request', 'client_id is required.');
    if (!redirectUri) throw new OAuthError('invalid_request', 'redirect_uri is required.');

    return this.readState((store, now) => {
      const client = store.clients[clientId];
      if (!client) {
        throw new OAuthError('invalid_client', 'Unknown client_id. Register the client with /oauth/register first.');
      }
      if (!client.redirectUris.includes(redirectUri)) {
        throw new OAuthError('invalid_request', 'redirect_uri does not match a registered redirect URI for this client.');
      }
      const redirectable = (error: OAuthErrorCode, description: string): OAuthError =>
        new OAuthError(error, description, 400, redirectUri, state);
      if (params.get('response_type') !== 'code') {
        throw redirectable('unsupported_response_type', 'response_type must be "code".');
      }
      if (!client.grantTypes.includes('authorization_code')) {
        throw redirectable('unauthorized_client', 'This client is not allowed to use the authorization code grant.');
      }
      const codeChallenge = params.get('code_challenge') ?? '';
      if (params.get('code_challenge_method') !== 'S256' || !PKCE_PATTERN.test(codeChallenge)) {
        throw redirectable('invalid_request', 'PKCE with code_challenge_method=S256 and a valid code_challenge is required.');
      }
      const rawScope = (params.get('scope') ?? '').trim();
      if (rawScope.length > 500) {
        throw redirectable('invalid_scope', 'scope is too long.');
      }
      const requestedParts = rawScope ? rawScope.split(/\s+/).filter(Boolean) : [];
      let offlineAccess = false;
      const requestedScopes: string[] = [];
      for (const part of requestedParts) {
        if (part === 'offline_access') {
          offlineAccess = true;
          continue;
        }
        if (!isScope(part)) {
          throw redirectable('invalid_scope', `Unsupported scope: ${part}`);
        }
        if (!oauth.scopes.includes(part)) {
          throw redirectable('invalid_scope', `Scope "${part}" is not enabled for OAuth on this connector.`);
        }
        if (!requestedScopes.includes(part)) requestedScopes.push(part);
      }
      let scopes: Scope[];
      if (rawScope === '') {
        scopes = [...oauth.scopes];
      } else if (requestedScopes.length === 0) {
        throw redirectable('invalid_scope', 'scope must include at least one connector scope; offline_access alone grants no access.');
      } else {
        scopes = normalizeScopeList(requestedScopes);
      }
      const expectedResource = `${this.config.publicUrl}/mcp`;
      const rawResource = params.get('resource');
      if (rawResource !== null && rawResource !== '' && rawResource !== expectedResource) {
        throw redirectable('invalid_request', `resource must be ${expectedResource}`);
      }
      // Codes are issued only after the owner approves on the consent page.
      void now;
      return {
        client,
        redirectUri,
        state,
        scopes,
        offlineAccess,
        resource: expectedResource,
        codeChallenge,
        scopeParam: rawScope,
        clientId,
        responseType: 'code' as const,
      };
    });
  }

  async createAuthorizationCode(ctx: AuthorizeContext): Promise<string> {
    return this.queue.run(async () => {
      await this.loadUnlocked();
      const now = Date.now();
      for (const [key, code] of this.codes) {
        if (code.expiresAt <= now) this.codes.delete(key);
      }
      if (this.codes.size >= 1_000) {
        throw new OAuthError('server_error', 'Too many pending authorization requests. Try again in a few minutes.', 503);
      }
      const code = randomToken('fbcode_', 32);
      this.codes.set(sha256(code), {
        clientId: ctx.client.clientId,
        redirectUri: ctx.redirectUri,
        codeChallenge: ctx.codeChallenge,
        scopes: ctx.scopes,
        resource: ctx.resource,
        expiresAt: now + this.oauthConfig.codeTtlMs,
      });
      return code;
    });
  }

  private issueTokensUnlocked(
    state: OAuthStateFile,
    clientId: string,
    scopes: Scope[],
    resource: string,
    now: number,
  ): TokenResponse {
    const oauth = this.oauthConfig;
    const accessToken = randomToken('fbat_', 32);
    const refreshToken = randomToken('fbrt_', 32);
    state.accessTokens[sha256(accessToken)] = {
      clientId,
      scopes: [...scopes],
      resource,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + oauth.accessTokenTtlMs,
    };
    state.refreshTokens[sha256(refreshToken)] = {
      clientId,
      scopes: [...scopes],
      resource,
      createdAt: new Date(now).toISOString(),
      expiresAt: now + oauth.refreshTokenTtlMs,
    };
    return {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: Math.floor(oauth.accessTokenTtlMs / 1000),
      refresh_token: refreshToken,
      scope: scopes.join(' '),
    };
  }

  async exchangeCode(input: { code?: string | undefined; clientId?: string | undefined; redirectUri?: string | undefined; codeVerifier?: string | undefined; resource?: string | undefined }): Promise<TokenResponse> {
    const oauth = this.oauthConfig;
    const { code, clientId, redirectUri, codeVerifier, resource } = input;
    if (!code || !clientId || !redirectUri || !codeVerifier) {
      throw new OAuthError('invalid_request', 'code, client_id, redirect_uri, and code_verifier are required.');
    }
    return this.queue.run(async () => {
      const state = await this.loadUnlocked();
      const now = Date.now();
      const changed = this.pruneUnlocked(state, now);
      const client = state.clients[clientId];
      if (!client) throw new OAuthError('invalid_client', 'Unknown client_id.', 401);
      if (!client.grantTypes.includes('authorization_code')) {
        throw new OAuthError('unauthorized_client', 'This client is not allowed to use the authorization code grant.');
      }
      const key = sha256(code);
      const stored = this.codes.get(key);
      this.codes.delete(key);
      const invalid = (): never => {
        throw new OAuthError('invalid_grant', 'The authorization code is invalid, expired, already used, or does not match this request.');
      };
      if (!stored || stored.expiresAt <= now) return invalid();
      if (stored.resource !== this.currentResource()) return invalid();
      if (stored.clientId !== clientId) return invalid();
      if (stored.redirectUri !== redirectUri) return invalid();
      if (resource !== undefined && resource !== '' && resource !== stored.resource) return invalid();
      if (!PKCE_PATTERN.test(codeVerifier)) return invalid();
      const computed = sha256Buffer(codeVerifier).toString('base64url');
      if (!safeEqual(computed, stored.codeChallenge)) return invalid();
      const tokens = this.issueTokensUnlocked(state, clientId, stored.scopes, stored.resource, now);
      await this.persistUnlocked(state);
      void changed;
      return tokens;
    });
  }

  async refresh(input: { refreshToken?: string | undefined; clientId?: string | undefined; resource?: string | undefined }): Promise<TokenResponse> {
    const { refreshToken, clientId, resource } = input;
    if (!refreshToken || !clientId) {
      throw new OAuthError('invalid_request', 'refresh_token and client_id are required.');
    }
    return this.queue.run(async () => {
      const state = await this.loadUnlocked();
      const now = Date.now();
      this.pruneUnlocked(state, now);
      const client = state.clients[clientId];
      if (!client) throw new OAuthError('invalid_client', 'Unknown client_id.', 401);
      if (!client.grantTypes.includes('refresh_token')) {
        throw new OAuthError('unauthorized_client', 'This client is not allowed to refresh tokens.');
      }
      const key = sha256(refreshToken);
      const stored = state.refreshTokens[key];
      if (!stored || stored.expiresAt <= now || stored.clientId !== clientId || stored.resource !== this.currentResource()) {
        throw new OAuthError('invalid_grant', 'The refresh token is invalid, expired, or already rotated.');
      }
      if (resource !== undefined && resource !== '' && resource !== stored.resource) {
        throw new OAuthError('invalid_grant', 'The resource does not match the token audience.');
      }
      delete state.refreshTokens[key];
      const tokens = this.issueTokensUnlocked(state, clientId, stored.scopes, stored.resource, now);
      await this.persistUnlocked(state);
      return tokens;
    });
  }

  async authenticate(accessToken: string): Promise<Principal | undefined> {
    if (!this.enabled || !accessToken || accessToken.length > 4096) return undefined;
    return this.queue.run(async () => {
      const state = await this.loadUnlocked();
      const key = sha256(accessToken);
      const stored = state.accessTokens[key];
      if (!stored) return undefined;
      const now = Date.now();
      if (stored.expiresAt <= now || stored.resource !== this.currentResource()) {
        delete state.accessTokens[key];
        await this.persistUnlocked(state);
        return undefined;
      }
      const client = state.clients[stored.clientId];
      return {
        subject: 'owner',
        scopes: [...stored.scopes],
        method: 'oauth' as const,
        credentialId: `oauth:${key}`,
        clientId: stored.clientId,
        ...(client ? { clientName: client.clientName } : {}),
      };
    });
  }
}

export function redirectWithOAuthError(redirectUri: string, issuer: string, error: OAuthError): string {
  const url = new URL(redirectUri);
  url.searchParams.set('error', error.error);
  if (error.description) url.searchParams.set('error_description', error.description);
  if (error.state) url.searchParams.set('state', error.state);
  url.searchParams.set('iss', issuer);
  return url.toString();
}
