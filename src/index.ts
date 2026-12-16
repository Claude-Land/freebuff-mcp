#!/usr/bin/env node
import { loadConfig, scrubConnectorSecretEnv } from './config.js';
import { createContext } from './context.js';
import { ConfigError } from './errors.js';
import { startHttpServer } from './http/server.js';
import { createLogger } from './logger.js';
import { runStdioServer } from './stdio.js';
import { SERVER_NAME, SERVER_VERSION } from './version.js';

const USAGE = `${SERVER_NAME} ${SERVER_VERSION}

Usage:
  freebuff-mcp [stdio|http]

Environment:
  See .env.example and docs/DEPLOYMENT.md for all variables.
  Minimal stdio setup: FREEBUFF_WORKSPACE_ROOTS=["/absolute/path/to/projects"]
  HTTP needs bearer tokens or OAuth; see docs/AUTHENTICATION.md.
`;

function redirectConsoleToStderr(): void {
  const toStderr = (...args: unknown[]): void => {
    process.stderr.write(`${args.map((value) => (typeof value === 'string' ? value : JSON.stringify(value))).join(' ')}\n`);
  };
  console.log = toStderr;
  console.info = toStderr;
  console.debug = toStderr;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes('--help') || args.includes('-h')) {
    process.stdout.write(USAGE);
    return;
  }
  if (args.includes('--version') || args.includes('-v')) {
    process.stdout.write(`${SERVER_VERSION}\n`);
    return;
  }
  if (args.length > 1) {
    throw new ConfigError(`Too many arguments. Usage: ${SERVER_NAME} [stdio|http]`);
  }
  const transportArg = args[0];
  if (transportArg !== undefined && transportArg !== 'stdio' && transportArg !== 'http') {
    throw new ConfigError(`Unknown command "${transportArg}". Usage: ${SERVER_NAME} [stdio|http]`);
  }

  const config = loadConfig(process.env, {
    ...(transportArg ? { transportOverride: transportArg } : {}),
  });
  // Secrets stay in config memory only; agent terminal commands inherit process.env.
  scrubConnectorSecretEnv();

  if (config.transport === 'stdio') {
    // Stdout is reserved for MCP JSON-RPC frames. Keep stray library logs off it.
    redirectConsoleToStderr();
  } else {
    // HTTP mode uses the same logger, which writes to stderr. Route stdout too for consistency.
    redirectConsoleToStderr();
  }

  const logger = createLogger(config.logLevel);
  const context = await createContext(config, { logger });

  if (config.transport === 'stdio') {
    await runStdioServer(context);
    process.exit(0);
  }

  const handle = await startHttpServer(context);
  logger.info('server_ready', { transport: 'http', url: handle.url });
  await new Promise<void>((resolve) => {
    let stopping = false;
    const stop = async (reason: string): Promise<void> => {
      if (stopping) return;
      stopping = true;
      logger.info('shutdown', { reason });
      await handle.close();
      resolve();
    };
    process.once('SIGINT', () => void stop('SIGINT'));
    process.once('SIGTERM', () => void stop('SIGTERM'));
  });
  process.exit(0);
}

main().catch((error: unknown) => {
  if (error instanceof ConfigError) {
    process.stderr.write(`Configuration error: ${error.message}\n`);
  } else {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Fatal error: ${message}\n`);
  }
  process.exitCode = 1;
  process.exit(1);
});
