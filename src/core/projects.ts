import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Config, WorkspaceRoot } from '../config.js';
import { JsonFileQueue, readJsonFile, writeJsonAtomic } from '../atomic-json.js';
import { AppError } from '../errors.js';
import { compareNames, isInside, resolveNewChild, SLUG_PATTERN, slugify } from '../path-utils.js';
import { redactSecrets, safeSummary } from '../redact.js';

const execFileAsync = promisify(execFile);

export interface ProjectRecord {
  id: string;
  rootId: string;
  dirName: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  archivedAt?: string;
}

interface RegistryFile {
  version: 1;
  projects: Record<string, ProjectRecord>;
}

export interface ProjectSummary {
  projectId: string;
  name: string;
  description: string;
  workspace: { id: string; name: string };
  archived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDetails extends ProjectSummary {
  hasAgentsMd: boolean;
  hasClaudeMd: boolean;
  hasFreebuffIgnore: boolean;
  resourceUri: string;
}

export interface ResolvedProject {
  record: ProjectRecord;
  root: WorkspaceRoot;
  absolutePath: string;
  summary: ProjectSummary;
}

function emptyRegistry(): RegistryFile {
  return { version: 1, projects: {} };
}

function cloneRecord(record: ProjectRecord): ProjectRecord {
  return { ...record };
}

function toSummary(record: ProjectRecord, root: WorkspaceRoot): ProjectSummary {
  return {
    projectId: record.id,
    name: record.name,
    description: record.description,
    workspace: { id: root.id, name: root.name },
    archived: Boolean(record.archivedAt),
    archivedAt: record.archivedAt ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function validDirName(name: string): boolean {
  return name.length > 0 && name.length <= 120 && name !== '.' && name !== '..' && !name.includes('/') && !name.includes('\\') && !name.includes('\0') && !name.startsWith('.');
}

export class ProjectService {
  private readonly registryPath: string;
  private readonly queue = new JsonFileQueue();
  private registry: RegistryFile | undefined;

  constructor(private readonly config: Config) {
    this.registryPath = path.join(config.stateDir, 'projects.json');
  }

  private rootById(rootId: string): WorkspaceRoot | undefined {
    return this.config.workspaceRoots.find((root) => root.id === rootId);
  }

  private allocateId(projects: Record<string, ProjectRecord>, desired: string, rootId: string, dirName: string): string {
    const existing = Object.values(projects).find((p) => p.rootId === rootId && p.dirName === dirName);
    if (existing) return existing.id;
    const base = slugify(desired);
    let candidate = base;
    let suffix = 2;
    while (projects[candidate]) {
      const tail = `-${suffix}`;
      candidate = `${base.slice(0, 48 - tail.length)}${tail}`;
      suffix += 1;
    }
    return candidate;
  }

  private async loadAndReconcile(): Promise<{ registry: RegistryFile; changed: boolean }> {
    if (!this.registry) {
      const loaded = await readJsonFile<RegistryFile>(this.registryPath, emptyRegistry);
      if (!loaded || loaded.version !== 1 || typeof loaded.projects !== 'object' || loaded.projects === null) {
        throw new AppError('INTERNAL_ERROR', 'Project registry has an unsupported format.', {
          hint: 'Check FREEBUFF_STATE_DIR/projects.json.',
        });
      }
      this.registry = loaded;
    }
    const registry = this.registry;
    let changed = false;

    for (const [id, record] of Object.entries(registry.projects)) {
      const root = this.rootById(record.rootId);
      if (!root || !validDirName(record.dirName)) {
        delete registry.projects[id];
        changed = true;
        continue;
      }
      const candidate = path.join(root.path, record.dirName);
      if (!isInside(root.path, candidate) || path.dirname(candidate) !== root.path) {
        delete registry.projects[id];
        changed = true;
        continue;
      }
      try {
        const stat = await fs.lstat(candidate);
        if (!stat.isDirectory() || stat.isSymbolicLink()) {
          delete registry.projects[id];
          changed = true;
        }
      } catch {
        delete registry.projects[id];
        changed = true;
      }
    }

    for (const root of this.config.workspaceRoots) {
      let entries: import('node:fs').Dirent[];
      try {
        entries = await fs.readdir(root.path, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || !validDirName(entry.name)) continue;
        const known = Object.values(registry.projects).find((p) => p.rootId === root.id && p.dirName === entry.name);
        if (known) continue;
        const id = this.allocateId(registry.projects, entry.name, root.id, entry.name);
        let createdAt = new Date().toISOString();
        try {
          const stat = await fs.stat(path.join(root.path, entry.name));
          createdAt = new Date(stat.birthtimeMs || stat.ctimeMs).toISOString();
        } catch {
          // Keep the current time as a fallback.
        }
        registry.projects[id] = {
          id,
          rootId: root.id,
          dirName: entry.name,
          name: entry.name,
          description: '',
          createdAt,
          updatedAt: createdAt,
        };
        changed = true;
      }
    }

    return { registry, changed };
  }

  private async persist(registry: RegistryFile): Promise<void> {
    await writeJsonAtomic(this.registryPath, registry);
  }

  private async withRegistry<T>(task: (registry: RegistryFile) => Promise<T>): Promise<T> {
    return this.queue.run(async () => {
      const { registry, changed } = await this.loadAndReconcile();
      const result = await task(registry);
      if (changed) await this.persist(registry);
      return result;
    });
  }

  private async resolveUnlocked(registry: RegistryFile, projectId: string): Promise<ResolvedProject> {
    const record = registry.projects[projectId];
    if (!record) {
      throw new AppError('NOT_FOUND', `Project not found: ${projectId}`, {
        hint: 'Call freebuff_list_projects to see project IDs available to this connector.',
      });
    }
    const root = this.rootById(record.rootId);
    if (!root || !validDirName(record.dirName)) {
      throw new AppError('NOT_FOUND', `Project not found: ${projectId}`, {
        hint: 'The project workspace is no longer configured. Call freebuff_list_projects to see available projects.',
      });
    }
    const candidate = path.join(root.path, record.dirName);
    let real: string;
    try {
      const stat = await fs.lstat(candidate);
      if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('not a directory');
      real = await fs.realpath(candidate);
    } catch {
      throw new AppError('NOT_FOUND', `Project folder is missing: ${record.name}`, {
        hint: 'The folder was moved or removed from its workspace root. Call freebuff_list_projects to refresh.',
      });
    }
    if (!isInside(root.path, real) || path.dirname(real) !== root.path) {
      throw new AppError('FORBIDDEN', 'Project folder is outside its configured workspace root.');
    }
    return { record: cloneRecord(record), root, absolutePath: real, summary: toSummary(record, root) };
  }

  async listProjects(options: { includeArchived?: boolean; workspace?: string; limit: number; cursor?: string } = { limit: 50 }): Promise<{ items: ProjectSummary[]; total: number }> {
    return this.withRegistry(async (registry) => {
      const filtered = Object.values(registry.projects)
        .filter((record) => {
          const root = this.rootById(record.rootId);
          if (!root) return false;
          if (options.workspace && record.rootId !== options.workspace) return false;
          if (!options.includeArchived && record.archivedAt) return false;
          return true;
        })
        .sort((a, b) => compareNames(a.name, b.name) || compareNames(a.id, b.id));
      const items = filtered.map((record) => toSummary(record, this.rootById(record.rootId)!));
      return { items, total: items.length };
    });
  }

  async getProjectDetails(projectId: string): Promise<ProjectDetails> {
    return this.withRegistry(async (registry) => {
      const resolved = await this.resolveUnlocked(registry, projectId);
      const markers = await Promise.all(
        ['AGENTS.md', 'CLAUDE.md', '.freebuffignore'].map(async (name) => {
          try {
            const stat = await fs.lstat(path.join(resolved.absolutePath, name));
            return stat.isFile() && !stat.isSymbolicLink();
          } catch {
            return false;
          }
        }),
      );
      return {
        ...resolved.summary,
        hasAgentsMd: markers[0] ?? false,
        hasClaudeMd: markers[1] ?? false,
        hasFreebuffIgnore: markers[2] ?? false,
        resourceUri: `freebuff://projects/${encodeURIComponent(resolved.record.id)}`,
      };
    });
  }

  async resolve(projectId: string): Promise<ResolvedProject> {
    return this.withRegistry(async (registry) => this.resolveUnlocked(registry, projectId));
  }

  async createProject(input: {
    name: string;
    slug?: string;
    description?: string;
    workspace?: string;
    initializeGit?: boolean;
  }): Promise<ProjectDetails> {
    const name = input.name.trim();
    if (!name) throw new AppError('VALIDATION_ERROR', 'Project name must not be empty.');
    if (name.length > 80) throw new AppError('VALIDATION_ERROR', 'Project name must be at most 80 characters.');
    if (this.config.workspaceRoots.length === 0) {
      throw new AppError('WORKSPACE_NOT_CONFIGURED', 'No workspace roots are configured for this connector.', {
        hint: 'Set FREEBUFF_WORKSPACE_ROOTS to a JSON array of absolute directory paths, then restart the server.',
      });
    }
    const root = input.workspace ? this.rootById(input.workspace) : this.config.workspaceRoots[0];
    if (!root) {
      throw new AppError('NOT_FOUND', `Workspace not found: ${input.workspace ?? ''}`, {
        hint: `Available workspaces: ${this.config.workspaceRoots.map((item) => item.id).join(', ')}`,
      });
    }
    if (input.slug !== undefined && !SLUG_PATTERN.test(input.slug)) {
      throw new AppError('VALIDATION_ERROR', 'Project slug must match ^[a-z0-9][a-z0-9-]{0,47}$.');
    }
    const dirName = input.slug ?? slugify(name);
    const rootReal = await fs.realpath(root.path);
    const target = await resolveNewChild(rootReal, dirName);

    const created = await this.queue.run(async () => {
      const { registry, changed } = await this.loadAndReconcile();
      try {
        const stat = await fs.lstat(target);
        if (stat) {
          throw new AppError('CONFLICT', `A folder named "${dirName}" already exists in workspace "${root.name}".`, {
            hint: 'Pick a different slug, or inspect the existing project in freebuff_list_projects.',
          });
        }
      } catch (error) {
        if (error instanceof AppError) throw error;
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }

      try {
        await fs.mkdir(target, { mode: 0o755 });
      } catch (error) {
        throw new AppError('CONFLICT', `Could not create project folder "${dirName}".`, {
          hint: safeSummary((error as Error).message, 160),
        });
      }

      const initializeGit = input.initializeGit ?? true;
      if (initializeGit) {
        try {
          const gitEnv = { ...process.env, GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' };
          await execFileAsync('git', ['init', '-q'], { cwd: target, timeout: 10_000, maxBuffer: 1024 * 1024, env: gitEnv });
          // Use a predictable initial branch name regardless of the host Git config.
          await execFileAsync('git', ['symbolic-ref', 'HEAD', 'refs/heads/main'], { cwd: target, timeout: 10_000, maxBuffer: 1024 * 1024, env: gitEnv });
        } catch (error) {
          await fs.rmdir(target).catch(() => undefined);
          const message = error instanceof Error ? error.message : 'git init failed';
          const missing = (error as NodeJS.ErrnoException).code === 'ENOENT';
          throw new AppError('GIT_UNAVAILABLE', missing ? 'Git is not installed, so initializeGit could not run.' : 'Git initialization failed.', {
            hint: missing ? 'Retry with initializeGit=false or install Git.' : safeSummary(message, 160),
          });
        }
      }

      const id = this.allocateId(registry.projects, dirName, root.id, dirName);
      const now = new Date().toISOString();
      const record: ProjectRecord = {
        id,
        rootId: root.id,
        dirName,
        name,
        description: (input.description ?? '').trim(),
        createdAt: now,
        updatedAt: now,
      };
      registry.projects[id] = record;
      await this.persist(registry);
      return { record, changed };
    });

    void created.changed;
    return this.getProjectDetails(created.record.id);
  }

  async updateProject(projectId: string, input: { name?: string; description?: string }): Promise<ProjectDetails> {
    if (input.name === undefined && input.description === undefined) {
      throw new AppError('VALIDATION_ERROR', 'Provide a new name, a new description, or both.');
    }
    if (input.name !== undefined) {
      if (input.name.trim() === '' || input.name.trim().length > 80) {
        throw new AppError('VALIDATION_ERROR', 'Project name must be between 1 and 80 characters.');
      }
    }
    if (input.description !== undefined && input.description.length > 500) {
      throw new AppError('VALIDATION_ERROR', 'Project description must be at most 500 characters.');
    }

    await this.queue.run(async () => {
      const { registry, changed } = await this.loadAndReconcile();
      const resolved = await this.resolveUnlocked(registry, projectId);
      const record = registry.projects[resolved.record.id]!;
      let mutated = false;
      if (input.name !== undefined && input.name.trim() !== record.name) {
        record.name = input.name.trim();
        mutated = true;
      }
      if (input.description !== undefined && input.description.trim() !== record.description) {
        record.description = input.description.trim();
        mutated = true;
      }
      if (mutated) {
        record.updatedAt = new Date().toISOString();
        if (!changed) await this.persist(registry);
      } else if (changed) {
        await this.persist(registry);
      }
    });
    return this.getProjectDetails(projectId);
  }

  async setArchived(projectId: string, action: 'archive' | 'restore'): Promise<ProjectDetails> {
    await this.queue.run(async () => {
      const { registry, changed } = await this.loadAndReconcile();
      const resolved = await this.resolveUnlocked(registry, projectId);
      const record = registry.projects[resolved.record.id]!;
      let mutated = false;
      if (action === 'archive' && !record.archivedAt) {
        record.archivedAt = new Date().toISOString();
        record.updatedAt = record.archivedAt;
        mutated = true;
      } else if (action === 'restore' && record.archivedAt) {
        delete record.archivedAt;
        record.updatedAt = new Date().toISOString();
        mutated = true;
      }
      if (mutated || changed) await this.persist(registry);
    });
    return this.getProjectDetails(projectId);
  }
}

export function newRequestId(): string {
  return randomUUID();
}

export function redactProjectText(value: string): string {
  return redactSecrets(value).text;
}
