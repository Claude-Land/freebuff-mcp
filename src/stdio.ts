import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { AppContext } from './context.js';
import { localStdioPrincipal } from './auth/principal.js';
import { createMcpServer } from './mcp/server.js';
import { formatScopeList } from './scopes.js';

export async function runStdioServer(context: AppContext): Promise<void> {
  const principal = localStdioPrincipal(context.config.stdioScopes);
  const server = createMcpServer(context, principal);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  context.logger.info('stdio_server_started', {
    subject: principal.subject,
    scopes: formatScopeList(principal.scopes),
    workspaces: context.config.workspaceRoots.length,
    agentConfigured: context.backend.isConfigured(),
  });

  await new Promise<void>((resolve) => {
    let stopping = false;
    const stop = async (reason: string): Promise<void> => {
      if (stopping) return;
      stopping = true;
      context.logger.info('shutdown', { reason });
      process.stdin.off('end', onStdinEnd);
      process.stdin.off('close', onStdinEnd);
      process.off('SIGINT', onSigInt);
      process.off('SIGTERM', onSigTerm);
      try {
        await context.operations.shutdown();
        await server.close();
      } catch (error) {
        context.logger.warn('shutdown_error', { message: error instanceof Error ? error.message : String(error) });
      }
      resolve();
    };
    const onStdinEnd = (): void => {
      void stop('stdin_closed');
    };
    const onSigInt = (): void => {
      void stop('SIGINT');
    };
    const onSigTerm = (): void => {
      void stop('SIGTERM');
    };
    process.stdin.once('end', onStdinEnd);
    process.stdin.once('close', onStdinEnd);
    process.once('SIGINT', onSigInt);
    process.once('SIGTERM', onSigTerm);
  });
}
