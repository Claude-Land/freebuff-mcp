import type { Config } from '../../config.js';
import { AppError } from '../../errors.js';
import type { Logger } from '../../logger.js';
import { redactSecrets, safeSummary, truncateText } from '../../redact.js';
import type { AgentBackend, AgentLogEvent, AgentRunRequest, AgentRunResult } from './backend.js';

type SdkModule = typeof import('@codebuff/sdk');
type SdkEvent = import('@codebuff/sdk').PrintModeEvent;
type SdkLogger = {
  debug: (data: unknown, message?: string, ...args: unknown[]) => unknown;
  info: (data: unknown, message?: string, ...args: unknown[]) => unknown;
  warn: (data: unknown, message?: string, ...args: unknown[]) => unknown;
  error: (data: unknown, message?: string, ...args: unknown[]) => unknown;
};

function summarizeToolCall(toolName: string, input: Record<string, unknown>): string {
  const paths = (value: unknown): string => {
    if (Array.isArray(value)) {
      return value
        .filter((item): item is string => typeof item === 'string')
        .slice(0, 4)
        .join(', ');
    }
    return typeof value === 'string' ? value : '';
  };
  switch (toolName) {
    case 'read_files': {
      const list = paths(input.filePaths);
      return list ? `Read files: ${list}` : 'Read files';
    }
    case 'write_file':
    case 'str_replace':
    case 'apply_patch': {
      const file = typeof input.filePath === 'string' ? input.filePath : typeof input.path === 'string' ? input.path : '';
      return file ? `Edit file: ${file}` : `Edit files with ${toolName}`;
    }
    case 'run_terminal_command': {
      const command = typeof input.command === 'string' ? input.command : '';
      return command ? `Run command: ${command}` : 'Run a terminal command';
    }
    case 'list_directory': {
      const dir = typeof input.path === 'string' ? input.path : typeof input.directory === 'string' ? input.directory : '.';
      return `List directory: ${dir}`;
    }
    case 'code_search':
    case 'glob': {
      const query = typeof input.query === 'string' ? input.query : typeof input.pattern === 'string' ? input.pattern : '';
      return query ? `Search project: ${query}` : 'Search project files';
    }
    default:
      return `Call tool ${toolName}`;
  }
}

function collectText(value: unknown, depth = 0): string[] {
  if (depth > 8) return [];
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap((item) => collectText(item, depth + 1));
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const parts: string[] = [];
    if (typeof record.text === 'string') parts.push(record.text);
    if (typeof record.content === 'string') parts.push(record.content);
    if (Array.isArray(record.content)) parts.push(...collectText(record.content, depth + 1));
    if (Array.isArray(record.value)) parts.push(...collectText(record.value, depth + 1));
    return parts;
  }
  return [];
}

function mapEvent(event: SdkEvent, onEvent: (event: AgentLogEvent) => void | Promise<void>): void | Promise<void> | undefined {
  switch (event.type) {
    case 'text':
      if (event.text) return onEvent({ type: 'text', text: event.text });
      return undefined;
    case 'tool_call':
      return onEvent({
        type: 'tool_call',
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        text: summarizeToolCall(event.toolName, event.input),
      });
    case 'tool_result':
      return onEvent({
        type: 'tool_result',
        toolName: event.toolName,
        toolCallId: event.toolCallId,
        text: `Completed ${event.toolName}`,
      });
    case 'subagent_start':
      return onEvent({ type: 'subagent_start', text: `Started helper ${event.displayName || event.agentType}` });
    case 'subagent_finish':
      return onEvent({ type: 'subagent_finish', text: `Finished helper ${event.displayName || event.agentType}` });
    case 'finish':
      return onEvent({ type: 'finish', text: `Agent finished (reported cost: ${event.totalCost})` });
    case 'error':
      return onEvent({ type: 'error', text: event.message });
    default:
      return undefined;
  }
}

export interface SdkBackendOptions {
  config: Config;
  logger: Logger;
  /** Test seam: replace the SDK import/run path. Production never sets this. */
  sdkLoader?: () => Promise<SdkModule>;
}

export class CodebuffAgentBackend implements AgentBackend {
  readonly name = '@codebuff/sdk';
  private sdkPromise: Promise<SdkModule> | undefined;

  constructor(private readonly options: SdkBackendOptions) {}

  isConfigured(): boolean {
    return Boolean(this.options.config.agent.apiKey);
  }

  private async loadSdk(): Promise<SdkModule> {
    if (!this.sdkPromise) {
      this.sdkPromise = this.options.sdkLoader ? this.options.sdkLoader() : import('@codebuff/sdk');
    }
    return this.sdkPromise;
  }

  async run(request: AgentRunRequest): Promise<AgentRunResult> {
    const apiKey = this.options.config.agent.apiKey;
    if (!apiKey) {
      return {
        ok: false,
        code: 'AGENT_BACKEND_NOT_CONFIGURED',
        message: 'Agent runs are not configured on this connector.',
        hint: 'The connector owner must set CODEBUFF_API_KEY and restart the server. Freebuff has no public headless key; the agent SDK uses its documented Codebuff API-key path.',
      };
    }

    let sdk: SdkModule;
    try {
      sdk = await this.loadSdk();
    } catch (error) {
      this.options.logger.error('agent_sdk_import_failed', { message: safeSummary((error as Error).message, 200) });
      return {
        ok: false,
        code: 'AGENT_BACKEND_NOT_CONFIGURED',
        message: 'The agent runtime package @codebuff/sdk could not be loaded.',
        hint: 'Run npm install in the connector folder, then restart the server.',
      };
    }

    const collectedText: string[] = [];
    let totalCost: number | undefined;
    let eventError: string | undefined;

    const sdkLogger: SdkLogger = {
      debug: () => undefined,
      info: (_data, message) => this.options.logger.debug('agent_sdk', { message: safeSummary(String(message ?? ''), 200) }),
      warn: (_data, message) => this.options.logger.warn('agent_sdk', { message: safeSummary(String(message ?? ''), 200) }),
      error: (_data, message) => this.options.logger.error('agent_sdk', { message: safeSummary(String(message ?? ''), 200) }),
    };

    try {
      const client = new sdk.CodebuffClient({
        apiKey,
        cwd: request.cwd,
        maxAgentSteps: request.maxSteps,
        logger: sdkLogger,
        handleEvent: async (event: SdkEvent) => {
          if (event.type === 'text' && event.text) {
            collectedText.push(event.text);
            if (collectedText.join('').length > 200_000) collectedText.splice(0, Math.max(1, collectedText.length - 50));
          }
          if (event.type === 'finish') totalCost = event.totalCost;
          if (event.type === 'error') eventError = event.message;
          const update = mapEvent(event, request.onEvent);
          if (update) await update;
        },
      });

      const state = await client.run({
        agent: 'base',
        prompt: request.prompt,
        signal: request.signal,
        maxAgentSteps: request.maxSteps,
      });

      if (request.signal.aborted) {
        return { ok: false, code: 'OPERATION_CANCELLED', message: 'Agent run was cancelled.' };
      }

      const output = state.output;
      if (output.type === 'error') {
        const message = safeSummary(redactSecrets(output.message || 'Agent run failed.').text, 800);
        const statusCode = typeof output.statusCode === 'number' ? output.statusCode : undefined;
        const authProblem = statusCode === 401 || statusCode === 402 || statusCode === 403;
        const result: AgentRunResult = {
          ok: false,
          code: 'AGENT_RUN_FAILED',
          message,
          ...(authProblem
            ? { hint: 'Check CODEBUFF_API_KEY, its credits, and account access at https://codebuff.com/api-keys.' }
            : {}),
        };
        return result;
      }

      if (eventError && collectedText.length === 0) {
        return {
          ok: false,
          code: 'AGENT_RUN_FAILED',
          message: safeSummary(redactSecrets(eventError).text, 800),
        };
      }

      let textValue: unknown;
      if (output.type === 'lastMessage' || output.type === 'allMessages') {
        textValue = output.value;
      } else if (output.type === 'structuredOutput') {
        textValue = output.value;
      }
      const fromOutput = collectText(textValue).filter((part) => part.trim() !== '').join('\n\n').trim();
      const text = fromOutput || collectedText.join('').trim() || 'The agent completed without a text response.';

      return {
        ok: true,
        text,
        outputType: output.type,
        ...(totalCost !== undefined ? { totalCost } : {}),
      };
    } catch (error) {
      if (request.signal.aborted || (error instanceof Error && error.name === 'AbortError')) {
        return { ok: false, code: 'OPERATION_CANCELLED', message: 'Agent run was cancelled.' };
      }
      const rawMessage = error instanceof Error ? error.message : String(error);
      const message = truncateText(redactSecrets(rawMessage).text, 600).text;
      this.options.logger.error('agent_run_error', { message: safeSummary(rawMessage, 300) });
      return {
        ok: false,
        code: 'AGENT_RUN_FAILED',
        message: `Agent run failed: ${message}`,
        hint: 'Verify CODEBUFF_API_KEY and network access to the Codebuff backend, then retry.',
      };
    }
  }
}

export function assertBackendAvailable(backend: AgentBackend): void {
  if (!backend.isConfigured()) {
    throw new AppError('AGENT_BACKEND_NOT_CONFIGURED', 'Agent runs are not configured on this connector.', {
      hint: 'The connector owner must set CODEBUFF_API_KEY and restart the server. Project inspection and management still work without it.',
    });
  }
}
