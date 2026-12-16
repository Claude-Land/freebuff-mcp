import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { ALL_TOOL_NAMES, callTool, makeTempEnv, type TempEnv } from './helpers.js';

const ENTRY = path.resolve('dist/index.js');

function childEnv(temp: TempEnv, extra: Record<string, string> = {}): Record<string, string> {
  const env: Record<string, string> = {};
  for (const key of ['PATH', 'HOME', 'USER', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'PATHEXT', 'COMSPEC']) {
    const value = process.env[key];
    if (value !== undefined) env[key] = value;
  }
  env.FREEBUFF_WORKSPACE_ROOTS = JSON.stringify([temp.workspaceDir]);
  env.FREEBUFF_STATE_DIR = temp.stateDir;
  env.FREEBUFF_MCP_LOG_LEVEL = 'error';
  for (const [key, value] of Object.entries(extra)) env[key] = value;
  return env;
}

async function spawnClient(temp: TempEnv, extra: Record<string, string> = {}): Promise<{ client: Client; stderr: () => string; close: () => Promise<void> }> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [ENTRY, 'stdio'],
    cwd: process.cwd(),
    env: childEnv(temp, extra),
    stderr: 'pipe',
  });
  let stderrText = '';
  transport.stderr?.on('data', (chunk: Buffer | string) => {
    stderrText += chunk.toString();
  });
  const client = new Client({ name: 'stdio-compat-test', version: '1.0.0' });
  await client.connect(transport);
  return {
    client,
    stderr: () => stderrText,
    close: async () => {
      await client.close().catch(() => undefined);
    },
  };
}

describe('stdio transport with the official MCP SDK client', () => {
  const temps: TempEnv[] = [];

  afterEach(async () => {
    for (const temp of temps.splice(0)) await temp.cleanup();
  });

  it('prints help and version without starting a server', () => {
    const help = execFileSync(process.execPath, [ENTRY, '--help'], { encoding: 'utf8' });
    expect(help).toContain('freebuff-mcp');
    expect(help).toContain('Usage:');
    const version = execFileSync(process.execPath, [ENTRY, '--version'], { encoding: 'utf8' });
    expect(version.trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('initializes, discovers tools, and reports resource capabilities', async () => {
    const temp = await makeTempEnv('fbmcp-stdio-');
    temps.push(temp);
    const session = await spawnClient(temp);
    try {
      expect(session.client.getServerVersion()).toMatchObject({ name: 'freebuff-mcp', version: '1.0.0' });
      expect(session.client.getInstructions()).toContain('freebuff_list_projects');
      expect(session.client.getServerCapabilities()).toHaveProperty('tools');
      expect(session.client.getServerCapabilities()).toHaveProperty('resources');

      const tools = await session.client.listTools();
      expect(tools.tools.map((tool) => tool.name).sort()).toEqual([...ALL_TOOL_NAMES].sort());
      const byName = new Map(tools.tools.map((tool) => [tool.name, tool]));
      expect(byName.get('freebuff_get_connector_status')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('freebuff_list_projects')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('freebuff_read_file')?.annotations?.readOnlyHint).toBe(true);
      expect(byName.get('freebuff_archive_project')?.annotations?.readOnlyHint).toBe(false);
      expect(byName.get('freebuff_archive_project')?.annotations?.destructiveHint).toBe(true);
      expect(byName.get('freebuff_start_agent_run')?.annotations?.readOnlyHint).toBe(false);
      expect(byName.get('freebuff_start_agent_run')?.annotations?.openWorldHint).toBe(true);
      expect(byName.get('freebuff_create_project')?.inputSchema.required).toContain('name');
      expect(byName.get('freebuff_read_file')?.inputSchema.required).toEqual(['projectId', 'path']);
      expect(byName.get('freebuff_start_agent_run')?.description).toContain('asynchronous');

      const status = await callTool(session.client, 'freebuff_get_connector_status');
      expect(status.payload.data.connector.transport).toBe('stdio');
      expect(status.payload.data.principal).toMatchObject({ subject: 'local-stdio', method: 'stdio' });
      expect(status.payload.data.capabilities.agentRuns).toBe(false);
      expect(session.stderr()).not.toContain('Fatal error');
    } finally {
      await session.close();
    }
  });

  it('keeps projects across a client disconnect and reconnect', async () => {
    const temp = await makeTempEnv('fbmcp-reconnect-');
    temps.push(temp);
    const first = await spawnClient(temp);
    const created = await callTool(first.client, 'freebuff_create_project', {
      name: 'Persistent App',
      description: 'Survives reconnect.',
      initializeGit: false,
    });
    expect(created.isError).toBe(false);
    expect(created.payload.data.project.projectId).toBe('persistent-app');
    await first.close();

    const second = await spawnClient(temp);
    try {
      const listed = await callTool(second.client, 'freebuff_list_projects');
      expect(listed.payload.data.projects.map((project: any) => project.projectId)).toEqual(['persistent-app']);
      expect(listed.payload.data.projects[0].description).toBe('Survives reconnect.');
      const status = await callTool(second.client, 'freebuff_get_connector_status');
      expect(status.payload.data.agent.activeOperations).toBe(0);
    } finally {
      await second.close();
    }
  });

  it('enforces scopes granted to the stdio process', async () => {
    const temp = await makeTempEnv('fbmcp-readonly-');
    temps.push(temp);
    const session = await spawnClient(temp, { FREEBUFF_MCP_SCOPES: 'read' });
    try {
      const status = await callTool(session.client, 'freebuff_get_connector_status');
      expect(status.payload.data.principal.scopes).toEqual(['read']);

      const listed = await callTool(session.client, 'freebuff_list_projects');
      expect(listed.isError).toBe(false);

      const created = await callTool(session.client, 'freebuff_create_project', { name: 'Blocked' });
      expect(created.isError).toBe(true);
      expect(created.payload.error.code).toBe('FORBIDDEN');
      expect(created.payload.error.details.requiredScope).toBe('write');

      const started = await callTool(session.client, 'freebuff_start_agent_run', { projectId: 'anything', prompt: 'Work' });
      expect(started.isError).toBe(true);
      expect(started.payload.error.code).toBe('FORBIDDEN');
      expect(started.payload.error.details.requiredScope).toBe('run');
    } finally {
      await session.close();
    }
  });

  it('rejects invalid parameters through the real MCP protocol', async () => {
    const temp = await makeTempEnv('fbmcp-invalid-');
    temps.push(temp);
    const session = await spawnClient(temp);
    try {
      for (const [name, args] of [
        ['freebuff_read_file', { projectId: 'demo', path: 'a.txt', lineCount: 0 }],
        ['freebuff_list_projects', { unknownField: true }],
        ['freebuff_create_project', { name: 'x', extra: 1 }],
      ] as Array<[string, Record<string, unknown>]>) {
        const result = await callTool(session.client, name, args);
        expect(result.isError, name).toBe(true);
        expect(JSON.stringify(result.raw.content), name).toMatch(/Input validation error/i);
      }
    } finally {
      await session.close();
    }
  });
});
