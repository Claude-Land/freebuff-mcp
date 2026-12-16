const REDACTED = '[REDACTED]';

const PRIVATE_KEY_BLOCK =
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const TOKEN_PATTERNS: RegExp[] = [
  // Known credential prefixes: Freebuff API/ads keys, Codebuff keys, OpenAI-style keys,
  // GitHub tokens, Slack tokens, GitLab tokens, npm tokens, and AWS access key IDs.
  /\b(?:fb-free|fbadv|cb|sk|pk|rk|ghp|gho|ghu|ghs|ghr|github_pat|xox[baprs]|glpat|npm|pypi)[-_][A-Za-z0-9_-]{12,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  // JWTs.
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
];

const AUTHORIZATION_HEADER = /(\bauthorization\s*[:=]\s*["']?bearer\s+)[^\s"',;]+/gi;
const BEARER_VALUE = /\b(bearer\s+)[A-Za-z0-9._~+/-]{16,}=*/gi;
const URL_CREDENTIALS = /(https?:\/\/)[^/\s:@]+:[^/\s@]+@/gi;
const QUOTED_ASSIGNMENT =
  /\b(password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|access[_-]?token|refresh[_-]?token|auth[_-]?token|private[_-]?key)\b(\s*[:=]\s*)(["'`])([^"'`\s]{8,})\3/gi;
const ENV_ASSIGNMENT =
  /\b([A-Z][A-Z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|CREDENTIALS?)[A-Z0-9_]*)\s*=\s*([^\s"'`]{8,})/g;

export interface RedactionResult {
  text: string;
  count: number;
}

/**
 * Removes common credential shapes from text before it leaves the connector.
 * This is a safety net, not a replacement for blocking sensitive files.
 */
export function redactSecrets(input: string): RedactionResult {
  let count = 0;
  let text = input;

  const replace = (pattern: RegExp, replacement: string | ((...args: string[]) => string)): void => {
    text = text.replace(pattern, (...args: unknown[]) => {
      const match = args[0] as string;
      if (match.includes(REDACTED)) return match;
      count += 1;
      if (typeof replacement === 'string') {
        return replacement.replace(/\$(\d)/g, (_all, index: string) => String(args[Number(index)] ?? ''));
      }
      return replacement(...(args as string[]));
    });
  };

  text = text.replace(PRIVATE_KEY_BLOCK, (match) => {
    if (match.includes(REDACTED)) return match;
    count += 1;
    return REDACTED;
  });

  for (const pattern of TOKEN_PATTERNS) {
    replace(pattern, REDACTED);
  }

  replace(AUTHORIZATION_HEADER, '$1[REDACTED]');
  replace(BEARER_VALUE, '$1[REDACTED]');
  replace(URL_CREDENTIALS, '$1[REDACTED]@');
  replace(QUOTED_ASSIGNMENT, '$1$2$3[REDACTED]$3');
  replace(ENV_ASSIGNMENT, '$1=[REDACTED]');

  return { text, count };
}

/** Remove control characters that could confuse terminal or log consumers. */
export function sanitizeInline(input: string): string {
  // Keep printable text; replace newlines and tabs with spaces for one-line summaries.
  let out = '';
  for (const char of input) {
    const code = char.codePointAt(0) ?? 0;
    if (code === 9 || code === 10 || code === 13 || code === 32) {
      out += ' ';
    } else if (code >= 32 && code !== 127) {
      out += char;
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

export function truncateText(text: string, maxChars: number): { text: string; truncated: boolean } {
  if (text.length <= maxChars) return { text, truncated: false };
  return { text: `${text.slice(0, Math.max(0, maxChars - 1))}…`, truncated: true };
}

/** Redact, collapse whitespace, and cap a string for logs or summaries. */
export function safeSummary(input: string, maxChars = 240): string {
  const redacted = redactSecrets(input).text;
  const oneLine = sanitizeInline(redacted);
  return truncateText(oneLine, maxChars).text;
}

export function redactUnknown(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[TRUNCATED]';
  if (typeof value === 'string') return redactSecrets(value).text;
  if (Array.isArray(value)) return value.map((item) => redactUnknown(item, depth + 1));
  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (/token|secret|password|api[_-]?key|authorization/i.test(key)) {
        result[key] = REDACTED;
      } else {
        result[key] = redactUnknown(item, depth + 1);
      }
    }
    return result;
  }
  return value;
}
