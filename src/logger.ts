export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

export interface Logger {
  debug(event: string, fields?: Record<string, unknown>): void;
  info(event: string, fields?: Record<string, unknown>): void;
  warn(event: string, fields?: Record<string, unknown>): void;
  error(event: string, fields?: Record<string, unknown>): void;
}

function isLogLevel(value: string): value is LogLevel {
  return (LEVELS as readonly string[]).includes(value);
}

export function parseLogLevel(raw: string | undefined): LogLevel {
  if (!raw) return 'info';
  const value = raw.trim().toLowerCase();
  if (!isLogLevel(value)) return 'info';
  return value;
}

/**
 * Writes one JSON object per line to stderr. Stdout belongs to the stdio MCP
 * transport and must never receive log output.
 */
export function createLogger(level: LogLevel = 'info', stream: { write(chunk: string): unknown } = process.stderr): Logger {
  const threshold = LEVEL_WEIGHT[level];

  function write(entryLevel: LogLevel, event: string, fields?: Record<string, unknown>): void {
    if (LEVEL_WEIGHT[entryLevel] < threshold) return;
    const entry: Record<string, unknown> = {
      ts: new Date().toISOString(),
      level: entryLevel,
      event,
      ...(fields ?? {}),
    };
    try {
      stream.write(`${JSON.stringify(entry)}\n`);
    } catch {
      // Logging must never break a tool call.
    }
  }

  return {
    debug: (event, fields) => write('debug', event, fields),
    info: (event, fields) => write('info', event, fields),
    warn: (event, fields) => write('warn', event, fields),
    error: (event, fields) => write('error', event, fields),
  };
}

export const silentLogger: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
};
