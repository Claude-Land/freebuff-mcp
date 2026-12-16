import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { callTool, connectInMemory, makeHarness, makeTempEnv, type Harness, type InMemoryClient } from './helpers.js';

describe('project management tools', () => {
  let harness: Harness;
  let mem: InMemoryClient;

  beforeEach(async () => {
    harness = await makeHarness();
    mem = await connectInMemory(harness.context, harness.principal);
  });

  afterEach(async () => {
    await mem.close();
    await harness.cleanup();
  });

  it('reports connector capabilities without exposing credentials', async () => {
    const { payload, isError } = await callTool(mem.client, 'freebuff_get_connector_status');
    expect(isError).toBe(false);
    expect(payload.ok).toBe(true);
    const data = payload.data;
    expect(data.connector.name).toBe('freebuff-mcp');
    expect(data.principal.subject).toBe('local-stdio');
    expect(data.principal.scopes).toEqual(['read', 'write', 'run']);
    expect(data.capabilities.projectManagement).toBe(true);
    expect(data.capabilities.cloudProjects).toBe(false);
    expect(data.capabilities.workflows).toBe(false);
    expect(data.capabilities.agentRuns).toBe(true);
    expect(data.workspaces).toHaveLength(1);
    const text = JSON.stringify(data);
    expect(text).not.toContain('credentialId');
    expect(text).not.toContain('confirmationToken');
  });

  it('creates a project, reads it back, and updates metadata without moving the folder', async () => {
    const created = await callTool(mem.client, 'freebuff_create_project', {
      name: 'My Test App',
      description: 'A project created by the test suite.',
    });
    expect(created.isError).toBe(false);
    const project = created.payload.data.project;
    expect(project.projectId).toBe('my-test-app');
    expect(project.name).toBe('My Test App');
    expect(project.archived).toBe(false);
    expect(project.resourceUri).toBe('freebuff://projects/my-test-app');
    expect(created.payload.data.git.available).toBe(true);

    const folder = path.join(harness.temp.workspaceDir, 'my-test-app');
    await expect(fs.stat(path.join(folder, '.git'))).resolves.toBeTruthy();

    const fetched = await callTool(mem.client, 'freebuff_get_project', { projectId: 'my-test-app' });
    expect(fetched.payload.data.project.description).toBe('A project created by the test suite.');
    expect(fetched.payload.data.git.available).toBe(true);

    const updated = await callTool(mem.client, 'freebuff_update_project', {
      projectId: 'my-test-app',
      name: 'Renamed App',
      description: 'Updated description.',
    });
    expect(updated.isError).toBe(false);
    expect(updated.payload.data.project.name).toBe('Renamed App');
    expect(updated.payload.data.project.description).toBe('Updated description.');
    await expect(fs.stat(folder)).resolves.toBeTruthy();
    await expect(fs.stat(path.join(harness.temp.workspaceDir, 'renamed-app'))).rejects.toThrow();

    const cleared = await callTool(mem.client, 'freebuff_update_project', {
      projectId: 'my-test-app',
      description: '',
    });
    expect(cleared.payload.data.project.description).toBe('');
  });

  it('rejects duplicate folders and invalid project input', async () => {
    const first = await callTool(mem.client, 'freebuff_create_project', { name: 'Alpha', initializeGit: false });
    expect(first.isError).toBe(false);
    expect(first.payload.data.git.available).toBe(false);

    const duplicate = await callTool(mem.client, 'freebuff_create_project', { name: 'Alpha' });
    expect(duplicate.isError).toBe(true);
    expect(duplicate.payload.ok).toBe(false);
    expect(duplicate.payload.error.code).toBe('CONFLICT');

    const missingName = await callTool(mem.client, 'freebuff_create_project', {});
    expect(missingName.isError).toBe(true);
    expect(JSON.stringify(missingName.raw.content)).toMatch(/Input validation error/i);

    const badSlug = await callTool(mem.client, 'freebuff_create_project', { name: 'Bad Slug', slug: 'Not A Slug' });
    expect(badSlug.isError).toBe(true);
    expect(JSON.stringify(badSlug.raw.content)).toMatch(/Input validation error/i);

    const emptyUpdate = await callTool(mem.client, 'freebuff_update_project', { projectId: 'alpha' });
    expect(emptyUpdate.isError).toBe(true);
    expect(JSON.stringify(emptyUpdate.raw.content)).toMatch(/Input validation error/i);

    const missing = await callTool(mem.client, 'freebuff_get_project', { projectId: 'does-not-exist' });
    expect(missing.isError).toBe(true);
    expect(missing.payload.error.code).toBe('NOT_FOUND');
  });

  it('paginates projects and validates cursors', async () => {
    for (const name of ['Alpha', 'Beta', 'Gamma']) {
      const result = await callTool(mem.client, 'freebuff_create_project', { name, initializeGit: false });
      expect(result.isError).toBe(false);
    }
    const first = await callTool(mem.client, 'freebuff_list_projects', { limit: 2 });
    expect(first.payload.data.projects.map((item: any) => item.projectId)).toEqual(['alpha', 'beta']);
    expect(first.payload.data.page).toMatchObject({ limit: 2, returned: 2, total: 3, hasMore: true });
    expect(typeof first.payload.data.page.nextCursor).toBe('string');

    const second = await callTool(mem.client, 'freebuff_list_projects', {
      limit: 2,
      cursor: first.payload.data.page.nextCursor,
    });
    expect(second.payload.data.projects.map((item: any) => item.projectId)).toEqual(['gamma']);
    expect(second.payload.data.page.hasMore).toBe(false);
    expect(second.payload.data.page.nextCursor).toBeNull();

    const badCursor = await callTool(mem.client, 'freebuff_list_projects', { cursor: 'not-a-cursor' });
    expect(badCursor.isError).toBe(true);
    expect(badCursor.payload.error.code).toBe('INVALID_CURSOR');

    const badWorkspace = await callTool(mem.client, 'freebuff_list_projects', { workspace: 'nowhere' });
    expect(badWorkspace.isError).toBe(true);
    expect(badWorkspace.payload.error.code).toBe('NOT_FOUND');
  });

  it('discovers folders added to a workspace and drops removed ones', async () => {
    const external = path.join(harness.temp.workspaceDir, 'external-app');
    await fs.mkdir(external);
    await fs.writeFile(path.join(external, 'README.md'), '# External\n');

    const first = await callTool(mem.client, 'freebuff_list_projects');
    expect(first.payload.data.projects.map((item: any) => item.projectId)).toEqual(['external-app']);

    const read = await callTool(mem.client, 'freebuff_read_file', { projectId: 'external-app', path: 'README.md' });
    expect(read.payload.data.content).toBe('# External');

    await fs.rm(external, { recursive: true, force: true });
    const second = await callTool(mem.client, 'freebuff_list_projects');
    expect(second.payload.data.projects).toEqual([]);
  });

  it('requires a matching single-use confirmation to archive and restore', async () => {
    await callTool(mem.client, 'freebuff_create_project', { name: 'Archive Me', initializeGit: false });

    const noToken = await callTool(mem.client, 'freebuff_archive_project', {
      projectId: 'archive-me',
      action: 'archive',
      confirmationToken: 'fbconfirm_not-a-real-token',
    });
    expect(noToken.isError).toBe(true);
    expect(noToken.payload.error.code).toBe('CONFIRMATION_INVALID');

    const ticket = await callTool(mem.client, 'freebuff_request_confirmation', {
      tool: 'freebuff_archive_project',
      projectId: 'archive-me',
      action: 'archive',
    });
    expect(ticket.isError).toBe(false);
    const token = ticket.payload.data.confirmationToken;
    expect(token).toMatch(/^fbconfirm_/);
    expect(ticket.payload.data.summary).toContain('Archive Me');

    const wrongArgs = await callTool(mem.client, 'freebuff_archive_project', {
      projectId: 'archive-me',
      action: 'restore',
      confirmationToken: token,
    });
    expect(wrongArgs.isError).toBe(true);
    expect(wrongArgs.payload.error.code).toBe('CONFIRMATION_INVALID');

    const archived = await callTool(mem.client, 'freebuff_archive_project', {
      projectId: 'archive-me',
      action: 'archive',
      confirmationToken: token,
    });
    expect(archived.isError).toBe(false);
    expect(archived.payload.data.project.archived).toBe(true);
    expect(archived.payload.data.project.archivedAt).toBeTypeOf('string');

    const reused = await callTool(mem.client, 'freebuff_archive_project', {
      projectId: 'archive-me',
      action: 'archive',
      confirmationToken: token,
    });
    expect(reused.isError).toBe(true);
    expect(reused.payload.error.code).toBe('CONFIRMATION_INVALID');

    const hidden = await callTool(mem.client, 'freebuff_list_projects');
    expect(hidden.payload.data.projects).toEqual([]);
    const visible = await callTool(mem.client, 'freebuff_list_projects', { includeArchived: true });
    expect(visible.payload.data.projects).toHaveLength(1);

    const blockedRun = await callTool(mem.client, 'freebuff_start_agent_run', {
      projectId: 'archive-me',
      prompt: 'Do work',
    });
    expect(blockedRun.isError).toBe(true);
    expect(blockedRun.payload.error.code).toBe('PROJECT_ARCHIVED');

    const restoreTicket = await callTool(mem.client, 'freebuff_request_confirmation', {
      tool: 'freebuff_archive_project',
      projectId: 'archive-me',
      action: 'restore',
    });
    const restored = await callTool(mem.client, 'freebuff_archive_project', {
      projectId: 'archive-me',
      action: 'restore',
      confirmationToken: restoreTicket.payload.data.confirmationToken,
    });
    expect(restored.payload.data.project.archived).toBe(false);
    expect(restored.payload.data.project.archivedAt).toBeNull();
  });

  it('shows a useful status when no workspace roots are configured', async () => {
    const temp = await makeTempEnv('fbmcp-empty-');
    const env = {
      FREEBUFF_WORKSPACE_ROOTS: '[]',
      FREEBUFF_STATE_DIR: temp.stateDir,
      FREEBUFF_MCP_LOG_LEVEL: 'error',
    };
    const config = (await import('../src/config.js')).loadConfig(env);
    const context = (await import('../src/context.js')).createContext(config, { logger: (await import('../src/logger.js')).silentLogger });
    const resolved = await context;
    const local = await connectInMemory(resolved, harness.principal);
    try {
      const status = await callTool(local.client, 'freebuff_get_connector_status');
      expect(status.payload.data.capabilities.projectManagement).toBe(false);
      expect(status.payload.data.hints.join(' ')).toContain('FREEBUFF_WORKSPACE_ROOTS');
      const list = await callTool(local.client, 'freebuff_list_projects');
      expect(list.payload.data.projects).toEqual([]);
      const create = await callTool(local.client, 'freebuff_create_project', { name: 'No Root' });
      expect(create.isError).toBe(true);
      expect(create.payload.error.code).toBe('WORKSPACE_NOT_CONFIGURED');
    } finally {
      await local.close();
      await resolved.operations.shutdown();
      await temp.cleanup();
    }
  });
});
