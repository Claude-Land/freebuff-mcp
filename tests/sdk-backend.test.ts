import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { CodebuffAgentBackend } from '../src/core/agent/sdk-backend.js';
import type { AgentLogEvent, AgentRunRequest } from '../src/core/agent/backend.js';
import { silentLogger } from '../src/logger.js';
import { baseEnv, makeTempEnv, type TempEnv } from './helpers.js';

interface RecordedCall {
  options: Record<string, any>;
  runArgs: Record<string, any>;
}

function mockSdk(events: Array<Record<string, any>>, output: Record<string, any>, calls: RecordedCall[]): { CodebuffClient: new (options: Record<string, any>) => { run(args: Record<string, any>): Promise<{ output: Record<string, any> }> } } {
  return {
    CodebuffClient: class {
      private readonly options: Record<string, any>;
      constructor(options: Record<string, any>) {
        this.options = options;
      }
      async run(runArgs: Record<string, any>): Promise<{ output: Record<string, any> }> {
        calls.push({ options: this.options, runArgs });
        for (const event of events) await this.options.handleEvent(event);
        return { output };
      }
    },
  };
}

function makeRequest(cwd: string, events: AgentLogEvent[] = []): AgentRunRequest {
  const controller = new AbortController();
  return {
    operationId: 'op_test',
    projectId: 'demo',
    cwd,
    prompt: 'Add tests to the project.',
    maxSteps: 12,
    timeoutMs: 60_000,
    signal: controller.signal,
    onEvent: (event) => {
      events.push(event);
    },
  };
}

describe('official agent SDK backend wrapper', () => {
  const temps: TempEnv[] = [];
  afterEach(async () => {
    for (const temp of temps.splice(0)) await temp.cleanup();
  });

  async function setup(apiKey: string | undefined = `cb_test_${'x'.repeat(24)}`) {
    const temp = await makeTempEnv('fbmcp-sdk-');
    temps.push(temp);
    const env = baseEnv(temp, apiKey ? { CODEBUFF_API_KEY: apiKey } : {});
    const config = loadConfig(env);
    const projectDir = temp.workspaceDir;
    return { config, projectDir };
  }

  it('maps SDK events, passes the documented options, and extracts the final response', async () => {
    const { config, projectDir } = await setup();
    const calls: RecordedCall[] = [];
    const sdk = mockSdk(
      [
        { type: 'start', messageHistoryLength: 0 },
        { type: 'tool_call', toolCallId: 't1', toolName: 'read_files', input: { filePaths: ['src/a.ts', 'src/b.ts'] } },
        { type: 'tool_result', toolCallId: 't1', toolName: 'read_files', output: [] },
        { type: 'text', text: 'I will add the tests now.' },
        { type: 'subagent_start', agentId: 'a1', agentType: 'file-picker', displayName: 'File Picker', onlyChild: true },
        { type: 'subagent_finish', agentId: 'a1', agentType: 'file-picker', displayName: 'File Picker', onlyChild: true },
        { type: 'reasoning_delta', text: 'internal reasoning should not be forwarded', ancestorRunIds: [], runId: 'r1' },
        { type: 'finish', totalCost: 4 },
      ],
      { type: 'lastMessage', value: [{ role: 'assistant', content: [{ type: 'text', text: 'Final response from the SDK.' }] }] },
      calls,
    );
    const backend = new CodebuffAgentBackend({
      config,
      logger: silentLogger,
      sdkLoader: async () => sdk as unknown as Awaited<ReturnType<typeof importSdk>>,
    });
    const events: AgentLogEvent[] = [];
    const result = await backend.run(makeRequest(projectDir, events));

    expect(backend.name).toBe('@codebuff/sdk');
    expect(backend.isConfigured()).toBe(true);
    expect(result).toEqual({ ok: true, text: 'Final response from the SDK.', outputType: 'lastMessage', totalCost: 4 });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.options).toMatchObject({
      apiKey: `cb_test_${'x'.repeat(24)}`,
      cwd: projectDir,
      maxAgentSteps: 12,
    });
    expect(calls[0]!.runArgs).toMatchObject({ agent: 'base', prompt: 'Add tests to the project.', maxAgentSteps: 12 });
    expect(calls[0]!.runArgs.signal).toBeDefined();
    expect(events).toEqual([
      { type: 'tool_call', toolName: 'read_files', toolCallId: 't1', text: 'Read files: src/a.ts, src/b.ts' },
      { type: 'tool_result', toolName: 'read_files', toolCallId: 't1', text: 'Completed read_files' },
      { type: 'text', text: 'I will add the tests now.' },
      { type: 'subagent_start', text: 'Started helper File Picker' },
      { type: 'subagent_finish', text: 'Finished helper File Picker' },
      { type: 'finish', text: 'Agent finished (reported cost: 4)' },
    ]);
  });

  it('falls back to streamed text when the SDK output has no text parts', async () => {
    const { config, projectDir } = await setup();
    const sdk = mockSdk([{ type: 'text', text: 'Streamed answer.' }], { type: 'allMessages', value: [] }, []);
    const backend = new CodebuffAgentBackend({ config, logger: silentLogger, sdkLoader: async () => sdk as any });
    const result = await backend.run(makeRequest(projectDir));
    expect(result).toMatchObject({ ok: true, text: 'Streamed answer.', outputType: 'allMessages' });
  });

  it('maps SDK error output to a redacted failure with an API-key hint for auth errors', async () => {
    const { config, projectDir } = await setup();
    const sdk = mockSdk([], { type: 'error', message: 'Payment required for key sk-abcdefghijklmnopqrstuvwxyz', statusCode: 402 }, []);
    const backend = new CodebuffAgentBackend({ config, logger: silentLogger, sdkLoader: async () => sdk as any });
    const result = await backend.run(makeRequest(projectDir));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe('AGENT_RUN_FAILED');
      expect(result.message).not.toContain('sk-abcdefghijklmnopqrstuvwxyz');
      expect(result.message).toContain('[REDACTED]');
      expect(result.hint).toContain('CODEBUFF_API_KEY');
    }
  });

  it('reports cancellation and thrown errors safely', async () => {
    const { config, projectDir } = await setup();
    const abortedRequest = makeRequest(projectDir);
    const abortController = new AbortController();
    abortController.abort();
    const cancelledSdk = {
      CodebuffClient: class {
        async run(): Promise<never> {
          const error = new Error('aborted');
          error.name = 'AbortError';
          throw error;
        }
      },
    };
    const cancelledBackend = new CodebuffAgentBackend({ config, logger: silentLogger, sdkLoader: async () => cancelledSdk as any });
    const cancelled = await cancelledBackend.run({ ...abortedRequest, signal: abortController.signal });
    expect(cancelled).toMatchObject({ ok: false, code: 'OPERATION_CANCELLED' });

    const throwingSdk = {
      CodebuffClient: class {
        async run(): Promise<never> {
          throw new Error('network down for sk-abcdefghijklmnopqrstuvwxyz');
        }
      },
    };
    const throwingBackend = new CodebuffAgentBackend({ config, logger: silentLogger, sdkLoader: async () => throwingSdk as any });
    const failed = await throwingBackend.run(abortedRequest);
    expect(failed.ok).toBe(false);
    if (!failed.ok) {
      expect(failed.code).toBe('AGENT_RUN_FAILED');
      expect(failed.message).not.toContain('sk-abcdefghijklmnopqrstuvwxyz');
      expect(failed.message).toContain('network down');
    }
  });

  it('reports missing or unloadable SDK configuration clearly', async () => {
    const { config: noKeyConfig, projectDir } = await setup('');
    let loaderCalled = false;
    const unconfigured = new CodebuffAgentBackend({
      config: noKeyConfig,
      logger: silentLogger,
      sdkLoader: async () => {
        loaderCalled = true;
        return {} as any;
      },
    });
    expect(unconfigured.isConfigured()).toBe(false);
    const noKey = await unconfigured.run(makeRequest(projectDir));
    expect(noKey).toMatchObject({ ok: false, code: 'AGENT_BACKEND_NOT_CONFIGURED' });
    expect(loaderCalled).toBe(false);

    const { config: withKeyConfig } = await setup();
    const broken = new CodebuffAgentBackend({
      config: withKeyConfig,
      logger: silentLogger,
      sdkLoader: async () => {
        throw new Error('Cannot find package @codebuff/sdk');
      },
    });
    const result = await broken.run(makeRequest(projectDir));
    expect(result).toMatchObject({ ok: false, code: 'AGENT_BACKEND_NOT_CONFIGURED' });
    if (!result.ok) expect(result.hint).toContain('npm install');
  });

  it('loads the installed official @codebuff/sdk package in this Node runtime', async () => {
    const sdk = await import('@codebuff/sdk');
    expect(typeof sdk.CodebuffClient).toBe('function');
    expect(typeof sdk.run).toBe('function');
  });
});

async function importSdk(): Promise<typeof import('@codebuff/sdk')> {
  return import('@codebuff/sdk');
}
