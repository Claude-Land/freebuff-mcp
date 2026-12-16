import type { AppContext } from '../context.js';
import { publicPrincipal, type Principal } from '../auth/principal.js';
import { SERVER_NAME, SERVER_TITLE, SERVER_VERSION } from '../version.js';

export function buildConnectorStatus(context: AppContext, principal: Principal): Record<string, unknown> {
  const { config } = context;
  const agentConfigured = context.backend.isConfigured();
  const hints: string[] = [];
  if (config.workspaceRoots.length === 0) {
    hints.push('No workspace roots are configured. The owner must set FREEBUFF_WORKSPACE_ROOTS and restart the server.');
  }
  if (!agentConfigured) {
    hints.push('Agent runs are disabled because CODEBUFF_API_KEY is not set. Project inspection and management still work.');
  }
  const configuredRedirectHosts = config.oauth ? config.oauth.redirectHosts : [];
  return {
    connector: {
      name: SERVER_NAME,
      title: SERVER_TITLE,
      version: SERVER_VERSION,
      transport: config.transport,
    },
    principal: publicPrincipal(principal),
    capabilities: {
      projectManagement: config.workspaceRoots.length > 0,
      projectInspection: config.workspaceRoots.length > 0,
      agentRuns: agentConfigured,
      destructiveActionsNeedConfirmation: true,
      cloudProjects: false,
      workflows: false,
      accountOrUsage: false,
    },
    agent: {
      configured: agentConfigured,
      backend: context.backend.name,
      activeOperations: context.operations.activeCount(),
      maxConcurrent: config.agent.maxConcurrent,
      defaultMaxSteps: config.agent.maxSteps,
      defaultTimeoutSeconds: Math.floor(config.agent.timeoutMs / 1000),
      maxTimeoutSeconds: Math.floor(config.agent.maxTimeoutMs / 1000),
      note: agentConfigured
        ? 'Runs use the official Codebuff agent SDK with the documented API-key path. Freebuff Cloud projects are not reachable.'
        : 'Set CODEBUFF_API_KEY to enable agent runs. Freebuff has no public headless key.',
    },
    workspaces: config.workspaceRoots.map((root) => ({ id: root.id, name: root.name })),
    oauth: {
      enabled: Boolean(config.oauth && config.publicUrl),
      ...(config.oauth ? { scopes: [...config.oauth.scopes], redirectHosts: configuredRedirectHosts.slice() } : {}),
    },
    limits: {
      maxFileBytes: config.limits.maxFileBytes,
      maxReadLines: config.limits.maxReadLines,
      maxTreeEntries: config.limits.maxTreeEntries,
      maxSearchFiles: config.limits.maxSearchFiles,
      maxSearchMatches: config.limits.maxSearchMatches,
      maxLogEntries: config.limits.maxLogEntries,
    },
    limitations: [
      'Freebuff publishes no REST or GraphQL API for its Cloud projects, chats, workspaces, or account usage. This connector cannot list or control them.',
      'The Freebuff CLI is interactive and has no headless mode. Agent runs instead use the official @codebuff/sdk agent framework and need a Codebuff API key.',
      'Workflows and project secrets are not exposed. Secrets are write-only in Freebuff and are never returned by this connector.',
      'Sensitive files (.env, private keys, credential stores) and .freebuffignore paths are blocked. Symlinks are not followed.',
      'Potentially destructive actions need a short-lived confirmation token from freebuff_request_confirmation.',
    ],
    ...(hints.length > 0 ? { hints } : {}),
  };
}
