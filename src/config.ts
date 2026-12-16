import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ConfigError } from './errors.js';
import { parseLogLevel, type LogLevel } from './logger.js';
import { parseScopes, type Scope } from './scopes.js';
import { SLUG_PATTERN, slugify } from './path-utils.js';

export type TransportKind = 'stdio' | 'http';

export interface WorkspaceRoot {
  id: string;
  name: string;
  path: string;
}

export interface StaticTokenConfig {
  token: string;
  subject: string;
  scopes: Scope[];
}

export interface OAuthConfig {
  password: string;
  scopes: Scope[];
  redirectHosts: string[];
  accessTokenTtlMs: number;
  refreshTokenTtlMs: number;
  codeTtlMs: number;
  maxClients: number;
}

export interface AgentConfig {
  apiKey: string | undefined;
  maxSteps: number;
  timeoutMs: number;
  maxTimeoutMs: number;
  maxConcurrent: number;
  maxPromptChars: number;
}

export interface LimitsConfig {
  maxFileBytes: number;
  maxReadLines: number;
  maxTreeEntries: number;
  maxTreeDepth: number;
  maxSearchFiles: number;
  maxSearchMatches: number;
  maxLogEntries: number;
  maxOperationsRetained: number;
  maxRequestBodyBytes: number;
  confirmationTtlMs: number;
}

export interface Config {
  transport: TransportKind;
  host: string;
  port: number;
  publicUrl: string | undefined;
  workspaceRoots: WorkspaceRoot[];
  stateDir: string;
  stdioScopes: Scope[];
  staticTokens: StaticTokenConfig[];
  oauth: OAuthConfig | undefined;
  allowedHosts: string[];
  logLevel: LogLevel;
  agent: AgentConfig;
  limits: LimitsConfig;
}

function requireInt(value: string | undefined, name: string, fallback: number, min: number, max: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new ConfigError(`${name} must be an integer between ${min} and ${max}.`);
  }
  return parsed;
}

function optionalString(env: NodeJS.ProcessEnv, name: string): string | undefined {
  const value = env[name];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

const SECRET_ENV_VARS = ['CODEBUFF_API_KEY', 'FREEBUFF_MCP_AUTH_TOKENS', 'FREEBUFF_MCP_AUTH_TOKENS_FILE', 'FREEBUFF_MCP_OAUTH_PASSWORD'] as const;

/**
 * Remove connector secrets from the process environment after configuration is loaded.
 * Agent terminal commands spawned by the SDK inherit process.env, so keeping secrets
 * there would expose them to every run. Config keeps the values in memory.
 */
export function scrubConnectorSecretEnv(env: NodeJS.ProcessEnv = process.env): void {
  for (const name of SECRET_ENV_VARS) delete env[name];
}

function parseJson(value: string, name: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    throw new ConfigError(`${name} must contain valid JSON.`);
  }
}

function validateSubject(value: unknown, name: string): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9._:@-]{1,64}$/.test(value)) {
    throw new ConfigError(`${name} must match [A-Za-z0-9._:@-]{1,64}.`);
  }
  return value;
}

function loadWorkspaceRoots(env: NodeJS.ProcessEnv): WorkspaceRoot[] {
  const raw = optionalString(env, 'FREEBUFF_WORKSPACE_ROOTS');
  if (raw === undefined) return [];
  const parsed = parseJson(raw, 'FREEBUFF_WORKSPACE_ROOTS');
  if (!Array.isArray(parsed)) {
    throw new ConfigError('FREEBUFF_WORKSPACE_ROOTS must be a JSON array of absolute directory paths or {id, name, path} objects.');
  }

  const roots: WorkspaceRoot[] = [];
  const usedIds = new Set<string>();
  const usedPaths = new Set<string>();

  for (const entry of parsed) {
    let rawPath: string;
    let explicitId: string | undefined;
    let explicitName: string | undefined;
    if (typeof entry === 'string') {
      rawPath = entry;
    } else if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>;
      if (typeof record.path !== 'string') {
        throw new ConfigError('Each FREEBUFF_WORKSPACE_ROOTS object needs a string "path".');
      }
      rawPath = record.path;
      if (record.id !== undefined) {
        if (typeof record.id !== 'string' || !SLUG_PATTERN.test(record.id)) {
          throw new ConfigError('Workspace root "id" must match ^[a-z0-9][a-z0-9-]{0,47}$.');
        }
        explicitId = record.id;
      }
      if (record.name !== undefined) {
        if (typeof record.name !== 'string' || record.name.trim() === '' || record.name.length > 80) {
          throw new ConfigError('Workspace root "name" must be a non-empty string of at most 80 characters.');
        }
        explicitName = record.name.trim();
      }
    } else {
      throw new ConfigError('FREEBUFF_WORKSPACE_ROOTS entries must be strings or objects.');
    }

    if (!path.isAbsolute(rawPath)) {
      throw new ConfigError(`Workspace root must be an absolute path: ${rawPath}`);
    }
    let realPath: string;
    try {
      realPath = fs.realpathSync(rawPath);
      if (!fs.statSync(realPath).isDirectory()) {
        throw new ConfigError(`Workspace root is not a directory: ${rawPath}`);
      }
    } catch (error) {
      if (error instanceof ConfigError) throw error;
      throw new ConfigError(`Workspace root does not exist or cannot be read: ${rawPath}`);
    }
    if (usedPaths.has(realPath)) continue;
    usedPaths.add(realPath);

    const baseName = path.basename(realPath) || 'workspace';
    let id = explicitId ?? slugify(baseName);
    if (!SLUG_PATTERN.test(id)) id = 'workspace';
    if (usedIds.has(id)) {
      if (explicitId) throw new ConfigError(`Duplicate workspace root id: ${id}`);
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);
    roots.push({ id, name: explicitName ?? baseName, path: realPath });
  }
  return roots;
}

function parseStaticTokens(raw: unknown, source: string): StaticTokenConfig[] {
  if (!Array.isArray(raw)) {
    throw new ConfigError(`${source} must be a JSON array of {token, subject, scopes} objects.`);
  }
  const tokens: StaticTokenConfig[] = [];
  for (const [index, entry] of raw.entries()) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      throw new ConfigError(`${source}[${index}] must be an object.`);
    }
    const record = entry as Record<string, unknown>;
    if (typeof record.token !== 'string' || record.token.length < 32 || /\s/.test(record.token)) {
      throw new ConfigError(`${source}[${index}].token must be at least 32 characters with no whitespace.`);
    }
    const subject = validateSubject(record.subject, `${source}[${index}].subject`);
    const scopesRaw = record.scopes;
    if (!Array.isArray(scopesRaw) || !scopesRaw.every((scope) => typeof scope === 'string')) {
      throw new ConfigError(`${source}[${index}].scopes must be an array of scope names.`);
    }
    const scopes = parseScopes(scopesRaw as string[], `${source}[${index}].scopes`);
    tokens.push({ token: record.token, subject, scopes });
  }
  return tokens;
}

function loadStaticTokens(env: NodeJS.ProcessEnv): StaticTokenConfig[] {
  const tokens: StaticTokenConfig[] = [];
  const inline = optionalString(env, 'FREEBUFF_MCP_AUTH_TOKENS');
  if (inline !== undefined) {
    tokens.push(...parseStaticTokens(parseJson(inline, 'FREEBUFF_MCP_AUTH_TOKENS'), 'FREEBUFF_MCP_AUTH_TOKENS'));
  }
  const file = optionalString(env, 'FREEBUFF_MCP_AUTH_TOKENS_FILE');
  if (file !== undefined) {
    if (!path.isAbsolute(file)) {
      throw new ConfigError('FREEBUFF_MCP_AUTH_TOKENS_FILE must be an absolute path.');
    }
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch {
      throw new ConfigError(`Cannot read FREEBUFF_MCP_AUTH_TOKENS_FILE: ${file}`);
    }
    tokens.push(...parseStaticTokens(parseJson(raw, 'FREEBUFF_MCP_AUTH_TOKENS_FILE'), 'FREEBUFF_MCP_AUTH_TOKENS_FILE'));
  }
  const seen = new Set<string>();
  for (const entry of tokens) {
    if (seen.has(entry.token)) {
      throw new ConfigError('Each static bearer token must be unique. A duplicate token was configured.');
    }
    seen.add(entry.token);
  }
  return tokens;
}

function parsePublicUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ConfigError('FREEBUFF_MCP_PUBLIC_URL must be a valid URL.');
  }
  const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1' || url.hostname === '[::1]';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new ConfigError('FREEBUFF_MCP_PUBLIC_URL must use https, except for loopback hosts during local development.');
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new ConfigError('FREEBUFF_MCP_PUBLIC_URL must not include credentials, a query string, or a fragment.');
  }
  if (url.pathname !== '/' && url.pathname !== '') {
    throw new ConfigError('FREEBUFF_MCP_PUBLIC_URL must be an origin without a path. The MCP endpoint is added as /mcp by the docs.');
  }
  return url.origin;
}

function loadOAuth(env: NodeJS.ProcessEnv, publicUrl: string | undefined): OAuthConfig | undefined {
  const password = optionalString(env, 'FREEBUFF_MCP_OAUTH_PASSWORD');
  if (password === undefined) return undefined;
  if (password.length < 12) {
    throw new ConfigError('FREEBUFF_MCP_OAUTH_PASSWORD must be at least 12 characters.');
  }
  if (password.length > 512) {
    throw new ConfigError('FREEBUFF_MCP_OAUTH_PASSWORD must be at most 512 characters.');
  }
  if (publicUrl === undefined) {
    throw new ConfigError('FREEBUFF_MCP_PUBLIC_URL is required when FREEBUFF_MCP_OAUTH_PASSWORD is set.');
  }
  const scopesRaw = optionalString(env, 'FREEBUFF_MCP_OAUTH_SCOPES');
  const scopes = scopesRaw ? parseScopes(scopesRaw, 'FREEBUFF_MCP_OAUTH_SCOPES') : parseScopes(['read', 'write', 'run']);
  const hostsRaw = optionalString(env, 'FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS');
  const redirectHosts = (hostsRaw ?? 'chatgpt.com,platform.openai.com,claude.ai,claude.com,localhost,127.0.0.1')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);
  if (redirectHosts.length === 0) {
    throw new ConfigError('FREEBUFF_MCP_OAUTH_REDIRECT_HOSTS must list at least one allowed redirect host.');
  }
  return {
    password,
    scopes,
    redirectHosts,
    accessTokenTtlMs: 60 * 60 * 1000,
    refreshTokenTtlMs: 30 * 24 * 60 * 60 * 1000,
    codeTtlMs: 5 * 60 * 1000,
    maxClients: 200,
  };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env, options: { transportOverride?: string } = {}): Config {
  const rawTransport = (options.transportOverride ?? optionalString(env, 'FREEBUFF_MCP_TRANSPORT') ?? 'stdio').toLowerCase();
  if (rawTransport !== 'stdio' && rawTransport !== 'http') {
    throw new ConfigError('Transport must be "stdio" or "http". Usage: freebuff-mcp [stdio|http]');
  }
  const transport: TransportKind = rawTransport;

  const publicUrlRaw = optionalString(env, 'FREEBUFF_MCP_PUBLIC_URL');
  const publicUrl = publicUrlRaw ? parsePublicUrl(publicUrlRaw) : undefined;

  const host = optionalString(env, 'FREEBUFF_MCP_HOST') ?? '127.0.0.1';
  const port = requireInt(env.FREEBUFF_MCP_PORT, 'FREEBUFF_MCP_PORT', 8787, 1, 65535);

  const stateDirRaw = optionalString(env, 'FREEBUFF_STATE_DIR') ?? path.join(os.homedir(), '.freebuff-mcp');
  const stateDir = path.resolve(stateDirRaw);

  const scopesRaw = optionalString(env, 'FREEBUFF_MCP_SCOPES');
  const stdioScopes = scopesRaw ? parseScopes(scopesRaw, 'FREEBUFF_MCP_SCOPES') : parseScopes(['read', 'write', 'run']);

  const staticTokens = loadStaticTokens(env);
  const oauth = loadOAuth(env, publicUrl);

  if (transport === 'http' && staticTokens.length === 0 && !oauth) {
    throw new ConfigError(
      'HTTP transport needs authentication. Set FREEBUFF_MCP_AUTH_TOKENS or FREEBUFF_MCP_AUTH_TOKENS_FILE for static bearer tokens, or configure FREEBUFF_MCP_PUBLIC_URL and FREEBUFF_MCP_OAUTH_PASSWORD for OAuth.',
    );
  }

  const allowedHosts = (optionalString(env, 'FREEBUFF_MCP_ALLOWED_HOSTS') ?? '')
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const maxSteps = requireInt(env.FREEBUFF_AGENT_MAX_STEPS, 'FREEBUFF_AGENT_MAX_STEPS', 30, 1, 100);
  const maxTimeoutMs = requireInt(env.FREEBUFF_AGENT_MAX_TIMEOUT_MS, 'FREEBUFF_AGENT_MAX_TIMEOUT_MS', 1_800_000, 30_000, 3_600_000);
  const timeoutMs = requireInt(env.FREEBUFF_AGENT_TIMEOUT_MS, 'FREEBUFF_AGENT_TIMEOUT_MS', 600_000, 30_000, maxTimeoutMs);

  const apiKey = optionalString(env, 'CODEBUFF_API_KEY');

  return {
    transport,
    host,
    port,
    publicUrl,
    workspaceRoots: loadWorkspaceRoots(env),
    stateDir,
    stdioScopes,
    staticTokens,
    oauth,
    allowedHosts,
    logLevel: parseLogLevel(env.FREEBUFF_MCP_LOG_LEVEL),
    agent: {
      apiKey,
      maxSteps,
      timeoutMs,
      maxTimeoutMs,
      maxConcurrent: requireInt(env.FREEBUFF_AGENT_MAX_CONCURRENT, 'FREEBUFF_AGENT_MAX_CONCURRENT', 2, 1, 10),
      maxPromptChars: 20_000,
    },
    limits: {
      maxFileBytes: requireInt(env.FREEBUFF_MAX_FILE_BYTES, 'FREEBUFF_MAX_FILE_BYTES', 262_144, 1_024, 10_485_760),
      maxReadLines: requireInt(env.FREEBUFF_MAX_READ_LINES, 'FREEBUFF_MAX_READ_LINES', 500, 1, 2_000),
      maxTreeEntries: requireInt(env.FREEBUFF_MAX_TREE_ENTRIES, 'FREEBUFF_MAX_TREE_ENTRIES', 5_000, 100, 50_000),
      maxTreeDepth: 5,
      maxSearchFiles: requireInt(env.FREEBUFF_MAX_SEARCH_FILES, 'FREEBUFF_MAX_SEARCH_FILES', 2_000, 50, 20_000),
      maxSearchMatches: 200,
      maxLogEntries: requireInt(env.FREEBUFF_MAX_LOG_ENTRIES, 'FREEBUFF_MAX_LOG_ENTRIES', 5_000, 100, 20_000),
      maxOperationsRetained: requireInt(env.FREEBUFF_MAX_OPERATIONS, 'FREEBUFF_MAX_OPERATIONS', 200, 10, 2_000),
      maxRequestBodyBytes: requireInt(env.FREEBUFF_MCP_MAX_BODY_BYTES, 'FREEBUFF_MCP_MAX_BODY_BYTES', 1_048_576, 16_384, 4_194_304),
      confirmationTtlMs: 5 * 60 * 1000,
    },
  };
}
