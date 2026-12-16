import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Config } from '../config.js';
import { ensurePrivateDir, JsonFileQueue, readJsonFile, writeJsonAtomic } from '../atomic-json.js';
import { AppError } from '../errors.js';
import type { Logger } from '../logger.js';
import { paginate, type Page } from '../pagination.js';
import { redactSecrets, safeSummary, sanitizeInline, truncateText } from '../redact.js';
import type { AgentBackend, AgentLogEvent } from './agent/backend.js';
import { assertBackendAvailable } from './agent/sdk-backend.js';

export type OperationStatus = 'running' | 'succeeded' | 'failed' | 'cancelled' | 'timed_out';

export interface OperationError {
  code: string;
  message: string;
  hint?: string;
}

interface StoredOperation {
  id: string;
  kind: 'agent_run';
  projectId: string;
  status: OperationStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  timeoutAt: string;
  promptPreview: string;
  maxSteps: number;
  timeoutMs: number;
  statusMessage: string;
  cancelRequested: boolean;
  eventsCount: number;
  logEntries: number;
  logFile: string;
  result: { text: string; outputType: string; totalCost?: number; truncated: boolean } | null;
  error: OperationError | null;
}

interface OperationsFile {
  version: 1;
  operations: Record<string, StoredOperation>;
}

export interface PublicOperation {
  operationId: string;
  kind: 'agent_run';
  projectId: string;
  status: OperationStatus;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  timeoutAt: string;
  promptPreview: string;
  maxSteps: number;
  timeoutMs: number;
  statusMessage: string;
  cancelRequested: boolean;
  stats: { events: number; logEntries: number };
  result: { text: string; outputType: string; totalCost?: number; truncated: boolean } | null;
  error: OperationError | null;
}

export interface OperationLogEntry {
  ts: string;
  type: 'status' | AgentLogEvent['type'];
  text: string;
  toolName?: string;
  toolCallId?: string;
}

interface ActiveOperation {
  controller: AbortController;
  cancelRequested: boolean;
  timedOut: boolean;
}

export interface StartRunInput {
  projectId: string;
  cwd: string;
  prompt: string;
  timeoutSeconds?: number;
  maxSteps?: number;
}

function emptyOperationsFile(): OperationsFile {
  return { version: 1, operations: {} };
}

function isTerminal(status: OperationStatus): boolean {
  return status !== 'running';
}

export class OperationService {
  private readonly statePath: string;
  private readonly logsDir: string;
  private readonly queue = new JsonFileQueue();
  private readonly active = new Map<string, ActiveOperation>();
  private readonly waiters = new Map<string, Array<() => void>>();
  private operations: OperationsFile | undefined;
  private loaded = false;

  constructor(
    private readonly config: Config,
    private readonly backend: AgentBackend,
    private readonly logger: Logger,
  ) {
    this.statePath = path.join(config.stateDir, 'operations.json');
    this.logsDir = path.join(config.stateDir, 'operations');
  }

  private logPath(operation: Pick<StoredOperation, 'logFile'>): string {
    return path.join(this.logsDir, operation.logFile);
  }

  private async ensureLoadedUnlocked(): Promise<OperationsFile> {
    if (this.loaded && this.operations) return this.operations;
    await ensurePrivateDir(this.config.stateDir);
    await ensurePrivateDir(this.logsDir);
    const loaded = await readJsonFile<OperationsFile>(this.statePath, emptyOperationsFile);
    if (!loaded || loaded.version !== 1 || typeof loaded.operations !== 'object' || loaded.operations === null) {
      throw new AppError('INTERNAL_ERROR', 'Operations state file has an unsupported format.', {
        hint: 'Check FREEBUFF_STATE_DIR/operations.json.',
      });
    }
    let changed = false;
    const now = new Date().toISOString();
    for (const record of Object.values(loaded.operations)) {
      if (record.status === 'running') {
        record.status = 'failed';
        record.finishedAt = now;
        record.cancelRequested = false;
        record.error = {
          code: 'OPERATION_INTERRUPTED',
          message: 'The connector restarted while this operation was running. The project may contain partial edits.',
        };
        record.statusMessage = 'Operation interrupted by a connector restart.';
        changed = true;
      }
    }
    this.operations = loaded;
    this.loaded = true;
    if (changed) await writeJsonAtomic(this.statePath, loaded);
    return loaded;
  }

  private async persistUnlocked(file: OperationsFile): Promise<void> {
    await writeJsonAtomic(this.statePath, file);
  }

  private publicOperation(record: StoredOperation): PublicOperation {
    return {
      operationId: record.id,
      kind: record.kind,
      projectId: record.projectId,
      status: record.status,
      createdAt: record.createdAt,
      startedAt: record.startedAt,
      finishedAt: record.finishedAt,
      timeoutAt: record.timeoutAt,
      promptPreview: record.promptPreview,
      maxSteps: record.maxSteps,
      timeoutMs: record.timeoutMs,
      statusMessage: record.statusMessage,
      cancelRequested: record.cancelRequested,
      stats: { events: record.eventsCount, logEntries: record.logEntries },
      result: record.result ? { ...record.result } : null,
      error: record.error ? { ...record.error } : null,
    };
  }

  private async appendLog(record: StoredOperation, entry: OperationLogEntry): Promise<void> {
    if (record.logEntries >= this.config.limits.maxLogEntries) return;
    record.logEntries += 1;
    const line = `${JSON.stringify(entry)}\n`;
    try {
      await fs.appendFile(this.logPath(record), line, { encoding: 'utf8', mode: 0o600 });
    } catch (error) {
      this.logger.warn('operation_log_write_failed', { operationId: record.id, message: safeSummary((error as Error).message, 160) });
    }
  }

  private sanitizeLogEvent(event: AgentLogEvent): OperationLogEntry {
    const maxChars = event.type === 'text' ? 1000 : event.type === 'tool_call' ? 240 : 300;
    const text = truncateText(redactSecrets(event.text).text, maxChars).text;
    return {
      ts: new Date().toISOString(),
      type: event.type,
      text,
      ...(event.toolName ? { toolName: sanitizeInline(event.toolName).slice(0, 80) } : {}),
      ...(event.toolCallId ? { toolCallId: sanitizeInline(event.toolCallId).slice(0, 120) } : {}),
    };
  }

  private resolveWaiters(id: string): void {
    const list = this.waiters.get(id);
    if (!list) return;
    this.waiters.delete(id);
    for (const resolve of list) resolve();
  }

  async startRun(input: StartRunInput): Promise<PublicOperation> {
    assertBackendAvailable(this.backend);
    const maxTimeoutSeconds = Math.floor(this.config.agent.maxTimeoutMs / 1000);
    const timeoutSeconds = input.timeoutSeconds ?? Math.floor(this.config.agent.timeoutMs / 1000);
    if (!Number.isInteger(timeoutSeconds) || timeoutSeconds < 1 || timeoutSeconds > maxTimeoutSeconds) {
      throw new AppError('VALIDATION_ERROR', `timeoutSeconds must be an integer between 1 and ${maxTimeoutSeconds}.`);
    }
    const maxSteps = input.maxSteps ?? this.config.agent.maxSteps;
    if (!Number.isInteger(maxSteps) || maxSteps < 1 || maxSteps > 100) {
      throw new AppError('VALIDATION_ERROR', 'maxSteps must be an integer between 1 and 100.');
    }
    if (input.prompt.length > this.config.agent.maxPromptChars) {
      throw new AppError('LIMIT_EXCEEDED', `Prompt is longer than ${this.config.agent.maxPromptChars} characters.`);
    }

    let created: StoredOperation;
    const timeoutMs = timeoutSeconds * 1000;
    created = await this.queue.run(async () => {
      const file = await this.ensureLoadedUnlocked();
      const running = Object.values(file.operations).filter((record) => record.status === 'running').length;
      if (running >= this.config.agent.maxConcurrent) {
        throw new AppError('LIMIT_EXCEEDED', `The connector is already running ${running} agent operation(s), which is its limit.`, {
          hint: 'Wait for a running operation to finish, or cancel one with freebuff_cancel_operation.',
          details: { maxConcurrent: this.config.agent.maxConcurrent },
        });
      }
      const id = `op_${randomBytes(9).toString('hex')}`;
      const now = Date.now();
      const record: StoredOperation = {
        id,
        kind: 'agent_run',
        projectId: input.projectId,
        status: 'running',
        createdAt: new Date(now).toISOString(),
        startedAt: null,
        finishedAt: null,
        timeoutAt: new Date(now + timeoutMs).toISOString(),
        promptPreview: safeSummary(input.prompt, 160),
        maxSteps,
        timeoutMs,
        statusMessage: 'Agent run is starting.',
        cancelRequested: false,
        eventsCount: 0,
        logEntries: 0,
        logFile: `${id}.jsonl`,
        result: null,
        error: null,
      };
      file.operations[id] = record;
      await this.persistUnlocked(file);
      return record;
    });

    const publicRecord = this.publicOperation(created);
    this.launch(created.id, {
      operationId: created.id,
      projectId: input.projectId,
      cwd: input.cwd,
      prompt: input.prompt,
      maxSteps,
      timeoutMs,
    });
    return publicRecord;
  }

  private launch(operationId: string, request: { operationId: string; projectId: string; cwd: string; prompt: string; maxSteps: number; timeoutMs: number }): void {
    void this.execute(operationId, request).catch(async (error) => {
      this.logger.error('operation_internal_failure', {
        operationId,
        message: safeSummary(error instanceof Error ? error.message : String(error), 300),
      });
      try {
        const file = await this.ensureLoadedUnlocked();
        const record = file.operations[operationId];
        if (record && record.status === 'running') {
          record.status = 'failed';
          record.finishedAt = new Date().toISOString();
          record.error = { code: 'INTERNAL_ERROR', message: 'The connector hit an internal error while running this operation.' };
          record.statusMessage = 'Operation failed because of an internal connector error.';
          await this.queue.run(async () => {
            await this.persistUnlocked(file);
          });
          this.active.delete(operationId);
          this.resolveWaiters(operationId);
        }
      } catch {
        this.active.delete(operationId);
        this.resolveWaiters(operationId);
      }
    });
  }

  private async execute(operationId: string, request: { operationId: string; projectId: string; cwd: string; prompt: string; maxSteps: number; timeoutMs: number }): Promise<void> {
    const file = await this.ensureLoadedUnlocked();
    const record = file.operations[operationId];
    if (!record) return;

    const controller = new AbortController();
    const state: ActiveOperation = { controller, cancelRequested: false, timedOut: false };
    this.active.set(operationId, state);
    record.startedAt = new Date().toISOString();
    record.timeoutAt = new Date(Date.now() + request.timeoutMs).toISOString();
    record.status = 'running';
    record.statusMessage = 'Agent run is running.';
    await this.queue.run(async () => this.persistUnlocked(file));
    await this.appendLog(record, { ts: new Date().toISOString(), type: 'status', text: 'Agent run started.' });

    const timer = setTimeout(() => {
      state.timedOut = true;
      controller.abort();
    }, request.timeoutMs);
    timer.unref?.();

    let outcome;
    try {
      outcome = await this.backend.run({
        operationId,
        projectId: request.projectId,
        cwd: request.cwd,
        prompt: request.prompt,
        maxSteps: request.maxSteps,
        timeoutMs: request.timeoutMs,
        signal: controller.signal,
        onEvent: async (event) => {
          record.eventsCount += 1;
          await this.appendLog(record, this.sanitizeLogEvent(event));
        },
      });
    } catch (error) {
      const message = safeSummary(error instanceof Error ? error.message : String(error), 400);
      outcome = {
        ok: false as const,
        code: 'AGENT_RUN_FAILED' as const,
        message: `Agent backend error: ${message}`,
      };
    } finally {
      clearTimeout(timer);
    }

    const finishedAt = new Date().toISOString();
    record.finishedAt = finishedAt;

    if (state.cancelRequested) {
      record.status = 'cancelled';
      record.statusMessage = 'Agent run was cancelled at the caller’s request. The project may contain partial edits.';
      record.error = { code: 'OPERATION_CANCELLED', message: 'Agent run was cancelled.' };
    } else if (state.timedOut) {
      record.status = 'timed_out';
      record.statusMessage = 'Agent run reached its time limit and was stopped. The project may contain partial edits.';
      record.error = {
        code: 'AGENT_TIMEOUT',
        message: `Agent run exceeded its ${Math.round(request.timeoutMs / 1000)}-second limit and was stopped.`,
      };
    } else if (outcome.ok) {
      const redacted = redactSecrets(outcome.text).text;
      const capped = truncateText(redacted, 8000);
      record.status = 'succeeded';
      record.statusMessage = 'Agent run completed.';
      record.result = {
        text: capped.text,
        outputType: outcome.outputType,
        ...(outcome.totalCost !== undefined ? { totalCost: outcome.totalCost } : {}),
        truncated: capped.truncated,
      };
      record.error = null;
    } else if (outcome.code === 'OPERATION_CANCELLED') {
      record.status = 'cancelled';
      record.statusMessage = 'Agent run was cancelled. The project may contain partial edits.';
      record.error = { code: 'OPERATION_CANCELLED', message: 'Agent run was cancelled.' };
    } else {
      record.status = 'failed';
      record.statusMessage = 'Agent run failed.';
      record.error = {
        code: outcome.code,
        message: truncateText(redactSecrets(outcome.message).text, 800).text,
        ...(outcome.hint ? { hint: outcome.hint } : {}),
      };
    }

    const finalLog: OperationLogEntry = {
      ts: finishedAt,
      type: 'status',
      text: `${record.statusMessage}${record.error ? ` (${record.error.code})` : ''}`,
    };
    // The backend has finished. Free the concurrency slot before slow log and
    // state writes so status does not report a terminal run as still active.
    this.active.delete(operationId);
    await this.appendLog(record, finalLog);

    await this.queue.run(async () => {
      await this.pruneUnlocked(file);
      await this.persistUnlocked(file);
    });

    this.resolveWaiters(operationId);
  }

  private async pruneUnlocked(file: OperationsFile): Promise<void> {
    const terminal = Object.values(file.operations)
      .filter((record) => isTerminal(record.status))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const excess = terminal.length - this.config.limits.maxOperationsRetained;
    if (excess <= 0) return;
    for (const record of terminal.slice(0, excess)) {
      delete file.operations[record.id];
      await fs.rm(this.logPath(record), { force: true }).catch(() => undefined);
    }
  }

  async getOperation(operationId: string): Promise<PublicOperation> {
    return this.queue.run(async () => {
      const file = await this.ensureLoadedUnlocked();
      const record = file.operations[operationId];
      if (!record) {
        throw new AppError('NOT_FOUND', `Operation not found: ${operationId}`, {
          hint: 'Use the operationId returned by freebuff_start_agent_run.',
        });
      }
      return this.publicOperation(record);
    });
  }

  async getLog(operationId: string, options: { limit: number; cursor?: string }): Promise<{ operationId: string; entries: OperationLogEntry[]; page: Page<OperationLogEntry> }> {
    await this.getOperation(operationId);
    const file = await this.ensureLoadedUnlocked();
    const record = file.operations[operationId]!;
    let raw = '';
    try {
      raw = await fs.readFile(this.logPath(record), 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    const entries: OperationLogEntry[] = [];
    for (const line of raw.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as OperationLogEntry;
        if (parsed && typeof parsed.ts === 'string' && typeof parsed.type === 'string' && typeof parsed.text === 'string') {
          entries.push(parsed);
        }
      } catch {
        // Skip an incomplete line (for example, a log write interrupted by a crash).
      }
    }
    const page = paginate(entries, options.limit, options.cursor, 50, 100);
    return { operationId, entries: page.items, page };
  }

  async cancelOperation(operationId: string): Promise<PublicOperation> {
    const file = await this.queue.run(async () => {
      const stateFile = await this.ensureLoadedUnlocked();
      const record = stateFile.operations[operationId];
      if (!record) {
        throw new AppError('NOT_FOUND', `Operation not found: ${operationId}`);
      }
      if (record.status !== 'running') {
        throw new AppError('OPERATION_NOT_CANCELLABLE', `Operation is already ${record.status} and cannot be cancelled.`, {
          hint: 'Call freebuff_get_operation to read its final status and result.',
        });
      }
      const active = this.active.get(operationId);
      if (!active) {
        throw new AppError('OPERATION_NOT_CANCELLABLE', 'Operation is not active in this server process.');
      }
      active.cancelRequested = true;
      active.controller.abort();
      record.cancelRequested = true;
      record.statusMessage = 'Cancellation requested. The project may contain partial edits.';
      await this.appendLog(record, { ts: new Date().toISOString(), type: 'status', text: 'Cancellation requested by caller.' });
      await this.persistUnlocked(stateFile);
      return this.publicOperation(record);
    });
    return file;
  }

  async waitForOperation(operationId: string, timeoutMs = 15_000): Promise<PublicOperation> {
    const current = await this.getOperation(operationId);
    if (isTerminal(current.status)) return current;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const list = this.waiters.get(operationId);
        if (list) {
          const index = list.indexOf(onDone);
          if (index >= 0) list.splice(index, 1);
        }
        reject(new Error(`Timed out waiting for operation ${operationId}.`));
      }, timeoutMs);
      timer.unref?.();
      const onDone = (): void => {
        clearTimeout(timer);
        resolve();
      };
      const list = this.waiters.get(operationId) ?? [];
      list.push(onDone);
      this.waiters.set(operationId, list);
    });
    return this.getOperation(operationId);
  }

  async shutdown(): Promise<void> {
    const activeIds = [...this.active.keys()];
    for (const id of activeIds) {
      const active = this.active.get(id);
      if (!active) continue;
      active.cancelRequested = true;
      active.controller.abort();
    }
    await Promise.all(
      activeIds.map((id) =>
        this.waitForOperation(id, 5_000).catch(() => undefined),
      ),
    );
  }

  activeCount(): number {
    return this.active.size;
  }
}
