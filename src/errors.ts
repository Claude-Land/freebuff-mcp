export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_CURSOR'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PROJECT_ARCHIVED'
  | 'CONFIRMATION_REQUIRED'
  | 'CONFIRMATION_INVALID'
  | 'AGENT_BACKEND_NOT_CONFIGURED'
  | 'AGENT_RUN_FAILED'
  | 'OPERATION_NOT_CANCELLABLE'
  | 'LIMIT_EXCEEDED'
  | 'FILE_BLOCKED'
  | 'FILE_TOO_LARGE'
  | 'BINARY_FILE'
  | 'GIT_UNAVAILABLE'
  | 'WORKSPACE_NOT_CONFIGURED'
  | 'RATE_LIMITED'
  | 'CONFIGURATION_ERROR'
  | 'INTERNAL_ERROR';

export type ErrorDetails = Record<string, unknown>;

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly hint: string | undefined;
  readonly details: ErrorDetails | undefined;

  constructor(code: ErrorCode, message: string, options?: { hint?: string; details?: ErrorDetails }) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.hint = options?.hint;
    this.details = options?.details;
  }
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  return new AppError('INTERNAL_ERROR', 'An unexpected connector error occurred.');
}

export function errorShape(error: AppError, includeDetails = true): {
  code: ErrorCode;
  message: string;
  hint?: string;
  details?: ErrorDetails;
} {
  return {
    code: error.code,
    message: error.message,
    ...(error.hint ? { hint: error.hint } : {}),
    ...(includeDetails && error.details ? { details: error.details } : {}),
  };
}
