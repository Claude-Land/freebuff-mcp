import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { callTool, connectInMemory, makeHarness, runGit, type Harness, type InMemoryClient } from './helpers.js';

const SECRET = 'sk-abcdefghijklmnopqrstuvwxyz123456';

describe('project inspection tools', () => {
  let harness: Harness;
  let mem: InMemoryClient;
  let projectDir: string;

  beforeEach(async () => {
    harness = await makeHarness();
    mem = await connectInMemory(harness.context, harness.principal);

    const created = await callTool(mem.client, 'freebuff_create_project', { name: 'Demo', initializeGit: true });
    expect(created.isError).toBe(false);
    projectDir = (await harness.context.projects.resolve('demo')).absolutePath;

    await fs.mkdir(path.join(projectDir, 'src'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'nested', 'a', 'b'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'ignored-dir'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'node_modules', 'pkg'), { recursive: true });
    await fs.mkdir(path.join(projectDir, 'dist'), { recursive: true });

    await fs.writeFile(path.join(projectDir, 'README.md'), '# Demo\n\nHello from the readme.\n');
    await fs.writeFile(path.join(projectDir, 'notes.txt'), 'Hello World\nhello again\nHELLO NOW\n');
    await fs.writeFile(path.join(projectDir, 'empty.txt'), '');
    await fs.writeFile(path.join(projectDir, 'src', 'index.ts'), `export const safe = "hello";\nconst apiKey = "${SECRET}";\n`);
    await fs.writeFile(path.join(projectDir, 'nested', 'a', 'b', 'deep.txt'), 'deep content\n');
    await fs.writeFile(path.join(projectDir, '.env'), 'SECRET_IN_ENV=super-secret-value-12345\n');
    await fs.writeFile(path.join(projectDir, '.env.example'), 'API_TOKEN=replace_this_example_value\n');
    await fs.writeFile(path.join(projectDir, 'private.pem'), '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n');
    await fs.writeFile(path.join(projectDir, 'binary.bin'), Buffer.from([0, 1, 2, 3, 0xff]));
    await fs.writeFile(path.join(projectDir, 'invalid-utf8.bin'), Buffer.from([0xff, 0xfe, 0xfd]));
    await fs.writeFile(path.join(projectDir, 'large.txt'), 'x'.repeat(300_000));
    await fs.writeFile(path.join(projectDir, '.freebuffignore'), 'ignored-dir/\nsecret-notes.txt\n');
    await fs.writeFile(path.join(projectDir, 'ignored-dir', 'x.txt'), 'ignoredmarker\n');
    await fs.writeFile(path.join(projectDir, 'secret-notes.txt'), 'ignoredmarker\n');
    await fs.writeFile(path.join(projectDir, 'node_modules', 'pkg', 'index.js'), 'pkgmarker\n');
    await fs.writeFile(path.join(projectDir, 'dist', 'bundle.js'), 'pkgmarker\n');

    const outside = path.join(harness.temp.dir, 'outside.txt');
    await fs.writeFile(outside, 'outside secret content\n');
    await fs.symlink(outside, path.join(projectDir, 'linked-outside.txt'));
    await fs.symlink(path.join(projectDir, 'notes.txt'), path.join(projectDir, 'linked-inside.txt'));

    await runGit(projectDir, ['symbolic-ref', 'HEAD', 'refs/heads/main']);
    await runGit(projectDir, ['add', 'README.md', 'notes.txt', 'src/index.ts', 'nested/a/b/deep.txt']);
    await runGit(projectDir, ['commit', '-q', '-m', 'Initial commit']);
  });

  afterEach(async () => {
    await mem.close();
    await harness.cleanup();
  });

  it('builds a filtered, paginated tree with configurable depth', async () => {
    const tree = await callTool(mem.client, 'freebuff_get_project_tree', { projectId: 'demo', depth: 2 });
    expect(tree.isError).toBe(false);
    const data = tree.payload.data;
    const paths = data.entries.map((entry: any) => entry.path);
    expect(paths).toContain('src');
    expect(paths).toContain('src/index.ts');
    expect(paths).toContain('nested/a');
    expect(paths).not.toContain('nested/a/b');
    expect(paths).not.toContain('nested/a/b/deep.txt');
    expect(paths).not.toContain('node_modules');
    expect(paths).not.toContain('dist');
    expect(paths).not.toContain('.env');
    expect(paths).not.toContain('private.pem');
    expect(paths).toContain('binary.bin');
    expect(paths).not.toContain('ignored-dir');
    expect(paths).not.toContain('secret-notes.txt');
    expect(paths).not.toContain('linked-outside.txt');
    expect(paths).not.toContain('linked-inside.txt');
    expect(paths).toContain('.env.example');
    expect(paths).toContain('README.md');
    expect(data.entries.find((entry: any) => entry.path === 'src')).toMatchObject({ type: 'directory', depth: 1 });

    const deep = await callTool(mem.client, 'freebuff_get_project_tree', { projectId: 'demo', depth: 4, path: 'nested' });
    expect(deep.payload.data.entries.map((entry: any) => entry.path)).toContain('nested/a/b/deep.txt');

    const firstPage = await callTool(mem.client, 'freebuff_get_project_tree', { projectId: 'demo', depth: 1, limit: 4 });
    expect(firstPage.payload.data.entries).toHaveLength(4);
    expect(firstPage.payload.data.page.hasMore).toBe(true);
    const secondPage = await callTool(mem.client, 'freebuff_get_project_tree', {
      projectId: 'demo',
      depth: 1,
      limit: 4,
      cursor: firstPage.payload.data.page.nextCursor,
    });
    const firstPaths = firstPage.payload.data.entries.map((entry: any) => entry.path);
    const secondPaths = secondPage.payload.data.entries.map((entry: any) => entry.path);
    expect(secondPaths.some((entryPath: string) => firstPaths.includes(entryPath))).toBe(false);
    expect(secondPaths.length).toBeGreaterThan(0);

    const badPath = await callTool(mem.client, 'freebuff_get_project_tree', { projectId: 'demo', path: '../' });
    expect(badPath.isError).toBe(true);
    expect(badPath.payload.error.code).toBe('VALIDATION_ERROR');
  });

  it('reads line ranges and redacts obvious secrets', async () => {
    const partial = await callTool(mem.client, 'freebuff_read_file', {
      projectId: 'demo',
      path: 'notes.txt',
      startLine: 2,
      lineCount: 2,
    });
    expect(partial.isError).toBe(false);
    expect(partial.payload.data).toMatchObject({
      content: 'hello again\nHELLO NOW',
      startLine: 2,
      endLine: 3,
      totalLines: 3,
      lineCount: 2,
      truncated: false,
      redactions: 0,
    });
    expect(partial.payload.data.uri).toBe('freebuff://projects/demo/files/notes.txt');

    const firstLine = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: 'notes.txt', lineCount: 1 });
    expect(firstLine.payload.data).toMatchObject({ content: 'Hello World', truncated: true, endLine: 1 });

    const secretFile = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: 'src/index.ts' });
    expect(secretFile.payload.data.content).toContain('export const safe = "hello";');
    expect(secretFile.payload.data.content).toContain('[REDACTED]');
    expect(secretFile.payload.data.content).not.toContain(SECRET);
    expect(secretFile.payload.data.redactions).toBeGreaterThan(0);

    const template = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: '.env.example' });
    expect(template.isError).toBe(false);
    expect(template.payload.data.path).toBe('.env.example');

    const empty = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: 'empty.txt' });
    expect(empty.payload.data).toMatchObject({ content: '', totalLines: 0, lineCount: 0, truncated: false });

    const beyond = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: 'notes.txt', startLine: 99 });
    expect(beyond.payload.data).toMatchObject({ content: '', lineCount: 0, truncated: false });

    const tooMany = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: 'notes.txt', lineCount: 501 });
    expect(tooMany.isError).toBe(true);
    expect(tooMany.payload.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks sensitive files, ignore paths, symlinks, traversal, binaries, and oversized files', async () => {
    const cases: Array<[string, string]> = [
      ['.env', 'FILE_BLOCKED'],
      ['.git/HEAD', 'FILE_BLOCKED'],
      ['private.pem', 'FILE_BLOCKED'],
      ['ignored-dir/x.txt', 'FILE_BLOCKED'],
      ['secret-notes.txt', 'FILE_BLOCKED'],
      ['linked-outside.txt', 'FILE_BLOCKED'],
      ['linked-inside.txt', 'FILE_BLOCKED'],
      ['../outside.txt', 'VALIDATION_ERROR'],
      ['/etc/passwd', 'VALIDATION_ERROR'],
      ['src/../../outside.txt', 'VALIDATION_ERROR'],
      ['binary.bin', 'BINARY_FILE'],
      ['invalid-utf8.bin', 'BINARY_FILE'],
      ['large.txt', 'FILE_TOO_LARGE'],
      ['src', 'VALIDATION_ERROR'],
      ['missing.txt', 'NOT_FOUND'],
    ];
    for (const [filePath, expectedCode] of cases) {
      const result = await callTool(mem.client, 'freebuff_read_file', { projectId: 'demo', path: filePath });
      expect(result.isError, `expected ${filePath} to fail`).toBe(true);
      expect(result.payload.error.code, `unexpected code for ${filePath}`).toBe(expectedCode);
    }
  });

  it('searches allowed text files with pagination and redacted previews', async () => {
    const all = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query: 'hello', limit: 50 });
    expect(all.isError).toBe(false);
    const matches = all.payload.data.matches;
    expect(matches.map((match: any) => `${match.path}:${match.line}`)).toEqual([
      'README.md:3',
      'notes.txt:1',
      'notes.txt:2',
      'notes.txt:3',
      'src/index.ts:1',
    ]);

    const first = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query: 'hello', limit: 2 });
    expect(first.payload.data.matches).toHaveLength(2);
    expect(first.payload.data.page).toMatchObject({ hasMore: true, total: 5 });
    const second = await callTool(mem.client, 'freebuff_search_project', {
      projectId: 'demo',
      query: 'hello',
      limit: 2,
      cursor: first.payload.data.page.nextCursor,
    });
    expect(second.payload.data.matches).toHaveLength(2);
    expect(second.payload.data.matches[0].path).toBe('notes.txt');

    const sensitiveCase = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query: 'hello', caseSensitive: true });
    expect(sensitiveCase.payload.data.matches.map((match: any) => `${match.path}:${match.line}`)).toEqual([
      'notes.txt:2',
      'src/index.ts:1',
    ]);

    const secretSearch = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query: SECRET });
    expect(secretSearch.payload.data.matches).toHaveLength(1);
    expect(secretSearch.payload.data.matches[0].path).toBe('src/index.ts');
    expect(secretSearch.payload.data.matches[0].preview).toContain('[REDACTED]');
    expect(secretSearch.payload.data.matches[0].preview).not.toContain(SECRET);

    const scoped = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', path: 'src', query: 'const' });
    expect(scoped.payload.data.matches.map((match: any) => `${match.path}:${match.line}`)).toEqual(['src/index.ts:1', 'src/index.ts:2']);

    for (const query of ['SECRET_IN_ENV', 'ignoredmarker', 'pkgmarker', 'outside secret content']) {
      const skipped = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query });
      expect(skipped.payload.data.matches, `query ${query} should not match blocked files`).toEqual([]);
    }

    const blank = await callTool(mem.client, 'freebuff_search_project', { projectId: 'demo', query: '   ' });
    expect(blank.isError).toBe(true);
    expect(blank.payload.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns Git status, recent commits, and paginated history', async () => {
    await fs.writeFile(path.join(projectDir, 'notes.txt'), 'Hello World\nhello again\nHELLO NOW\nchanged\n');
    const project = await callTool(mem.client, 'freebuff_get_project', { projectId: 'demo' });
    expect(project.payload.data.git.available).toBe(true);
    expect(project.payload.data.git.branch).toBe('main');
    expect(project.payload.data.git.clean).toBe(false);
    expect(project.payload.data.git.changes).toContainEqual({ status: 'worktree:M', path: 'notes.txt' });
    expect(project.payload.data.git.changes).toContainEqual({ status: 'untracked', path: '.env.example' });
    expect(project.payload.data.git.changes.map((change: any) => change.path)).not.toContain('.env');
    expect(project.payload.data.git.changes.map((change: any) => change.path)).not.toContain('private.pem');
    expect(project.payload.data.git.changes.map((change: any) => change.path)).not.toContain('ignored-dir/');
    expect(project.payload.data.git.changes.map((change: any) => change.path)).not.toContain('node_modules/');
    expect(project.payload.data.git.hiddenChangesOmitted).toBe(true);
    expect(project.payload.data.git.counts.changed).toBeGreaterThan(1);
    expect(project.payload.data.git.lastCommit).toMatchObject({ author: 'Test Author', subject: 'Initial commit' });

    await runGit(projectDir, ['add', 'notes.txt']);
    await runGit(projectDir, ['commit', '-q', '-m', 'Second commit']);
    await fs.writeFile(path.join(projectDir, 'README.md'), '# Demo\nUpdated\n');
    await runGit(projectDir, ['add', 'README.md']);
    await runGit(projectDir, ['commit', '-q', '-m', 'Third commit']);

    const pageOne = await callTool(mem.client, 'freebuff_get_project_history', { projectId: 'demo', limit: 2 });
    expect(pageOne.isError).toBe(false);
    expect(pageOne.payload.data.commits.map((commit: any) => commit.subject)).toEqual(['Third commit', 'Second commit']);
    expect(pageOne.payload.data.commits[0].hash).toMatch(/^[0-9a-f]{40}$/);
    expect(pageOne.payload.data.page.hasMore).toBe(true);
    const pageTwo = await callTool(mem.client, 'freebuff_get_project_history', {
      projectId: 'demo',
      limit: 2,
      cursor: pageOne.payload.data.page.nextCursor,
    });
    expect(pageTwo.payload.data.commits.map((commit: any) => commit.subject)).toEqual(['Initial commit']);
    expect(pageTwo.payload.data.page.hasMore).toBe(false);
  });

  it('reports Git as unavailable for a non-repository project', async () => {
    await callTool(mem.client, 'freebuff_create_project', { name: 'Plain', initializeGit: false });
    const project = await callTool(mem.client, 'freebuff_get_project', { projectId: 'plain' });
    expect(project.payload.data.git).toMatchObject({ available: false });
    const history = await callTool(mem.client, 'freebuff_get_project_history', { projectId: 'plain' });
    expect(history.isError).toBe(true);
    expect(history.payload.error.code).toBe('GIT_UNAVAILABLE');
  });

  it('serves resources for connector status, projects, and files', async () => {
    const listed = await mem.client.listResources();
    const uris = listed.resources.map((resource) => resource.uri);
    expect(uris).toContain('freebuff://connector/status');
    expect(uris).toContain('freebuff://projects/demo');

    const status = await mem.client.readResource({ uri: 'freebuff://connector/status' });
    const statusData = JSON.parse(status.contents[0]!.text as string);
    expect(statusData.connector.name).toBe('freebuff-mcp');

    const project = await mem.client.readResource({ uri: 'freebuff://projects/demo' });
    const projectData = JSON.parse(project.contents[0]!.text as string);
    expect(projectData.project.projectId).toBe('demo');
    expect(projectData.git.available).toBe(true);

    const file = await mem.client.readResource({ uri: 'freebuff://projects/demo/files/notes.txt' });
    expect(file.contents[0]!.text).toContain('Hello World');

    const nested = await mem.client.readResource({ uri: 'freebuff://projects/demo/files/src/index.ts' });
    expect(nested.contents[0]!.text).toContain('export const safe');
    expect(nested.contents[0]!.text).not.toContain(SECRET);

    await expect(mem.client.readResource({ uri: 'freebuff://projects/demo/files/.env' })).rejects.toThrow();
  });
});
