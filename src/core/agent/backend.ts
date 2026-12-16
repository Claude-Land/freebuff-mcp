export interface AgentLogEvent {
  type: 'tool_call' | 'tool_result' | 'text' | 'subagent_start' | 'subagent_finish' | 'finish' | 'error';
  text: string;
  toolName?: string;
  toolCallId?: string;
}

export interface AgentRunRequest {
  operationId: string;
  projectId: string;
  cwd: string;
  prompt: string;
  maxSteps: number;
  timeoutMs: number;
  signal: AbortSignal;
  onEvent: (event: AgentLogEvent) => void | Promise<void>;
}

export type AgentRunResult =
  | {
      ok: true;
      text: string;
      outputType: string;
      totalCost?: number;
    }
  | {
      ok: false;
      code: 'OPERATION_CANCELLED' | 'AGENT_BACKEND_NOT_CONFIGURED' | 'AGENT_RUN_FAILED';
      message: string;
      hint?: string;
    };

export interface AgentBackend {
  readonly name: string;
  isConfigured(): boolean;
  run(request: AgentRunRequest): Promise<AgentRunResult>;
}
