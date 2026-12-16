import { promises as fs } from 'node:fs';
import path from 'node:path';
import ignore, { type Ignore } from 'ignore';
import type { Config } from '../config.js';
import { AppError } from '../errors.js';
import { paginate, type Page } from '../pagination.js';
import { compareNames, normalizeRelativePath, resolveExistingInside } from '../path-utils.js';
import { redactSecrets, safeSummary, truncateText } from '../redact.js';

const BLOCKED_DIRS = new Set([
  '.git',
  '.ssh',
  '.gnupg',
  '.aws',
  '.freebuff',
  '.freebuff-mcp',
  'node_modules',
  '.next',
  '.cache',
  '.turbo',
  '.venv',
  'venv',
  '__pycache__',
  'coverage',
  'dist',
  'build',
]);

const ENV_TEMPLATES = new Set(['.env.example', '.env.sample', '.env.template']);
const SENSITIVE_NAMES = new Set([
  '.npmrc',
  '.netrc',
  '.pypirc',
  '.htpasswd',
  '.git-credentials',
  'credentials',
  'credentials.json',
  'secrets.json',
  'secrets.yml',
  'secrets.yaml',
  'id_rsa',
  'id_dsa',
  'id_ecdsa',
  'id_ed25519',
]);
const SENSITIVE_EXTENSIONS = ['.pem', '.key', '.p12', '.pfx', '.jks', '.keystore', '.kdbx', '.secret'];

export function isSensitivePath(relativePath: string): boolean {
  const parts = relativePath.split('/');
  for (const part of parts) {
    const lower = part.toLowerCase();
    if (BLOCKED_DIRS.has(lower) && part !== parts[parts.length - 1]) return true;
    if (lower === '.ssh' || lower === '.gnupg' || lower === '.aws') return true;
  }
  const base = (parts[parts.length - 1] ?? '').toLowerCase();
  if (base === '.env' || (base.startsWith('.env.') && !ENV_TEMPLATES.has(base))) return true;
  if (SENSITIVE_NAMES.has(base)) return true;
  if (SENSITIVE_EXTENSIONS.some((ext) => base.endsWith(ext))) return true;
  if (/^service-account.*\.json$/.test(base)) return true;
  if (base === 'id_rsa' || base === 'id_ed25519' || base === 'id_ecdsa' || base === 'id_dsa') return true;
  return false;
}

function isBlockedDirectoryName(name: string): boolean {
  return BLOCKED_DIRS.has(name.toLowerCase());
}

export interface FreebuffIgnoreMatcher {
  ignores(relativePath: string, isDirectory?: boolean): boolean;
}

async function loadFreebuffIgnore(projectRoot: string): Promise<FreebuffIgnoreMatcher> {
  let matcher: Ignore = ignore();
  try {
    const file = path.join(projectRoot, '.freebuffignore');
    const stat = await fs.lstat(file);
    if (stat.isFile() && !stat.isSymbolicLink() && stat.size <= 65_536) {
      const raw = await fs.readFile(file, 'utf8');
      matcher = ignore().add(raw);
    }
  } catch {
    // No .freebuffignore file.
  }
  return {
    ignores(relativePath: string, isDirectory = false): boolean {
      if (!relativePath) return false;
      try {
        return matcher.ignores(isDirectory ? `${relativePath}/` : relativePath);
      } catch {
        return false;
      }
    },
  };
}

export interface TreeEntry {
  path: string;
  name: string;
  type: 'file' | 'directory';
  depth: number;
  size?: number;
}

export interface ReadFileResult {
  projectId: string;
  path: string;
  content: string;
  startLine: number;
  endLine: number;
  totalLines: number;
  lineCount: number;
  truncated: boolean;
  redactions: number;
  sizeBytes: number;
  uri: string;
}

export interface SearchMatch {
  path: string;
  line: number;
  preview: string;
}

export class FileService {
  constructor(private readonly config: Config) {}

  /**
   * Returns a predicate that reports paths the connector must not reveal:
   * sensitive names, blocked dependency/build folders, and .freebuffignore matches.
   */
  async getVisibilityFilter(projectRoot: string): Promise<(relativePath: string, isDirectory?: boolean) => boolean> {
    const matcher = await loadFreebuffIgnore(projectRoot);
    return (relativePath: string, isDirectory = false): boolean => {
      const parts = relativePath.replace(/\/+$/, '').split('/').filter(Boolean);
      const base = (parts[parts.length - 1] ?? '').toLowerCase();
      if (isDirectory && isBlockedDirectoryName(base)) return true;
      if (isSensitivePath(relativePath)) return true;
      return matcher.ignores(parts.join('/'), isDirectory);
    };
  }

  async readTextFile(
    project: { record: { id: string }; absolutePath: string },
    relativePath: string,
    options: { startLine?: number; lineCount?: number } = {},
  ): Promise<ReadFileResult> {
    const normalized = normalizeRelativePath(relativePath);
    if (isSensitivePath(normalized)) {
      throw new AppError('FILE_BLOCKED', `Sensitive file is not readable through the connector: ${normalized}`, {
        hint: 'Open secrets or credential files with a local tool. The connector blocks .env files, private keys, and credential stores.',
      });
    }
    const matcher = await loadFreebuffIgnore(project.absolutePath);
    if (matcher.ignores(normalized)) {
      throw new AppError('FILE_BLOCKED', `File is excluded by .freebuffignore: ${normalized}`, {
        hint: 'The project owner excluded this path from Freebuff uploads and agent reads.',
      });
    }
    const resolved = await resolveExistingInside(project.absolutePath, normalized);
    if (!resolved.stat.isFile()) {
      throw new AppError('VALIDATION_ERROR', `Path is not a regular file: ${normalized}`);
    }
    if (resolved.stat.size > this.config.limits.maxFileBytes) {
      throw new AppError('FILE_TOO_LARGE', `File is larger than the ${this.config.limits.maxFileBytes}-byte read limit.`, {
        details: { sizeBytes: resolved.stat.size, maxFileBytes: this.config.limits.maxFileBytes },
        hint: 'Use freebuff_search_project to find specific lines in large files.',
      });
    }

    const buffer = await fs.readFile(resolved.absolute);
    if (buffer.byteLength > this.config.limits.maxFileBytes) {
      throw new AppError('FILE_TOO_LARGE', `File is larger than the ${this.config.limits.maxFileBytes}-byte read limit.`, {
        details: { sizeBytes: buffer.byteLength, maxFileBytes: this.config.limits.maxFileBytes },
      });
    }
    if (buffer.includes(0)) {
      throw new AppError('BINARY_FILE', `Binary files cannot be read as text: ${normalized}`);
    }
    let decoded: string;
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      throw new AppError('BINARY_FILE', `File is not valid UTF-8 text: ${normalized}`);
    }

    const rawLines = decoded.split(/\r?\n/);
    if (rawLines.length > 0 && rawLines[rawLines.length - 1] === '') rawLines.pop();
    const totalLines = decoded === '' ? 0 : rawLines.length;

    const maxLines = this.config.limits.maxReadLines;
    const requestedLineCount = options.lineCount ?? Math.min(200, maxLines);
    if (requestedLineCount < 1 || requestedLineCount > maxLines) {
      throw new AppError('VALIDATION_ERROR', `lineCount must be between 1 and ${maxLines}.`);
    }
    const startLine = options.startLine ?? 1;
    if (!Number.isInteger(startLine) || startLine < 1) {
      throw new AppError('VALIDATION_ERROR', 'startLine must be an integer of at least 1.');
    }
    const startIndex = startLine - 1;
    const selected = rawLines.slice(startIndex, startIndex + requestedLineCount);
    const redacted = redactSecrets(selected.join('\n'));
    const endLine = selected.length > 0 ? startLine + selected.length - 1 : startLine - 1;
    const truncated = startLine - 1 + selected.length < totalLines;

    return {
      projectId: project.record.id,
      path: normalized,
      content: redacted.text,
      startLine,
      endLine,
      totalLines,
      lineCount: selected.length,
      truncated,
      redactions: redacted.count,
      sizeBytes: buffer.byteLength,
      uri: `freebuff://projects/${encodeURIComponent(project.record.id)}/files/${normalized.split('/').map(encodeURIComponent).join('/')}`,
    };
  }

  async getTree(
    project: { record: { id: string }; absolutePath: string },
    options: { path?: string; depth: number; limit: number; cursor?: string },
  ): Promise<{ projectId: string; path: string; entries: TreeEntry[]; page: Page<TreeEntry>; scanTruncated: boolean; note?: string }> {
    const baseRelative = normalizeRelativePath(options.path ?? '', { allowEmpty: true });
    const base = await resolveExistingInside(project.absolutePath, baseRelative);
    if (!base.stat.isDirectory()) {
      throw new AppError('VALIDATION_ERROR', `Path is not a directory: ${baseRelative || '.'}`);
    }
    const matcher = await loadFreebuffIgnore(project.absolutePath);
    const entries: TreeEntry[] = [];
    let scanTruncated = false;
    const maxEntries = this.config.limits.maxTreeEntries;
    const maxDepth = Math.min(options.depth, this.config.limits.maxTreeDepth);

    const walk = async (absoluteDir: string, relativeDir: string, depth: number): Promise<void> => {
      if (depth > maxDepth || entries.length >= maxEntries) {
        if (entries.length >= maxEntries) scanTruncated = true;
        return;
      }
      let dirents: import('node:fs').Dirent[];
      try {
        dirents = await fs.readdir(absoluteDir, { withFileTypes: true });
      } catch {
        return;
      }
      dirents.sort((a, b) => {
        const aDir = a.isDirectory() ? 0 : 1;
        const bDir = b.isDirectory() ? 0 : 1;
        return aDir - bDir || compareNames(a.name, b.name);
      });
      for (const dirent of dirents) {
        if (entries.length >= maxEntries) {
          scanTruncated = true;
          return;
        }
        if (dirent.isSymbolicLink()) continue;
        const rel = relativeDir ? `${relativeDir}/${dirent.name}` : dirent.name;
        if (!rel || rel.includes('\0')) continue;
        if (matcher.ignores(rel, dirent.isDirectory())) continue;
        if (dirent.isDirectory()) {
          if (isBlockedDirectoryName(dirent.name) || isSensitivePath(`${rel}/placeholder`)) continue;
          entries.push({ path: rel, name: dirent.name, type: 'directory', depth });
          if (depth < maxDepth) await walk(path.join(absoluteDir, dirent.name), rel, depth + 1);
        } else if (dirent.isFile()) {
          if (isSensitivePath(rel)) continue;
          let size: number | undefined;
          try {
            const stat = await fs.lstat(path.join(absoluteDir, dirent.name));
            if (!stat.isFile() || stat.isSymbolicLink()) continue;
            size = stat.size;
          } catch {
            continue;
          }
          entries.push({ path: rel, name: dirent.name, type: 'file', depth, ...(size !== undefined ? { size } : {}) });
        }
      }
    };

    await walk(base.absolute, baseRelative, 1);
    const page = paginate(entries, options.limit, options.cursor, 200, 500);
    return {
      projectId: project.record.id,
      path: baseRelative || '.',
      entries: page.items,
      page,
      scanTruncated,
      ...(scanTruncated
        ? { note: `Directory scan reached the ${maxEntries}-entry safety cap. Narrow the path or lower depth for a complete view of one folder.` }
        : {}),
    };
  }

  async search(
    project: { record: { id: string }; absolutePath: string },
    options: { query: string; path?: string; caseSensitive: boolean; limit: number; cursor?: string },
  ): Promise<{ projectId: string; query: string; path: string; matches: SearchMatch[]; page: Page<SearchMatch>; scannedFiles: number; scanTruncated: boolean; note?: string }> {
    const query = options.query;
    if (!query || query.trim().length === 0) {
      throw new AppError('VALIDATION_ERROR', 'Search query must not be empty.');
    }
    const baseRelative = normalizeRelativePath(options.path ?? '', { allowEmpty: true });
    const base = await resolveExistingInside(project.absolutePath, baseRelative);
    if (base.stat.isFile() && isSensitivePath(baseRelative)) {
      throw new AppError('FILE_BLOCKED', `Sensitive file is not searchable through the connector: ${baseRelative}`);
    }
    const matcher = await loadFreebuffIgnore(project.absolutePath);
    if (base.stat.isFile() && matcher.ignores(baseRelative)) {
      throw new AppError('FILE_BLOCKED', `File is excluded by .freebuffignore: ${baseRelative}`);
    }

    const needle = options.caseSensitive ? query : query.toLowerCase();
    const matches: SearchMatch[] = [];
    const maxMatches = this.config.limits.maxSearchMatches;
    const maxFiles = this.config.limits.maxSearchFiles;
    let scannedFiles = 0;
    let scanTruncated = false;

    const searchFile = async (absolute: string, relative: string): Promise<void> => {
      if (matches.length >= maxMatches) {
        scanTruncated = true;
        return;
      }
      if (isSensitivePath(relative) || matcher.ignores(relative)) return;
      let stat;
      try {
        stat = await fs.lstat(absolute);
      } catch {
        return;
      }
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > this.config.limits.maxFileBytes) return;
      scannedFiles += 1;
      let buffer: Buffer;
      try {
        buffer = await fs.readFile(absolute);
      } catch {
        return;
      }
      if (buffer.includes(0)) return;
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch {
        return;
      }
      const lines = text.split(/\r?\n/);
      for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index] ?? '';
        const haystack = options.caseSensitive ? line : line.toLowerCase();
        if (haystack.includes(needle)) {
          const preview = truncateText(safeSummary(line, 320), 240).text;
          matches.push({ path: relative, line: index + 1, preview });
          if (matches.length >= maxMatches) {
            scanTruncated = true;
            return;
          }
        }
      }
    };

    if (base.stat.isFile()) {
      await searchFile(base.absolute, baseRelative);
    } else {
      const walk = async (absoluteDir: string, relativeDir: string): Promise<void> => {
        if (scannedFiles >= maxFiles || matches.length >= maxMatches) {
          scanTruncated = true;
          return;
        }
        let dirents: import('node:fs').Dirent[];
        try {
          dirents = await fs.readdir(absoluteDir, { withFileTypes: true });
        } catch {
          return;
        }
        dirents.sort((a, b) => compareNames(a.name, b.name));
        for (const dirent of dirents) {
          if (scannedFiles >= maxFiles || matches.length >= maxMatches) {
            scanTruncated = true;
            return;
          }
          if (dirent.isSymbolicLink()) continue;
          const rel = relativeDir ? `${relativeDir}/${dirent.name}` : dirent.name;
          if (matcher.ignores(rel, dirent.isDirectory())) continue;
          if (dirent.isDirectory()) {
            if (isBlockedDirectoryName(dirent.name) || isSensitivePath(`${rel}/placeholder`)) continue;
            await walk(path.join(absoluteDir, dirent.name), rel);
          } else if (dirent.isFile()) {
            await searchFile(path.join(absoluteDir, dirent.name), rel);
          }
        }
      };
      await walk(base.absolute, baseRelative);
    }

    const page = paginate(matches, options.limit, options.cursor, 20, 50);
    return {
      projectId: project.record.id,
      query,
      path: baseRelative || '.',
      matches: page.items,
      page,
      scannedFiles,
      scanTruncated,
      ...(scanTruncated
        ? { note: `Search stopped at a safety limit (${maxFiles} files or ${maxMatches} matches). Narrow the path or query for complete results.` }
        : {}),
    };
  }
}

export function projectResourceUri(projectId: string): string {
  return `freebuff://projects/${encodeURIComponent(projectId)}`;
}

export function fileResourceUri(projectId: string, relativePath: string): string {
  return `freebuff://projects/${encodeURIComponent(projectId)}/files/${relativePath.split('/').map(encodeURIComponent).join('/')}`;
}
