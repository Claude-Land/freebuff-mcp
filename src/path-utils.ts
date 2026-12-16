import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AppError } from './errors.js';

export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** Deterministic code-unit ordering, independent of the host locale. */
export function compareNames(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function slugify(input: string): string {
  const normalized = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return normalized || 'project';
}

export function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/**
 * Normalizes a user-supplied project-relative path to POSIX form and rejects
 * absolute paths, traversal, NUL bytes, and control characters.
 */
export function normalizeRelativePath(input: string, options: { allowEmpty?: boolean } = {}): string {
  if (typeof input !== 'string') {
    throw new AppError('VALIDATION_ERROR', 'Path must be a string.');
  }
  if (input.includes('\0')) {
    throw new AppError('VALIDATION_ERROR', 'Path contains a NUL byte.');
  }
  let value = input.replace(/\\/g, '/').trim();
  while (value.startsWith('./')) value = value.slice(2);
  value = value.replace(/\/+$/g, '');
  if (value === '' || value === '.') {
    if (options.allowEmpty) return '';
    throw new AppError('VALIDATION_ERROR', 'Path must name a file or directory inside the project.');
  }
  if (value.startsWith('/') || /^[A-Za-z]:/.test(value)) {
    throw new AppError('VALIDATION_ERROR', 'Path must be relative to the project root.');
  }
  const normalized = path.posix.normalize(value);
  if (normalized === '..' || normalized.startsWith('../') || normalized.includes('/../')) {
    throw new AppError('VALIDATION_ERROR', 'Path must stay inside the project root.');
  }
  if (normalized === '.' || normalized.startsWith('/')) {
    if (options.allowEmpty) return '';
    throw new AppError('VALIDATION_ERROR', 'Path must name a file or directory inside the project.');
  }
  return normalized;
}

/**
 * Resolves an existing path inside a project. Rejects symlinks anywhere on the
 * relative path so a repository cannot redirect reads outside its root.
 */
export async function resolveExistingInside(projectRoot: string, relative: string): Promise<{ absolute: string; relative: string; stat: import('node:fs').Stats }> {
  const rootReal = await fs.realpath(projectRoot);
  const normalized = normalizeRelativePath(relative, { allowEmpty: true });
  let current = rootReal;
  const parts = normalized === '' ? [] : normalized.split('/');
  for (const part of parts) {
    current = path.join(current, part);
    let stat;
    try {
      stat = await fs.lstat(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new AppError('NOT_FOUND', `Path not found: ${normalized}`);
      }
      throw error;
    }
    if (stat.isSymbolicLink()) {
      throw new AppError('FILE_BLOCKED', `Symlinks are not accessible through the connector: ${normalized}`, {
        hint: 'Inspect the real file inside the project or open it with a local tool.',
      });
    }
  }
  const absolute = path.join(rootReal, ...parts);
  if (!isInside(rootReal, absolute)) {
    throw new AppError('VALIDATION_ERROR', 'Path must stay inside the project root.');
  }
  const stat = await fs.lstat(absolute);
  return { absolute, relative: normalized, stat };
}

/**
 * Resolves a path that may not exist yet (for project directories), ensuring
 * its parent resolves inside the allowed root.
 */
export async function resolveNewChild(rootReal: string, name: string): Promise<string> {
  if (!SLUG_PATTERN.test(name)) {
    throw new AppError('VALIDATION_ERROR', 'Invalid directory name.');
  }
  const candidate = path.join(rootReal, name);
  if (!isInside(rootReal, candidate) || path.dirname(candidate) !== rootReal) {
    throw new AppError('VALIDATION_ERROR', 'Directory must be a direct child of the workspace root.');
  }
  return candidate;
}
