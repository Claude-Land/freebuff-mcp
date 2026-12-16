import { ensurePrivateDir } from './atomic-json.js';
import { OAuthService } from './auth/oauth.js';
import { StaticTokenAuthenticator, hashToken } from './auth/tokens.js';
import { scrubConnectorSecretEnv, type Config } from './config.js';
import type { AgentBackend } from './core/agent/backend.js';
import { CodebuffAgentBackend } from './core/agent/sdk-backend.js';
import { ConfirmationService } from './core/confirmations.js';
import { FileService } from './core/files.js';
import { OperationService } from './core/operations.js';
import { ProjectService } from './core/projects.js';
import { createLogger, type Logger } from './logger.js';

export interface AppContext {
  config: Config;
  logger: Logger;
  projects: ProjectService;
  files: FileService;
  confirmations: ConfirmationService;
  operations: OperationService;
  oauth: OAuthService;
  staticTokens: StaticTokenAuthenticator;
  backend: AgentBackend;
}

export interface CreateContextOptions {
  backend?: AgentBackend;
  logger?: Logger;
}

export async function createContext(config: Config, options: CreateContextOptions = {}): Promise<AppContext> {
  scrubConnectorSecretEnv();
  const logger = options.logger ?? createLogger(config.logLevel);
  await ensurePrivateDir(config.stateDir);
  const backend = options.backend ?? new CodebuffAgentBackend({ config, logger });
  const context: AppContext = {
    config,
    logger,
    projects: new ProjectService(config),
    files: new FileService(config),
    confirmations: new ConfirmationService(config.limits.confirmationTtlMs),
    operations: new OperationService(config, backend, logger),
    oauth: new OAuthService(config),
    staticTokens: new StaticTokenAuthenticator(config.staticTokens),
    backend,
  };
  return context;
}

/** Resolve a presented bearer token to a principal, or undefined if it is not valid. */
export async function authenticateBearer(context: AppContext, token: string): Promise<import('./auth/principal.js').Principal | undefined> {
  const staticPrincipal = context.staticTokens.authenticate(token);
  if (staticPrincipal) return staticPrincipal;
  return context.oauth.authenticate(token);
}

export function bearerCredentialId(token: string): string {
  return hashToken(token);
}
