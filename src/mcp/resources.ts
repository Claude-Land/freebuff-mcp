import { ResourceTemplate, type McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ErrorCode, McpError } from '@modelcontextprotocol/sdk/types.js';
import type { Principal } from '../auth/principal.js';
import type { AppContext } from '../context.js';
import { getGitInfo } from '../core/git.js';
import { buildConnectorStatus } from '../core/status.js';
import { AppError } from '../errors.js';
import { requireScope } from '../scopes.js';

function asResourceError(error: unknown): McpError {
  if (error instanceof AppError) {
    return new McpError(ErrorCode.InvalidRequest, `${error.code}: ${error.message}`, error.hint ? { hint: error.hint } : undefined);
  }
  return new McpError(ErrorCode.InternalError, 'Resource could not be read.');
}

function variableValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value.join('/');
  return value ?? '';
}

export function registerConnectorResources(server: McpServer, context: AppContext, principal: Principal): void {
  server.registerResource(
    'connector-status',
    'freebuff://connector/status',
    {
      title: 'Freebuff connector status',
      description: 'Capabilities, scopes, workspaces, and limits for this connector. Contains no secrets.',
      mimeType: 'application/json',
    },
    async (uri) => {
      try {
        requireScope(principal.scopes, 'read');
        return {
          contents: [
            {
              uri: uri.toString(),
              mimeType: 'application/json',
              text: JSON.stringify(buildConnectorStatus(context, principal), null, 2),
            },
          ],
        };
      } catch (error) {
        throw asResourceError(error);
      }
    },
  );

  const projectTemplate = new ResourceTemplate('freebuff://projects/{projectId}', {
    list: async () => {
      try {
        requireScope(principal.scopes, 'read');
        const { items } = await context.projects.listProjects({ includeArchived: true, limit: 500 });
        return {
          resources: items.map((project) => ({
            uri: `freebuff://projects/${encodeURIComponent(project.projectId)}`,
            name: project.name,
            description: project.description || `Local project ${project.projectId}`,
            mimeType: 'application/json',
          })),
        };
      } catch {
        return { resources: [] };
      }
    },
  });

  server.registerResource(
    'freebuff-project',
    projectTemplate,
    {
      title: 'Freebuff project details',
      description: 'Project metadata and Git status as JSON.',
      mimeType: 'application/json',
    },
    async (uri, variables) => {
      try {
        requireScope(principal.scopes, 'read');
        const projectId = variableValue(variables.projectId as string | string[] | undefined);
        const project = await context.projects.getProjectDetails(projectId);
        const resolved = await context.projects.resolve(projectId);
        const git = await getGitInfo(resolved.absolutePath, await context.files.getVisibilityFilter(resolved.absolutePath));
        return {
          contents: [
            {
              uri: uri.toString(),
              mimeType: 'application/json',
              text: JSON.stringify({ project, git }, null, 2),
            },
          ],
        };
      } catch (error) {
        throw asResourceError(error);
      }
    },
  );

  const fileTemplate = new ResourceTemplate('freebuff://projects/{projectId}/files/{+path}', {
    list: undefined,
  });

  server.registerResource(
    'freebuff-project-file',
    fileTemplate,
    {
      title: 'Freebuff project file',
      description: 'A redacted UTF-8 text file from a project. Sensitive files and .freebuffignore paths are blocked.',
      mimeType: 'text/plain',
    },
    async (uri, variables) => {
      try {
        requireScope(principal.scopes, 'read');
        const projectId = variableValue(variables.projectId as string | string[] | undefined);
        const relativePath = variableValue(variables.path as string | string[] | undefined);
        const resolved = await context.projects.resolve(projectId);
        const file = await context.files.readTextFile(resolved, relativePath, {
          lineCount: context.config.limits.maxReadLines,
        });
        return {
          contents: [
            {
              uri: uri.toString(),
              mimeType: 'text/plain',
              text: file.content + (file.truncated ? '\n[TRUNCATED: call freebuff_read_file with startLine for more]' : ''),
            },
          ],
        };
      } catch (error) {
        throw asResourceError(error);
      }
    },
  );
}
