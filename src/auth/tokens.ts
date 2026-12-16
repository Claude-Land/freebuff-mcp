import { createHash } from 'node:crypto';
import type { StaticTokenConfig } from '../config.js';
import type { Principal } from './principal.js';

export function hashToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export class StaticTokenAuthenticator {
  private readonly byHash = new Map<string, { subject: string; scopes: StaticTokenConfig['scopes'] }>();

  constructor(tokens: readonly StaticTokenConfig[]) {
    for (const entry of tokens) {
      this.byHash.set(hashToken(entry.token), { subject: entry.subject, scopes: [...entry.scopes] });
    }
  }

  authenticate(token: string): Principal | undefined {
    if (!token || token.length > 4096) return undefined;
    const hash = hashToken(token);
    const record = this.byHash.get(hash);
    if (!record) return undefined;
    return {
      subject: record.subject,
      scopes: [...record.scopes],
      method: 'static-token',
      credentialId: `static:${hash}`,
    };
  }
}
