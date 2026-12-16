import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import type { Principal } from '../auth/principal.js';
import type { AppContext } from '../context.js';
import { getGitHistory, getGitInfo } from '../core/git.js';
import { buildConnectorStatus } from '../core/status.js';
import { AppError, errorShape } from '../errors.js';
import { decodeCursor, encodeCursor } from '../pagination.js';
import { safeSummary } from '../redact.js';
import { requireScope, type Scope } from '../scopes.js';
import { SERVER_INSTRUCTIONS } from './instructions.js';
import { registerConnectorResources } from './resources.js';
import { SERVER_NAME, SERVER_TITLE, SERVER_VERSION } from '../version.js';

const READ_ONLY: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const READ_REMOTE: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true,
};

const ADDITIVE_WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
};

const UPDATE_WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};

const DESTRUCTIVE_WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: true,
  openWorldHint: false,
};

function successResult(data: unknown): CallToolResult {
  const payload = { ok: true, data } as Record<string, unknown>;
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function errorResult(error: AppError, meta?: Record<string, unknown>): CallToolResult {
  const payload = { ok: false, error: errorShape(error, error.code !== 'INTERNAL_ERROR') } as Record<string, unknown>;
  return {
    content: [{ type: 'text', text: JSON.stringify(payload) }],
    structuredContent: payload,
    isError: true,
    ...(meta ? { _meta: meta } : {}),
  };
}

export function createMcpServer(context: AppContext, principal: Principal): McpServer {
  const oauthEnabled = Boolean(context.config.oauth && context.config.publicUrl && context.oauth.enabled);
  const server = new McpServer(
    { name: SERVER_NAME, version: SERVER_VERSION, title: SERVER_TITLE },
    { instructions: SERVER_INSTRUCTIONS },
  );

  function metaFor(scope: Scope): Record<string, unknown> | undefined {
    return oauthEnabled ? { securitySchemes: [{ type: 'oauth2', scopes: [scope] }] } : undefined;
  }

  async function safely(tool: string, scope: Scope, handler: () => Promise<unknown>): Promise<CallToolResult> {
    const started = Date.now();
    try {
      requireScope(principal.scopes, scope);
      const data = await handler();
      context.logger.info('tool_call', {
        tool,
        subject: principal.subject,
        outcome: 'ok',
        durationMs: Date.now() - started,
      });
      return successResult(data);
    } catch (error) {
      let appError: AppError;
      if (error instanceof AppError) {
        appError = error;
      } else {
        context.logger.error('tool_internal_error', {
          tool,
          subject: principal.subject,
          message: safeSummary(error instanceof Error ? error.message : String(error), 300),
        });
        appError = new AppError('INTERNAL_ERROR', 'An unexpected connector error occurred.');
      }
      context.logger.info('tool_call', {
        tool,
        subject: principal.subject,
        outcome: 'error',
        errorCode: appError.code,
        durationMs: Date.now() - started,
      });
      let meta: Record<string, unknown> | undefined;
      if (appError.code === 'FORBIDDEN' && oauthEnabled && principal.method === 'oauth' && context.config.publicUrl) {
        const challenge = `Bearer error="insufficient_scope", error_description="The credential does not have the required scope.", scope="${scope}", resource_metadata="${context.config.publicUrl}/.well-known/oauth-protected-resource/mcp"`;
        meta = { 'mcp/www_authenticate': [challenge] };
      }
      return errorResult(appError, meta);
    }
  }

  const projectId = z.string().min(1).max(80).describe('Stable project ID from freebuff_list_projects, for example "my-app".');
  const paginationFields = {
    limit: z.number().int().min(1).max(50).optional().describe('Maximum items to return. Defaults to 20; maximum 50.'),
    cursor: z.string().min(1).optional().describe('Opaque nextCursor value from the previous page. Omit it for the first page.'),
  };

  server.registerTool(
    'freebuff_get_connector_status',
    {
      title: 'Get Freebuff connector status and capabilities',
      description:
        'Use this first when you need to know what this connector can do, which scopes the current credential has, whether agent runs are available, or which workspaces and limits are configured. It never returns credentials or account secrets.',
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async () => safely('freebuff_get_connector_status', 'read', async () => buildConnectorStatus(context, principal)),
  );

  server.registerTool(
    'freebuff_list_projects',
    {
      title: 'List Freebuff projects',
      description:
        'Use this to discover local projects available to the connector. Returns project IDs, names, descriptions, workspaces, and archive state. Archived projects are hidden unless includeArchived is true.',
      inputSchema: z
        .object({
          includeArchived: z.boolean().optional().describe('Include archived projects. Defaults to false.'),
          workspace: z.string().min(1).max(80).optional().describe('Only return projects in this workspace ID.'),
          ...paginationFields,
        })
        .strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_list_projects', 'read', async () => {
        if (args.workspace && !context.config.workspaceRoots.some((root) => root.id === args.workspace)) {
          throw new AppError('NOT_FOUND', `Workspace not found: ${args.workspace}`, {
            hint: `Available workspaces: ${context.config.workspaceRoots.map((root) => root.id).join(', ') || 'none'}.`,
          });
        }
        const { items, total } = await context.projects.listProjects({
          includeArchived: args.includeArchived ?? false,
          ...(args.workspace ? { workspace: args.workspace } : {}),
          limit: args.limit ?? 20,
          ...(args.cursor ? { cursor: args.cursor } : {}),
        });
        const offset = decodeCursor(args.cursor);
        const limit = Math.min(args.limit ?? 20, 50);
        const slice = items.slice(offset, offset + limit);
        const nextOffset = offset + slice.length;
        const hasMore = nextOffset < items.length;
        return {
          projects: slice,
          page: {
            limit,
            returned: slice.length,
            total,
            hasMore,
            nextCursor: hasMore ? encodeCursor(nextOffset) : null,
          },
        };
      }),
  );

  server.registerTool(
    'freebuff_get_project',
    {
      title: 'Get Freebuff project details and Git status',
      description:
        'Use this to inspect one project: description, workspace, archive state, instruction file markers, Git branch, changed files, and last commit. Call freebuff_get_project_tree next to see files.',
      inputSchema: z.object({ projectId }).strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_get_project', 'read', async () => {
        const details = await context.projects.getProjectDetails(args.projectId);
        const resolved = await context.projects.resolve(args.projectId);
        const git = await getGitInfo(resolved.absolutePath, await context.files.getVisibilityFilter(resolved.absolutePath));
        return { project: details, git };
      }),
  );

  server.registerTool(
    'freebuff_get_project_tree',
    {
      title: 'List project files and folders',
      description:
        'Use this to browse a project directory tree. Paths are relative to the project root. Sensitive files, ignored folders, .freebuffignore paths, and symlinks are omitted. Results are paginated; use nextCursor for more.',
      inputSchema: z
        .object({
          projectId,
          path: z.string().max(500).optional().describe('Optional project-relative folder to list. Defaults to the project root.'),
          depth: z.number().int().min(1).max(5).optional().describe('How many folder levels to traverse. Defaults to 2; maximum 5.'),
          limit: z.number().int().min(1).max(500).optional().describe('Entries per page. Defaults to 200; maximum 500.'),
          cursor: z.string().min(1).optional().describe('Opaque nextCursor value from the previous page.'),
        })
        .strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_get_project_tree', 'read', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        return context.files.getTree(resolved, {
          ...(args.path !== undefined ? { path: args.path } : {}),
          depth: args.depth ?? 2,
          limit: args.limit ?? 200,
          ...(args.cursor ? { cursor: args.cursor } : {}),
        });
      }),
  );

  server.registerTool(
    'freebuff_read_file',
    {
      title: 'Read a text file from a project',
      description:
        'Use this to read a UTF-8 text file inside a project. Sensitive files (.env, private keys, credential stores) and .freebuffignore paths are blocked. Obvious secrets are redacted. Use startLine and lineCount for large files.',
      inputSchema: z
        .object({
          projectId,
          path: z.string().min(1).max(1000).describe('Project-relative file path, for example "src/index.ts".'),
          startLine: z.number().int().min(1).optional().describe('1-based first line to return. Defaults to 1.'),
          lineCount: z.number().int().min(1).max(2000).optional().describe('Number of lines to return. Defaults to 200. The server may cap this lower.'),
        })
        .strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_read_file', 'read', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        return context.files.readTextFile(resolved, args.path, {
          ...(args.startLine !== undefined ? { startLine: args.startLine } : {}),
          ...(args.lineCount !== undefined ? { lineCount: args.lineCount } : {}),
        });
      }),
  );

  server.registerTool(
    'freebuff_search_project',
    {
      title: 'Search text in a project',
      description:
        'Use this to find a literal text string in project files. Returns matching file paths, line numbers, and short redacted previews. Binary, oversized, sensitive, and .freebuffignore files are skipped. Results are paginated.',
      inputSchema: z
        .object({
          projectId,
          query: z.string().min(1).max(200).describe('Literal text to find. Matching is case-insensitive by default.'),
          path: z.string().max(500).optional().describe('Optional project-relative folder or file to limit the search.'),
          caseSensitive: z.boolean().optional().describe('Match letter case exactly. Defaults to false.'),
          limit: z.number().int().min(1).max(50).optional().describe('Matches per page. Defaults to 20; maximum 50.'),
          cursor: z.string().min(1).optional().describe('Opaque nextCursor value from the previous page.'),
        })
        .strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_search_project', 'read', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        return context.files.search(resolved, {
          query: args.query,
          ...(args.path !== undefined ? { path: args.path } : {}),
          caseSensitive: args.caseSensitive ?? false,
          limit: args.limit ?? 20,
          ...(args.cursor ? { cursor: args.cursor } : {}),
        });
      }),
  );

  server.registerTool(
    'freebuff_get_project_history',
    {
      title: 'Read project commit history',
      description:
        'Use this to read recent Git commits for a project: hash, date, author, and subject. Requires the project folder to be a Git repository with at least one commit. Results are paginated.',
      inputSchema: z
        .object({
          projectId,
          limit: z.number().int().min(1).max(50).optional().describe('Commits per page. Defaults to 10; maximum 50.'),
          cursor: z.string().min(1).optional().describe('Opaque nextCursor value from the previous page. Omit it for the first page.'),
        })
        .strict(),
      annotations: READ_ONLY,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_get_project_history', 'read', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        const limit = Math.min(args.limit ?? 10, 50);
        const offset = decodeCursor(args.cursor);
        const { items, hasMore } = await getGitHistory(resolved.absolutePath, limit, offset);
        const nextCursor = hasMore ? encodeCursor(offset + items.length) : null;
        return {
          projectId: args.projectId,
          commits: items,
          page: { limit, returned: items.length, hasMore, nextCursor },
        };
      }),
  );

  server.registerTool(
    'freebuff_create_project',
    {
      title: 'Create a local Freebuff project',
      description:
        'Use this when the user asks to create a new local project. Creates a new folder under a configured workspace root and optionally runs git init. It does not create a Freebuff Cloud project. After creation, use freebuff_start_agent_run to scaffold or build the project.',
      inputSchema: z
        .object({
          name: z.string().min(1).max(80).describe('Display name for the project, 1 to 80 characters.'),
          slug: z
            .string()
            .regex(/^[a-z0-9][a-z0-9-]{0,47}$/)
            .optional()
            .describe('Optional folder name using lowercase letters, digits, and hyphens. Defaults to a slug of the name.'),
          description: z.string().max(500).optional().describe('Short project description, up to 500 characters.'),
          workspace: z.string().min(1).max(80).optional().describe('Workspace root ID. Defaults to the first configured workspace.'),
          initializeGit: z.boolean().optional().describe('Run git init in the new folder. Defaults to true.'),
        })
        .strict(),
      annotations: ADDITIVE_WRITE,
      ...(metaFor('write') ? { _meta: metaFor('write')! } : {}),
    },
    async (args) =>
      safely('freebuff_create_project', 'write', async () => {
        const project = await context.projects.createProject({
          name: args.name,
          ...(args.slug !== undefined ? { slug: args.slug } : {}),
          ...(args.description !== undefined ? { description: args.description } : {}),
          ...(args.workspace !== undefined ? { workspace: args.workspace } : {}),
          ...(args.initializeGit !== undefined ? { initializeGit: args.initializeGit } : {}),
        });
        const resolved = await context.projects.resolve(project.projectId);
        return { project, git: await getGitInfo(resolved.absolutePath, await context.files.getVisibilityFilter(resolved.absolutePath)) };
      }),
  );

  server.registerTool(
    'freebuff_update_project',
    {
      title: 'Update project name or description',
      description:
        'Use this to rename a project in connector metadata or change its description. It does not move or rename the folder on disk. Provide name, description, or both.',
      inputSchema: z
        .object({
          projectId,
          name: z.string().min(1).max(80).optional().describe('New display name, 1 to 80 characters. The folder on disk does not change.'),
          description: z.string().max(500).optional().describe('New description, up to 500 characters. Send an empty string to clear it.'),
        })
        .strict()
        .refine((value) => value.name !== undefined || value.description !== undefined, {
          message: 'Provide a new name, a new description, or both.',
        }),
      annotations: UPDATE_WRITE,
      ...(metaFor('write') ? { _meta: metaFor('write')! } : {}),
    },
    async (args) =>
      safely('freebuff_update_project', 'write', async () => {
        const project = await context.projects.updateProject(args.projectId, {
          ...(args.name !== undefined ? { name: args.name } : {}),
          ...(args.description !== undefined ? { description: args.description } : {}),
        });
        return { project };
      }),
  );

  server.registerTool(
    'freebuff_request_confirmation',
    {
      title: 'Request a confirmation token for an archive action',
      description:
        'Use this before freebuff_archive_project. It returns a short-lived, single-use confirmation token bound to the current credential and the exact projectId and action. Ask the user to confirm before calling this tool, then pass the token unchanged to freebuff_archive_project.',
      inputSchema: z
        .object({
          tool: z.literal('freebuff_archive_project').describe('The destructive tool that the token will authorize.'),
          projectId,
          action: z.enum(['archive', 'restore']).describe('Archive hides the project from default lists; restore makes it active again.'),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        idempotentHint: false,
        openWorldHint: false,
      },
      ...(metaFor('write') ? { _meta: metaFor('write')! } : {}),
    },
    async (args) =>
      safely('freebuff_request_confirmation', 'write', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        const verb = args.action === 'archive' ? 'Archive' : 'Restore';
        const ticket = context.confirmations.request(
          principal,
          'freebuff_archive_project',
          { projectId: args.projectId, action: args.action },
          `${verb} project "${resolved.record.name}" (${args.projectId}).`,
        );
        return {
          ...ticket,
          nextStep: 'Ask the user to confirm, then call freebuff_archive_project with the same projectId and action plus this confirmationToken.',
        };
      }),
  );

  server.registerTool(
    'freebuff_archive_project',
    {
      title: 'Archive or restore a project',
      description:
        'Use this to archive or restore a local project in connector metadata. It does not delete files. You must first call freebuff_request_confirmation with the same projectId and action, and pass the returned token as confirmationToken.',
      inputSchema: z
        .object({
          projectId,
          action: z.enum(['archive', 'restore']).describe('Archive hides the project from default lists; restore makes it active again.'),
          confirmationToken: z.string().min(10).describe('Single-use token from freebuff_request_confirmation for this exact projectId and action.'),
        })
        .strict(),
      annotations: DESTRUCTIVE_WRITE,
      ...(metaFor('write') ? { _meta: metaFor('write')! } : {}),
    },
    async (args) =>
      safely('freebuff_archive_project', 'write', async () => {
        await context.projects.resolve(args.projectId);
        context.confirmations.consume(
          principal,
          'freebuff_archive_project',
          { projectId: args.projectId, action: args.action },
          args.confirmationToken,
        );
        const project = await context.projects.setArchived(args.projectId, args.action);
        return {
          project,
          note: args.action === 'archive' ? 'Project archived. Files are unchanged. Use action "restore" to make it active again.' : 'Project restored.',
        };
      }),
  );

  server.registerTool(
    'freebuff_start_agent_run',
    {
      title: 'Start a Freebuff agent run on a project',
      description:
        'Use this to ask the coding agent to inspect, edit, or build a local project. Starts an asynchronous operation and returns its operationId immediately. Poll freebuff_get_operation for the result and freebuff_get_operation_log for progress. The agent can edit files and run project commands. Archived projects cannot run.',
      inputSchema: z
        .object({
          projectId,
          prompt: z.string().min(1).max(20000).describe('Clear instructions for the agent, including the goal and any constraints.'),
          timeoutSeconds: z
            .number()
            .int()
            .min(30)
            .max(3600)
            .optional()
            .describe('Time limit in seconds. Defaults to the server setting, usually 600. Maximum is the server limit.'),
          maxSteps: z.number().int().min(1).max(100).optional().describe('Maximum agent steps. Defaults to the server setting, usually 30.'),
        })
        .strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: true,
      },
      ...(metaFor('run') ? { _meta: metaFor('run')! } : {}),
    },
    async (args) =>
      safely('freebuff_start_agent_run', 'run', async () => {
        const resolved = await context.projects.resolve(args.projectId);
        if (resolved.record.archivedAt) {
          throw new AppError('PROJECT_ARCHIVED', `Project "${resolved.record.name}" is archived.`, {
            hint: 'Restore it first with freebuff_request_confirmation and freebuff_archive_project (action "restore").',
          });
        }
        const operation = await context.operations.startRun({
          projectId: args.projectId,
          cwd: resolved.absolutePath,
          prompt: args.prompt,
          ...(args.timeoutSeconds !== undefined ? { timeoutSeconds: args.timeoutSeconds } : {}),
          ...(args.maxSteps !== undefined ? { maxSteps: args.maxSteps } : {}),
        });
        return {
          operation,
          nextStep: `Poll freebuff_get_operation with operationId "${operation.operationId}" until status is not "running".`,
        };
      }),
  );

  server.registerTool(
    'freebuff_get_operation',
    {
      title: 'Get agent operation status and result',
      description:
        'Use this to check an agent operation started by freebuff_start_agent_run. Returns status, timestamps, redacted final text or error, and counts. Status is one of running, succeeded, failed, cancelled, or timed_out.',
      inputSchema: z.object({ operationId: z.string().min(1).max(80).describe('The operationId returned by freebuff_start_agent_run.') }).strict(),
      annotations: READ_REMOTE,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_get_operation', 'read', async () => {
        const operation = await context.operations.getOperation(args.operationId);
        if (operation.status === 'running') {
          return { operation, nextStep: 'The run is still active. Wait a few seconds and call freebuff_get_operation again.' };
        }
        return { operation };
      }),
  );

  server.registerTool(
    'freebuff_get_operation_log',
    {
      title: 'Read an agent operation log',
      description:
        'Use this to inspect progress made by an agent run: status changes, text updates, subagent starts, and tool call summaries. Full tool inputs and model reasoning are not recorded. Entries are redacted and paginated.',
      inputSchema: z
        .object({
          operationId: z.string().min(1).max(80).describe('The operationId returned by freebuff_start_agent_run.'),
          limit: z.number().int().min(1).max(100).optional().describe('Log entries per page. Defaults to 50; maximum 100.'),
          cursor: z.string().min(1).optional().describe('Opaque nextCursor value from the previous page.'),
        })
        .strict(),
      annotations: READ_REMOTE,
      ...(metaFor('read') ? { _meta: metaFor('read')! } : {}),
    },
    async (args) =>
      safely('freebuff_get_operation_log', 'read', async () =>
        context.operations.getLog(args.operationId, {
          limit: args.limit ?? 50,
          ...(args.cursor ? { cursor: args.cursor } : {}),
        }),
      ),
  );

  server.registerTool(
    'freebuff_cancel_operation',
    {
      title: 'Cancel a running agent operation',
      description:
        'Use this to stop a running agent operation. Cancellation is asynchronous; poll freebuff_get_operation until status is cancelled. The project may contain partial edits, so inspect Git status afterwards.',
      inputSchema: z.object({ operationId: z.string().min(1).max(80).describe('The running operationId to cancel.') }).strict(),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: true,
        openWorldHint: false,
      },
      ...(metaFor('run') ? { _meta: metaFor('run')! } : {}),
    },
    async (args) =>
      safely('freebuff_cancel_operation', 'run', async () => {
        const operation = await context.operations.cancelOperation(args.operationId);
        return {
          operation,
          nextStep: 'Cancellation is asynchronous. Poll freebuff_get_operation until status is "cancelled".',
        };
      }),
  );

  registerConnectorResources(server, context, principal);

  return server;
}
