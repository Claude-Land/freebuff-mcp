import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ConfirmationService } from '../src/core/confirmations.js';
import { isSensitivePath } from '../src/core/files.js';
import { ConfigError } from '../src/errors.js';
import { loadConfig } from '../src/config.js';
import { createContext } from '../src/context.js';
import { silentLogger } from '../src/logger.js';
import { normalizeRelativePath, slugify } from '../src/path-utils.js';
import { redactSecrets, redactUnknown, safeSummary } from '../src/redact.js';
import { baseEnv, makeTempEnv, successBackend } from './helpers.js';

describe('secret redaction', () => {
  it('redacts common credential shapes', () => {
    const samples = [
      'fb-free-abcdefghijklmnop123456',
      'fbadv_abcdefghijklmnop123456',
      'cb_abcdefghijklmnop123456',
      'sk-abcdefghijklmnop123456',
      'ghp_abcdefghijklmnop123456',
      'AKIAABCDEFGHIJKLMNOP',
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop',
    ];
    for (const sample of samples) {
      const result = redactSecrets(`value=${sample} end`);
      expect(result.text, sample).not.toContain(sample);
      expect(result.text).toContain('[REDACTED]');
      expect(result.count).toBeGreaterThan(0);
    }

    const keyBlock = 'before\n-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----\nafter';
    expect(redactSecrets(keyBlock).text).toBe('before\n[REDACTED]\nafter');

    const header = 'Authorization: Bearer abcdefghijklmnopqrstuvwxyz123456';
    expect(redactSecrets(header).text).not.toContain('abcdefghijklmnopqrstuvwxyz123456');

    const quoted = 'const config = { apiKey: "super-secret-value-12345", password: \'another-secret-67890\' };';
    const quotedResult = redactSecrets(quoted);
    expect(quotedResult.text).not.toContain('super-secret-value-12345');
    expect(quotedResult.text).not.toContain('another-secret-67890');
    expect(quotedResult.count).toBe(2);

    const envLine = 'DATABASE_PASSWORD=supersecretvalue12345\nSTRIPE_SECRET_KEY=sk_live_1234567890abcdef';
    const envResult = redactSecrets(envLine);
    expect(envResult.text).not.toContain('supersecretvalue12345');
    expect(envResult.text).not.toContain('sk_live_1234567890abcdef');

    const urlCreds = 'https://user:pass@example.com/path';
    expect(redactSecrets(urlCreds).text).toBe('https://[REDACTED]@example.com/path');
  });

  it('leaves ordinary code and prose unchanged', () => {
    const safe = [
      'const apiKey = process.env.API_KEY;',
      'function loadToken(token) { return token; }',
      'Hello, this is a normal sentence about Freebuff projects.',
      'import { CodebuffClient } from "@codebuff/sdk";',
    ].join('\n');
    const result = redactSecrets(safe);
    expect(result.count).toBe(0);
    expect(result.text).toBe(safe);
  });

  it('redacts secret-named fields in structured values and builds safe summaries', () => {
    const value = redactUnknown({ name: 'demo', token: 'not-even-a-token-shape', nested: { password: 'hunter2hunter2', note: 'sk-abcdefghijklmnop' } });
    expect(value).toEqual({ name: 'demo', token: '[REDACTED]', nested: { password: '[REDACTED]', note: '[REDACTED]' } });
    const summary = safeSummary('line one\nline two\ttoken=sk-abcdefghijklmnop12345', 80);
    expect(summary).not.toContain('\n');
    expect(summary).not.toContain('sk-abcdefghijklmnop12345');
    expect(summary.length).toBeLessThanOrEqual(80);
  });
});

describe('path and file policy', () => {
  it('normalizes safe paths and rejects traversal or absolute paths', () => {
    expect(normalizeRelativePath('src/index.ts')).toBe('src/index.ts');
    expect(normalizeRelativePath('./src//index.ts')).toBe('src/index.ts');
    expect(normalizeRelativePath('src/../README.md')).toBe('README.md');
    expect(normalizeRelativePath('', { allowEmpty: true })).toBe('');
    for (const bad of ['../secret', 'src/../../secret', '/etc/passwd', 'C:\\Windows\\win.ini', 'a\0b', '.']) {
      expect(() => normalizeRelativePath(bad), bad).toThrow();
    }
  });

  it('creates usable slugs', () => {
    expect(slugify('My Test App')).toBe('my-test-app');
    expect(slugify('Été 2026!')).toBe('ete-2026');
    expect(slugify('***')).toBe('project');
  });

  it('classifies sensitive paths', () => {
    const blocked = [
      '.env',
      'config/.env.local',
      'config/.env.production',
      'keys/private.pem',
      'certs/server.key',
      'cert.p12',
      'secrets.json',
      'config/credentials.json',
      '.npmrc',
      'id_rsa',
      '.ssh/config',
      '.git/config',
      'service-account-prod.json',
    ];
    for (const filePath of blocked) {
      expect(isSensitivePath(filePath), filePath).toBe(true);
    }
    const allowed = ['.env.example', 'config/.env.sample', '.env.template', 'src/index.ts', 'README.md', 'package.json', '.github/workflows/ci.yml'];
    for (const filePath of allowed) {
      expect(isSensitivePath(filePath), filePath).toBe(false);
    }
  });
});

describe('configuration validation', () => {
  const temps: Array<{ cleanup(): Promise<void> }> = [];
  afterAll(async () => {
    for (const temp of temps) await temp.cleanup();
  });

  async function tempWithEnv(): Promise<{ temp: Awaited<ReturnType<typeof makeTempEnv>> }> {
    const temp = await makeTempEnv('fbmcp-config-');
    temps.push(temp);
    return { temp };
  }

  it('rejects HTTP without any authentication', async () => {
    const { temp } = await tempWithEnv();
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_MCP_TRANSPORT: 'http' }))).toThrow(ConfigError);
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_MCP_TRANSPORT: 'http' }))).toThrow(/needs authentication/i);
  });

  it('rejects OAuth without a public URL, weak passwords, and non-HTTPS public URLs', async () => {
    const { temp } = await tempWithEnv();
    const base = { FREEBUFF_MCP_PUBLIC_URL: 'https://mcp.example.com', FREEBUFF_MCP_OAUTH_PASSWORD: 'long-enough-password-123' };
    expect(() => loadConfig(baseEnv(temp, { ...base, FREEBUFF_MCP_PUBLIC_URL: undefined }))).toThrow(/FREEBUFF_MCP_PUBLIC_URL is required/);
    expect(() => loadConfig(baseEnv(temp, { ...base, FREEBUFF_MCP_OAUTH_PASSWORD: 'short' }))).toThrow(/at least 12 characters/);
    expect(() => loadConfig(baseEnv(temp, { ...base, FREEBUFF_MCP_PUBLIC_URL: 'http://mcp.example.com' }))).toThrow(/must use https/);
    expect(() => loadConfig(baseEnv(temp, { ...base, FREEBUFF_MCP_PUBLIC_URL: 'https://mcp.example.com/some/path' }))).toThrow(/without a path/);
    const config = loadConfig(baseEnv(temp, base));
    expect(config.oauth?.scopes).toEqual(['read', 'write', 'run']);
    expect(config.publicUrl).toBe('https://mcp.example.com');
  });

  it('validates static bearer tokens and supports a token file', async () => {
    const { temp } = await tempWithEnv();
    const http = { FREEBUFF_MCP_TRANSPORT: 'http' };
    const weak = JSON.stringify([{ token: 'short', subject: 'client', scopes: ['read'] }]);
    expect(() => loadConfig(baseEnv(temp, { ...http, FREEBUFF_MCP_AUTH_TOKENS: weak }))).toThrow(/at least 32 characters/);

    const validToken = 't'.repeat(40);
    const badScope = JSON.stringify([{ token: validToken, subject: 'client', scopes: ['admin'] }]);
    expect(() => loadConfig(baseEnv(temp, { ...http, FREEBUFF_MCP_AUTH_TOKENS: badScope }))).toThrow(/unknown scope/);

    const badSubject = JSON.stringify([{ token: validToken, subject: 'bad subject!', scopes: ['read'] }]);
    expect(() => loadConfig(baseEnv(temp, { ...http, FREEBUFF_MCP_AUTH_TOKENS: badSubject }))).toThrow(/subject/);

    const duplicate = JSON.stringify([
      { token: validToken, subject: 'one', scopes: ['read'] },
      { token: validToken, subject: 'two', scopes: ['read'] },
    ]);
    expect(() => loadConfig(baseEnv(temp, { ...http, FREEBUFF_MCP_AUTH_TOKENS: duplicate }))).toThrow(/unique/);

    const tokenFile = path.join(temp.dir, 'tokens.json');
    await fs.writeFile(tokenFile, JSON.stringify([{ token: validToken, subject: 'file-client', scopes: ['read', 'run'] }]));
    const config = loadConfig(baseEnv(temp, { ...http, FREEBUFF_MCP_AUTH_TOKENS_FILE: tokenFile }));
    expect(config.staticTokens).toHaveLength(1);
    expect(config.staticTokens[0]).toMatchObject({ subject: 'file-client', scopes: ['read', 'run'] });
  });

  it('validates workspace roots and numeric limits', async () => {
    const { temp } = await tempWithEnv();
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_WORKSPACE_ROOTS: JSON.stringify(['relative/path']) }))).toThrow(/absolute path/);
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_WORKSPACE_ROOTS: JSON.stringify([path.join(temp.dir, 'missing')]) }))).toThrow(/does not exist/);
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_WORKSPACE_ROOTS: '{"not":"an array"}' }))).toThrow(/JSON array/);
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_AGENT_MAX_STEPS: '0' }))).toThrow(/between 1 and 100/);
    expect(() => loadConfig(baseEnv(temp, { FREEBUFF_MCP_TRANSPORT: 'websocket' }))).toThrow(/stdio.*http/);
    const config = loadConfig(baseEnv(temp));
    expect(config.transport).toBe('stdio');
    expect(config.workspaceRoots).toHaveLength(1);
    expect(config.workspaceRoots[0]!.path).toBe(await fs.realpath(temp.workspaceDir));
    expect(config.agent.apiKey).toBeUndefined();
  });

  it('removes connector secrets from process.env once the context is created', async () => {
    const { temp } = await tempWithEnv();
    const names = ['CODEBUFF_API_KEY', 'FREEBUFF_MCP_AUTH_TOKENS', 'FREEBUFF_MCP_AUTH_TOKENS_FILE', 'FREEBUFF_MCP_OAUTH_PASSWORD'] as const;
    const saved = names.map((name) => process.env[name]);
    const apiKey = `cb_${'k'.repeat(36)}`;
    const password = 'long-enough-password-123';
    const token = 't'.repeat(40);
    for (const name of names) process.env[name] = 'leftover-secret-value';
    try {
      const config = loadConfig(baseEnv(temp, {
        CODEBUFF_API_KEY: apiKey,
        FREEBUFF_MCP_PUBLIC_URL: 'https://mcp.example.com',
        FREEBUFF_MCP_OAUTH_PASSWORD: password,
        FREEBUFF_MCP_AUTH_TOKENS: JSON.stringify([{ token, subject: 'client', scopes: ['read'] }]),
      }));
      const context = await createContext(config, { backend: successBackend(), logger: silentLogger });
      await context.operations.shutdown();
      for (const name of names) expect(process.env[name], `${name} should be scrubbed`).toBeUndefined();
      expect(config.agent.apiKey).toBe(apiKey);
      expect(config.oauth?.password).toBe(password);
      expect(config.staticTokens[0]?.token).toBe(token);
    } finally {
      for (const [index, name] of names.entries()) {
        const value = saved[index];
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });
});

describe('confirmation tokens', () => {
  it('binds tokens to credential, tool and exact arguments, and expires them', async () => {
    const service = new ConfirmationService(60_000);
    const principal = { credentialId: 'cred-1', subject: 'owner' };
    const args = { projectId: 'demo', action: 'archive' };
    const ticket = service.request(principal, 'freebuff_archive_project', args, 'Archive demo');
    expect(ticket.confirmationToken).toMatch(/^fbconfirm_/);
    expect(ticket.expiresInSeconds).toBe(60);

    expect(() => service.consume({ credentialId: 'cred-2', subject: 'other' }, 'freebuff_archive_project', args, ticket.confirmationToken)).toThrow(/does not match|not valid|expired/i);
    expect(() => service.consume(principal, 'freebuff_archive_project', { projectId: 'other', action: 'archive' }, ticket.confirmationToken)).toThrow();
    expect(() => service.consume(principal, 'freebuff_archive_project', { projectId: 'demo', action: 'restore' }, ticket.confirmationToken)).toThrow();

    // Mismatched attempts must not burn the token for the correct action.
    service.consume(principal, 'freebuff_archive_project', args, ticket.confirmationToken);
    expect(() => service.consume(principal, 'freebuff_archive_project', args, ticket.confirmationToken)).toThrow();

    const shortLived = new ConfirmationService(15);
    const expiring = shortLived.request(principal, 'freebuff_archive_project', args, 'Archive demo');
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(() => shortLived.consume(principal, 'freebuff_archive_project', args, expiring.confirmationToken)).toThrow();
  });

  it('caps pending confirmation tokens and evicts the oldest when full', () => {
    const service = new ConfirmationService(60_000, 2);
    const principal = { credentialId: 'cred-1', subject: 'owner' };
    const args = { projectId: 'demo', action: 'archive' };
    const first = service.request(principal, 'freebuff_archive_project', args, 'one');
    const second = service.request(principal, 'freebuff_archive_project', args, 'two');
    const third = service.request(principal, 'freebuff_archive_project', args, 'three');
    expect(() => service.consume(principal, 'freebuff_archive_project', args, first.confirmationToken)).toThrow();
    service.consume(principal, 'freebuff_archive_project', args, second.confirmationToken);
    service.consume(principal, 'freebuff_archive_project', args, third.confirmationToken);
  });
});
