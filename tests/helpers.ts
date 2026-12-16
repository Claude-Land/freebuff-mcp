import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { localStdioPrincipal, type Principal } from '../src/auth/principal.js';
import { loadConfig, type Config } from '../src/config.js';
import { createContext, type AppContext } from '../src/context.js';
import type { AgentBackend, AgentRunRequest, AgentRunResult } from '../src/core/agent/backend.js';
import { silentLogger } from '../src/logger.js';
import { createMcpServer } from '../src/mcp/server.js';
import type { Scope } from '../src/scopes.js';

const execFileAsync = promisify(execFile);

export interface TempEnv {
  dir: string;
  workspaceDir: string;
  stateDir: string;
  cleanup(): Promise<void>;
}

export async function makeTempEnv(prefix = 'fbmcp-test-'): Promise<TempEnv> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  const workspaceDir = path.join(dir, 'workspace');
  const stateDir = path.join(dir, 'state');
  await fs.mkdir(workspaceDir, { recursive: true });
  await fs.mkdir(stateDir, { recursive: true });
  return {
    dir,
    workspaceDir,
    stateDir,
    cleanup: async () => {
      await fs.rm(dir, { recursive: true, force: true });
    },
  };
}

export function baseEnv(temp: TempEnv, extra: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    FREEBUFF_WORKSPACE_ROOTS: JSON.stringify([temp.workspaceDir]),
    FREEBUFF_STATE_DIR: temp.stateDir,
    FREEBUFF_MCP_LOG_LEVEL: 'error',
  };
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) env[key] = value;
  }
  return env;
}

export async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        server.close();
        reject(new Error('No port assigned.'));
        return;
      }
      const port = address.port;
      server.close((error) => {
        if (error) reject(error);
        else resolve(port);
      });
    });
  });
}

export class FakeAgentBackend implements AgentBackend {
  readonly name = 'fake-agent';
  readonly requests: AgentRunRequest[] = [];

  constructor(
    private readonly handler: (request: AgentRunRequest) => Promise<AgentRunResult>,
    private readonly configured = true,
  ) {}

  isConfigured(): boolean {
    return this.configured;
  }

  async run(request: AgentRunRequest): Promise<AgentRunResult> {
    this.requests.push(request);
    return this.handler(request);
  }
}

export function successBackend(options: { text?: string; events?: boolean; delayMs?: number } = {}): FakeAgentBackend {
  return new FakeAgentBackend(async (request) => {
    if (options.events !== false) {
      await request.onEvent({ type: 'tool_call', toolName: 'read_files', toolCallId: 'call-1', text: 'Read files: README.md, src/index.ts' });
      await request.onEvent({ type: 'tool_result', toolName: 'read_files', toolCallId: 'call-1', text: 'Completed read_files' });
    }
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
    await request.onEvent({ type: 'text', text: options.text ?? 'Agent completed the task.' });
    await request.onEvent({ type: 'finish', text: 'Agent finished (reported cost: 3)' });
    return { ok: true, text: options.text ?? 'Agent completed the task.', outputType: 'lastMessage', totalCost: 3 };
  });
}

export function slowBackend(): FakeAgentBackend {
  return new FakeAgentBackend(async (request) => {
    await request.onEvent({ type: 'text', text: 'Working slowly...' });
    await request.onEvent({ type: 'tool_call', toolName: 'run_terminal_command', toolCallId: 'call-slow', text: 'Run command: npm test -- --watch=false' });
    return new Promise<AgentRunResult>((resolve) => {
      if (request.signal.aborted) {
        resolve({ ok: false, code: 'OPERATION_CANCELLED', message: 'cancelled' });
        return;
      }
      const timer = setTimeout(() => {
        resolve({ ok: true, text: 'Slow task finished.', outputType: 'lastMessage' });
      }, 10_000);
      timer.unref?.();
      request.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve({ ok: false, code: 'OPERATION_CANCELLED', message: 'cancelled' });
        },
        { once: true },
      );
    });
  });
}

export interface Harness {
  temp: TempEnv;
  config: Config;
  context: AppContext;
  principal: Principal;
  cleanup(): Promise<void>;
}

export async function makeHarness(
  options: {
    env?: Record<string, string | undefined>;
    scopes?: Scope[];
    backend?: AgentBackend;
    temp?: TempEnv;
  } = {},
): Promise<Harness> {
  const temp = options.temp ?? (await makeTempEnv());
  const env = baseEnv(temp, options.env ?? {});
  const config = loadConfig(env);
  const backend = options.backend ?? successBackend();
  const context = await createContext(config, { backend, logger: silentLogger });
  const principal = localStdioPrincipal(options.scopes ?? ['read', 'write', 'run']);
  return {
    temp,
    config,
    context,
    principal,
    cleanup: async () => {
      await context.operations.shutdown();
      if (!options.temp) await temp.cleanup();
    },
  };
}

export interface InMemoryClient {
  client: Client;
  server: ReturnType<typeof createMcpServer>;
  close(): Promise<void>;
}

export async function connectInMemory(context: AppContext, principal: Principal): Promise<InMemoryClient> {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(context, principal);
  const client = new Client({ name: 'freebuff-mcp-test-client', version: '1.0.0' });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    server,
    close: async () => {
      await client.close().catch(() => undefined);
      await server.close().catch(() => undefined);
    },
  };
}

export interface ToolCallResult {
  raw: Record<string, any>;
  payload: Record<string, any>;
  isError: boolean;
}

export async function callTool(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolCallResult> {
  const raw = (await client.callTool({ name, arguments: args })) as Record<string, any>;
  let payload: Record<string, any> = (raw.structuredContent as Record<string, any> | undefined) ?? {};
  if (!raw.structuredContent) {
    const textPart = Array.isArray(raw.content) ? raw.content.find((part: any) => part.type === 'text') : undefined;
    if (textPart && typeof textPart.text === 'string') {
      try {
        payload = JSON.parse(textPart.text) as Record<string, any>;
      } catch {
        payload = { text: textPart.text };
      }
    }
  }
  return { raw, payload, isError: raw.isError === true };
}

export async function waitForTerminal(client: Client, operationId: string, timeoutMs = 5000): Promise<Record<string, any>> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const { payload } = await callTool(client, 'freebuff_get_operation', { operationId });
    const operation = payload.data?.operation;
    if (operation && operation.status !== 'running') return operation;
    if (Date.now() > deadline) throw new Error(`Operation ${operationId} did not finish in ${timeoutMs}ms.`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export async function runGit(cwd: string, args: string[]): Promise<string> {
  const result = await execFileAsync('git', args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Test Author',
      GIT_AUTHOR_EMAIL: 'test@example.com',
      GIT_COMMITTER_NAME: 'Test Author',
      GIT_COMMITTER_EMAIL: 'test@example.com',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_TERMINAL_PROMPT: '0',
      LC_ALL: 'C',
    },
  });
  return String(result.stdout);
}

export const ALL_TOOL_NAMES = [
  'freebuff_get_connector_status',
  'freebuff_list_projects',
  'freebuff_get_project',
  'freebuff_get_project_tree',
  'freebuff_read_file',
  'freebuff_search_project',
  'freebuff_get_project_history',
  'freebuff_create_project',
  'freebuff_update_project',
  'freebuff_request_confirmation',
  'freebuff_archive_project',
  'freebuff_start_agent_run',
  'freebuff_get_operation',
  'freebuff_get_operation_log',
  'freebuff_cancel_operation',
];
