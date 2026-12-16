import { AppError } from './errors.js';

interface CursorPayload {
  v: 1;
  offset: number;
}

export function encodeCursor(offset: number): string {
  const payload: CursorPayload = { v: 1, offset };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string | undefined): number {
  if (cursor === undefined || cursor === '') return 0;
  let parsed: unknown;
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    parsed = JSON.parse(raw);
  } catch {
    throw new AppError('INVALID_CURSOR', 'The pagination cursor is not valid.');
  }
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    (parsed as CursorPayload).v !== 1 ||
    !Number.isInteger((parsed as CursorPayload).offset) ||
    (parsed as CursorPayload).offset < 0
  ) {
    throw new AppError('INVALID_CURSOR', 'The pagination cursor is not valid.');
  }
  return (parsed as CursorPayload).offset;
}

export interface Page<T> {
  items: T[];
  limit: number;
  returned: number;
  total: number;
  hasMore: boolean;
  nextCursor: string | null;
}

export function paginate<T>(items: readonly T[], requestedLimit: number | undefined, cursor: string | undefined, defaultLimit: number, maxLimit: number): Page<T> {
  const limit = Math.min(Math.max(requestedLimit ?? defaultLimit, 1), maxLimit);
  const offset = decodeCursor(cursor);
  const slice = items.slice(offset, offset + limit);
  const nextOffset = offset + slice.length;
  const hasMore = nextOffset < items.length;
  return {
    items: slice,
    limit,
    returned: slice.length,
    total: items.length,
    hasMore,
    nextCursor: hasMore ? encodeCursor(nextOffset) : null,
  };
}
