import type { Scope } from '../scopes.js';

export interface Principal {
  /** Human-readable identity shown in status responses. */
  subject: string;
  scopes: Scope[];
  method: 'stdio' | 'static-token' | 'oauth';
  /** Hash of the presented credential. Used only to bind sessions and confirmations; never returned. */
  credentialId: string;
  clientId?: string;
  clientName?: string;
}

export function publicPrincipal(principal: Principal): {
  subject: string;
  method: Principal['method'];
  scopes: Scope[];
  clientId?: string;
  clientName?: string;
} {
  return {
    subject: principal.subject,
    method: principal.method,
    scopes: [...principal.scopes],
    ...(principal.clientId ? { clientId: principal.clientId } : {}),
    ...(principal.clientName ? { clientName: principal.clientName } : {}),
  };
}

export function localStdioPrincipal(scopes: Scope[]): Principal {
  return {
    subject: 'local-stdio',
    scopes: [...scopes],
    method: 'stdio',
    credentialId: 'stdio:local',
  };
}
