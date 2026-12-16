import { AppError, ConfigError } from './errors.js';

export const SCOPES = ['read', 'write', 'run'] as const;
export type Scope = (typeof SCOPES)[number];

export const SCOPE_DESCRIPTIONS: Record<Scope, string> = {
  read: 'Inspect projects, files, history, operations, and connector status.',
  write: 'Create or update projects and request confirmation for destructive actions.',
  run: 'Start and cancel agent runs that can change project files.',
};

export function isScope(value: string): value is Scope {
  return (SCOPES as readonly string[]).includes(value);
}

export function parseScopes(raw: string | readonly string[], context = 'scopes'): Scope[] {
  const values = typeof raw === 'string' ? raw.split(',') : raw;
  const result: Scope[] = [];
  for (const item of values) {
    const value = item.trim();
    if (!value) continue;
    if (!isScope(value)) {
      throw new ConfigError(`${context}: unknown scope "${value}". Allowed scopes: ${SCOPES.join(', ')}.`);
    }
    if (!result.includes(value)) result.push(value);
  }
  if (result.length === 0) {
    throw new ConfigError(`${context}: at least one scope is required.`);
  }
  return result;
}

export function hasScope(scopes: readonly Scope[], scope: Scope): boolean {
  return scopes.includes(scope);
}

export function requireScope(scopes: readonly Scope[], scope: Scope): void {
  if (hasScope(scopes, scope)) return;
  throw new AppError('FORBIDDEN', `This action needs the "${scope}" scope.`, {
    hint: `The current credential has: ${scopes.join(', ') || 'no scopes'}. Ask the connector owner for "${scope}" access.`,
    details: { requiredScope: scope, grantedScopes: scopes },
  });
}

export function formatScopeList(scopes: readonly Scope[]): string {
  return scopes.join(', ');
}
