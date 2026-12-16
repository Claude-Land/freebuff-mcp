import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  FakeAgentBackend,
  baseEnv,
  callTool,
  connectInMemory,
  makeHarness,
  makeTempEnv,
  slowBackend,
  successBackend,
  waitForTerminal,
  type Harness,
  type InMemoryClient,
} from './helpers.js';
import { createContext } from '../src/context.js';
import { loadConfig } from '../src/config.js';
import { silentLogger } from '../src/logger.js';

const SECRET = 'sk-abcdefghijklmnopqrstuvwxyz123456';

describe('agent operations', () => {
  let harness: Harness | undefined;
  let mem: InMemoryClient | undefined;

  afterEach(async () => {
    await mem?.close();
    mem = undefined;
    await harness?.cleanup();
    harness = undefined;
  });

  async function createDemoProject(): Promise<string> {
    const result = await callTool(mem!.client, 'freebuff_create_project', { name: 'Demo', initializeGit: false });
    expect(result.isError).toBe(false);
    return (await harness!.context.projects.resolve('demo')).absolutePath;
  }

  it('runs an agent to success, redacts secrets, and records a structured log', async () => {
    const backend = new FakeAgentBackend(async (request) => {
      await request.onEvent({ type: 'tool_call', toolName: 'run_terminal_command', toolCallId: 'tc1', text: `Run command: curl -H "Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456" https://example.test` });
      await request.onEvent({ type: 'tool_result', toolName: 'run_terminal_command', toolCallId: 'tc1', text: 'Completed run_terminal_command' });
      await request.onEvent({ type: 'text', text: `Found key ${SECRET}.` });
      await request.onEvent({ type: 'subagent_start', text: 'Started helper File Picker' });
      await request.onEvent({ type: 'finish', text: 'Agent finished (reported cost: 2)' });
      return { ok: true, text: `Done. The token is ${SECRET} and it is safe.`, outputType: 'lastMessage', totalCost: 2 };
    });
    harness = await makeHarness({ backend });
    mem = await connectInMemory(harness.context, harness.principal);
    const projectDir = await createDemoProject();

    const prompt = `Inspect the project. Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456`;
    const started = await callTool(mem.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt, maxSteps: 7, timeoutSeconds: 120 });
    expect(started.isError).toBe(false);
    const operation = started.payload.data.operation;
    expect(operation).toMatchObject({ projectId: 'demo', status: 'running', maxSteps: 7, timeoutMs: 120_000, cancelRequested: false });
    expect(operation.promptPreview).toContain('[REDACTED]');
    expect(operation.promptPreview).not.toContain('abcdefghijklmnopqrstuvwxyz123456');
    expect(started.payload.data.nextStep).toContain(operation.operationId);

    const final = await waitForTerminal(mem.client, operation.operationId);
    expect(final.status).toBe('succeeded');
    expect(final.error).toBeNull();
    expect(final.result.text).toContain('[REDACTED]');
    expect(final.result.text).not.toContain(SECRET);
    expect(final.result).toMatchObject({ outputType: 'lastMessage', totalCost: 2, truncated: false });
    expect(final.finishedAt).toBeTypeOf('string');
    expect(final.stats.events).toBeGreaterThanOrEqual(5);
    expect(final.stats.logEntries).toBeGreaterThanOrEqual(6);

    const request = backend.requests[0]!;
    expect(request.cwd).toBe(projectDir);
    expect(request.prompt).toBe(prompt);
    expect(request.maxSteps).toBe(7);
    expect(request.timeoutMs).toBe(120_000);

    const log = await callTool(mem.client, 'freebuff_get_operation_log', { operationId: operation.operationId, limit: 100 });
    expect(log.isError).toBe(false);
    const entries = log.payload.data.entries;
    expect(entries[0]).toMatchObject({ type: 'status', text: 'Agent run started.' });
    expect(entries[entries.length - 1]).toMatchObject({ type: 'status', text: 'Agent run completed.' });
    const types = entries.map((entry: any) => entry.type);
    expect(types).toContain('tool_call');
    expect(types).toContain('tool_result');
    expect(types).toContain('text');
    expect(types).toContain('finish');
    const serializedLog = JSON.stringify(entries);
    expect(serializedLog).toContain('[REDACTED]');
    expect(serializedLog).not.toContain(SECRET);
    expect(serializedLog).not.toContain('abcdefghijklmnopqrstuvwxyz123456');
    const toolCall = entries.find((entry: any) => entry.type === 'tool_call');
    expect(toolCall).toMatchObject({ toolName: 'run_terminal_command', toolCallId: 'tc1' });
  });

  it('paginates operation log entries', async () => {
    const backend = new FakeAgentBackend(async (request) => {
      for (let index = 1; index <= 5; index += 1) {
        await request.onEvent({ type: 'text', text: `progress ${index}` });
      }
      return { ok: true, text: 'finished', outputType: 'lastMessage' };
    });
    harness = await makeHarness({ backend });
    mem = await connectInMemory(harness.context, harness.principal);
    await createDemoProject();

    const started = await callTool(mem.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'Work' });
    const operationId = started.payload.data.operation.operationId;
    await waitForTerminal(mem.client, operationId);

    const first = await callTool(mem.client, 'freebuff_get_operation_log', { operationId, limit: 3 });
    expect(first.payload.data.entries).toHaveLength(3);
    expect(first.payload.data.page.hasMore).toBe(true);
    const second = await callTool(mem.client, 'freebuff_get_operation_log', {
      operationId,
      limit: 3,
      cursor: first.payload.data.page.nextCursor,
    });
    expect(second.payload.data.entries).toHaveLength(3);
    expect(second.payload.data.page.hasMore).toBe(true);
    const third = await callTool(mem.client, 'freebuff_get_operation_log', {
      operationId,
      limit: 50,
      cursor: second.payload.data.page.nextCursor,
    });
    expect(third.payload.data.page.hasMore).toBe(false);
    const texts = [...first.payload.data.entries, ...second.payload.data.entries, ...third.payload.data.entries].map((entry: any) => entry.text);
    for (let index = 1; index <= 5; index += 1) {
      expect(texts.some((text) => text.includes(`progress ${index}`))).toBe(true);
    }
  });

  it('records backend failures with a useful code and hint', async () => {
    const backend = new FakeAgentBackend(async () => ({
      ok: false,
      code: 'AGENT_RUN_FAILED',
      message: `Request failed with key ${SECRET}`,
      hint: 'Check CODEBUFF_API_KEY and its credits.',
    }));
    harness = await makeHarness({ backend });
    mem = await connectInMemory(harness.context, harness.principal);
    await createDemoProject();

    const started = await callTool(mem.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'Work' });
    const final = await waitForTerminal(mem.client, started.payload.data.operation.operationId);
    expect(final.status).toBe('failed');
    expect(final.result).toBeNull();
    expect(final.error).toMatchObject({ code: 'AGENT_RUN_FAILED', hint: 'Check CODEBUFF_API_KEY and its credits.' });
    expect(final.error.message).toContain('[REDACTED]');
    expect(final.error.message).not.toContain(SECRET);
  });

  it('cancels a running operation and rejects a second cancel', async () => {
    harness = await makeHarness({ backend: slowBackend() });
    mem = await connectInMemory(harness.context, harness.principal);
    await createDemoProject();

    const started = await callTool(mem.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'Slow work' });
    const operationId = started.payload.data.operation.operationId;
    const cancelled = await callTool(mem.client, 'freebuff_cancel_operation', { operationId });
    expect(cancelled.isError).toBe(false);
    expect(['running', 'cancelled']).toContain(cancelled.payload.data.operation.status);
    expect(cancelled.payload.data.operation.cancelRequested).toBe(true);
    expect(cancelled.payload.data.nextStep).toContain('asynchronous');

    const final = await waitForTerminal(mem.client, operationId);
    expect(final.status).toBe('cancelled');
    expect(final.error.code).toBe('OPERATION_CANCELLED');
    expect(final.statusMessage).toContain('partial edits');

    const log = await callTool(mem.client, 'freebuff_get_operation_log', { operationId });
    expect(log.payload.data.entries.some((entry: any) => entry.text.includes('Cancellation requested'))).toBe(true);

    const again = await callTool(mem.client, 'freebuff_cancel_operation', { operationId });
    expect(again.isError).toBe(true);
    expect(again.payload.error.code).toBe('OPERATION_NOT_CANCELLABLE');

    const missing = await callTool(mem.client, 'freebuff_get_operation', { operationId: 'op_missing' });
    expect(missing.isError).toBe(true);
    expect(missing.payload.error.code).toBe('NOT_FOUND');
  });

  it('stops an operation at its time limit and marks it timed_out', async () => {
    harness = await makeHarness({ backend: slowBackend() });
    mem = await connectInMemory(harness.context, harness.principal);
    const projectDir = await createDemoProject();

    const started = await harness.context.operations.startRun({
      projectId: 'demo',
      cwd: projectDir,
      prompt: 'Slow work with a short service-level limit',
      timeoutSeconds: 1,
    });
    expect(started.status).toBe('running');
    const final = await harness.context.operations.waitForOperation(started.operationId, 5000);
    expect(final.status).toBe('timed_out');
    expect(final.error).toMatchObject({ code: 'AGENT_TIMEOUT' });
    expect(final.statusMessage).toContain('time limit');
  });

  it('enforces the configured concurrent operation limit', async () => {
    const temp = await makeTempEnv();
    const env = baseEnv(temp, { FREEBUFF_AGENT_MAX_CONCURRENT: '1' });
    const config = loadConfig(env);
    const context = await createContext(config, { backend: slowBackend(), logger: silentLogger });
    const local = await connectInMemory(context, harness?.principal ?? (await import('../src/auth/principal.js')).localStdioPrincipal(['read', 'write', 'run']));
    try {
      await callTool(local.client, 'freebuff_create_project', { name: 'Demo', initializeGit: false });
      const first = await callTool(local.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'First' });
      expect(first.isError).toBe(false);
      const second = await callTool(local.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'Second' });
      expect(second.isError).toBe(true);
      expect(second.payload.error.code).toBe('LIMIT_EXCEEDED');
      expect(second.payload.error.details).toMatchObject({ maxConcurrent: 1 });

      await callTool(local.client, 'freebuff_cancel_operation', { operationId: first.payload.data.operation.operationId });
      await waitForTerminal(local.client, first.payload.data.operation.operationId);

      const status = await callTool(local.client, 'freebuff_get_connector_status');
      expect(status.payload.data.agent).toMatchObject({ activeOperations: 0, maxConcurrent: 1 });
    } finally {
      await local.close();
      await context.operations.shutdown();
      await temp.cleanup();
    }
  });

  it('reports a clear error when the agent backend is not configured', async () => {
    const backend = new FakeAgentBackend(async () => ({ ok: true, text: 'unused', outputType: 'lastMessage' }), false);
    harness = await makeHarness({ backend });
    mem = await connectInMemory(harness.context, harness.principal);
    await createDemoProject();

    const status = await callTool(mem.client, 'freebuff_get_connector_status');
    expect(status.payload.data.capabilities.agentRuns).toBe(false);
    expect(status.payload.data.hints.join(' ')).toContain('CODEBUFF_API_KEY');

    const started = await callTool(mem.client, 'freebuff_start_agent_run', { projectId: 'demo', prompt: 'Work' });
    expect(started.isError).toBe(true);
    expect(started.payload.error.code).toBe('AGENT_BACKEND_NOT_CONFIGURED');
    expect(started.payload.error.hint).toContain('CODEBUFF_API_KEY');
    expect(backend.requests).toHaveLength(0);
  });

  it('marks operations interrupted by a server restart as failed', async () => {
    const temp = await makeTempEnv();
    const now = new Date().toISOString();
    const record = {
      id: 'op_interrupted',
      kind: 'agent_run',
      projectId: 'demo',
      status: 'running',
      createdAt: now,
      startedAt: now,
      finishedAt: null,
      timeoutAt: new Date(Date.now() + 60_000).toISOString(),
      promptPreview: 'Do something',
      maxSteps: 10,
      timeoutMs: 60_000,
      statusMessage: 'Agent run is running.',
      cancelRequested: false,
      eventsCount: 2,
      logEntries: 1,
      logFile: 'op_interrupted.jsonl',
      result: null,
      error: null,
    };
    await fs.writeFile(path.join(temp.stateDir, 'operations.json'), JSON.stringify({ version: 1, operations: { op_interrupted: record } }));
    const env = baseEnv(temp);
    const config = loadConfig(env);
    const context = await createContext(config, { backend: successBackend(), logger: silentLogger });
    try {
      const operation = await context.operations.getOperation('op_interrupted');
      expect(operation.status).toBe('failed');
      expect(operation.error).toMatchObject({ code: 'OPERATION_INTERRUPTED' });
      expect(operation.statusMessage).toContain('interrupted');
    } finally {
      await context.operations.shutdown();
      await temp.cleanup();
    }
  });
});
