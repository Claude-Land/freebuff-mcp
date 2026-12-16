import { createHash, randomBytes } from 'node:crypto';
import { AppError } from '../errors.js';

interface PendingConfirmation {
  credentialId: string;
  subject: string;
  tool: ConfirmableTool;
  argsHash: string;
  expiresAt: number;
}

export const CONFIRMABLE_TOOLS = ['freebuff_archive_project'] as const;
export type ConfirmableTool = (typeof CONFIRMABLE_TOOLS)[number];

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`).join(',')}}`;
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export interface ConfirmationTicket {
  confirmationToken: string;
  expiresAt: string;
  expiresInSeconds: number;
  tool: ConfirmableTool;
  summary: string;
}

export class ConfirmationService {
  private readonly pending = new Map<string, PendingConfirmation>();

  constructor(
    private readonly ttlMs: number,
    private readonly maxPending = 500,
  ) {}

  private cleanup(now = Date.now()): void {
    for (const [key, entry] of this.pending) {
      if (entry.expiresAt <= now) this.pending.delete(key);
    }
  }

  private evictOldestIfFull(): void {
    if (this.pending.size < this.maxPending) return;
    let oldestKey: string | undefined;
    let oldestExpiry = Number.POSITIVE_INFINITY;
    for (const [key, entry] of this.pending) {
      if (entry.expiresAt < oldestExpiry) {
        oldestExpiry = entry.expiresAt;
        oldestKey = key;
      }
    }
    if (oldestKey !== undefined) this.pending.delete(oldestKey);
  }

  request(
    principal: { credentialId: string; subject: string },
    tool: ConfirmableTool,
    args: Record<string, unknown>,
    summary: string,
  ): ConfirmationTicket {
    this.cleanup();
    this.evictOldestIfFull();
    const token = `fbconfirm_${randomBytes(24).toString('base64url')}`;
    const expiresAt = Date.now() + this.ttlMs;
    this.pending.set(hash(token), {
      credentialId: principal.credentialId,
      subject: principal.subject,
      tool,
      argsHash: hash(stableStringify(args)),
      expiresAt,
    });
    return {
      confirmationToken: token,
      expiresAt: new Date(expiresAt).toISOString(),
      expiresInSeconds: Math.max(1, Math.floor(this.ttlMs / 1000)),
      tool,
      summary,
    };
  }

  consume(principal: { credentialId: string; subject: string }, tool: ConfirmableTool, args: Record<string, unknown>, token: string): void {
    this.cleanup();
    const key = hash(token);
    const entry = this.pending.get(key);
    const invalid = (): never => {
      throw new AppError('CONFIRMATION_INVALID', 'The confirmation token is missing, expired, already used, or does not match this action.', {
        hint: 'Call freebuff_request_confirmation again with the exact same tool arguments, then use the new token within its lifetime.',
      });
    };
    if (!entry) return invalid();
    if (entry.expiresAt <= Date.now()) {
      this.pending.delete(key);
      return invalid();
    }
    if (entry.credentialId !== principal.credentialId || entry.subject !== principal.subject) return invalid();
    if (entry.tool !== tool) return invalid();
    if (entry.argsHash !== hash(stableStringify(args))) return invalid();
    this.pending.delete(key);
  }
}
