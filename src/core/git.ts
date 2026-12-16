import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { AppError } from '../errors.js';
import { redactSecrets, safeSummary, sanitizeInline } from '../redact.js';

const execFileAsync = promisify(execFile);

interface GitRunResult {
  stdout: string;
  stderr: string;
}

async function runGit(cwd: string, args: string[], timeoutMs = 10_000): Promise<GitRunResult> {
  try {
    const result = await execFileAsync('git', args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0', LC_ALL: 'C' },
    });
    return { stdout: String(result.stdout), stderr: String(result.stderr) };
  } catch (error) {
    const execError = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string; killed?: boolean };
    if (execError.code === 'ENOENT') {
      throw new AppError('GIT_UNAVAILABLE', 'Git is not installed or is not on PATH.');
    }
    if (execError.killed) {
      throw new AppError('GIT_UNAVAILABLE', 'Git command timed out.');
    }
    const stderr = sanitizeInline(redactSecrets(String(execError.stderr ?? '')).text);
    throw new AppError('GIT_UNAVAILABLE', 'Git command failed.', {
      ...(stderr ? { hint: safeSummary(stderr, 200) } : {}),
    });
  }
}

export interface ChangedFile {
  status: string;
  path: string;
}

export interface GitInfo {
  available: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  clean?: boolean;
  counts?: {
    changed: number;
    staged: number;
    modified: number;
    untracked: number;
    conflicted: number;
  };
  changes?: ChangedFile[];
  changesTruncated?: boolean;
  lastCommit?: {
    shortHash: string;
    date: string;
    author: string;
    subject: string;
  };
  hiddenChangesOmitted?: boolean;
  reason?: string;
}

function parseAheadBehind(text: string): { ahead: number; behind: number } {
  const ahead = /ahead (\d+)/.exec(text);
  const behind = /behind (\d+)/.exec(text);
  return { ahead: ahead ? Number(ahead[1]) : 0, behind: behind ? Number(behind[1]) : 0 };
}

function parsePorcelainStatus(
  stdout: string,
  isHiddenPath?: (relativePath: string, isDirectory?: boolean) => boolean,
): { branch: string; ahead: number; behind: number; changes: ChangedFile[]; counts: { staged: number; modified: number; untracked: number; conflicted: number; changed: number }; hiddenOmitted: boolean } {
  const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
  let branch = 'HEAD';
  let ahead = 0;
  let behind = 0;
  let hiddenOmitted = false;
  const changes: ChangedFile[] = [];
  const counts = { staged: 0, modified: 0, untracked: 0, conflicted: 0, changed: 0 };

  for (const line of lines) {
    if (line.startsWith('## ')) {
      let rest = line.slice(3);
      if (rest.startsWith('No commits yet on ')) rest = rest.slice('No commits yet on '.length);
      const bracket = rest.indexOf(' [');
      const tracking = bracket >= 0 ? rest.slice(bracket) : '';
      rest = bracket >= 0 ? rest.slice(0, bracket) : rest;
      rest = rest.split('...')[0] ?? rest;
      branch = rest.startsWith('HEAD (no branch)') ? 'HEAD' : rest || 'HEAD';
      const countsAheadBehind = parseAheadBehind(tracking);
      ahead = countsAheadBehind.ahead;
      behind = countsAheadBehind.behind;
      continue;
    }
    if (line.length < 3) continue;
    const x = line[0] ?? ' ';
    const y = line[1] ?? ' ';
    const rawPath = line.slice(3);
    const trimmedPath = rawPath.replace(/\/+$/, '');
    if (isHiddenPath && isHiddenPath(trimmedPath, rawPath.endsWith('/'))) {
      hiddenOmitted = true;
      continue;
    }
    const filePath = sanitizeInline(rawPath);
    if (!filePath) continue;
    counts.changed += 1;
    let status: string;
    if (x === '?' && y === '?') {
      counts.untracked += 1;
      status = 'untracked';
    } else if (x === 'U' || y === 'U' || (x === 'A' && y === 'A') || (x === 'D' && y === 'D')) {
      counts.conflicted += 1;
      status = 'conflicted';
    } else {
      if (x !== ' ') counts.staged += 1;
      if (y !== ' ') counts.modified += 1;
      status = x !== ' ' ? `staged:${x}` : `worktree:${y}`;
    }
    changes.push({ status, path: filePath });
  }
  return { branch, ahead, behind, changes, counts, hiddenOmitted };
}

export async function getGitInfo(projectPath: string, isHiddenPath?: (relativePath: string, isDirectory?: boolean) => boolean): Promise<GitInfo> {
  try {
    await runGit(projectPath, ['rev-parse', '--is-inside-work-tree']);
  } catch (error) {
    if (error instanceof AppError) {
      return { available: false, reason: error.code === 'GIT_UNAVAILABLE' && error.message.includes('not installed') ? 'Git is not installed.' : 'Project folder is not a Git repository.' };
    }
    return { available: false, reason: 'Project folder is not a Git repository.' };
  }

  let statusStdout: string;
  try {
    statusStdout = (await runGit(projectPath, ['status', '--porcelain=v1', '-b', '--untracked-files=normal'])).stdout;
  } catch {
    return { available: true, reason: 'Git status could not be read.' };
  }
  const parsed = parsePorcelainStatus(statusStdout, isHiddenPath);
  const info: GitInfo = {
    available: true,
    branch: parsed.branch,
    ahead: parsed.ahead,
    behind: parsed.behind,
    clean: parsed.counts.changed === 0,
    counts: { ...parsed.counts, changed: parsed.counts.changed },
    changes: parsed.changes.slice(0, 20),
    changesTruncated: parsed.changes.length > 20,
    ...(parsed.hiddenOmitted ? { hiddenChangesOmitted: true } : {}),
  };

  try {
    const log = await runGit(projectPath, ['log', '-1', '--format=%h%x00%aI%x00%an%x00%s']);
    const [shortHash = '', date = '', author = '', subjectRaw = ''] = log.stdout.replace(/\r?\n$/, '').split('\0');
    if (shortHash) {
      info.lastCommit = {
        shortHash,
        date,
        author: sanitizeInline(redactSecrets(author).text).slice(0, 80),
        subject: safeSummary(subjectRaw, 200),
      };
    }
  } catch {
    // A repository without commits is still a valid repository.
  }
  return info;
}

export interface HistoryEntry {
  hash: string;
  shortHash: string;
  date: string;
  author: string;
  subject: string;
}

export async function getGitHistory(projectPath: string, limit: number, offset: number): Promise<{ items: HistoryEntry[]; hasMore: boolean }> {
  try {
    await runGit(projectPath, ['rev-parse', '--is-inside-work-tree']);
  } catch {
    throw new AppError('GIT_UNAVAILABLE', 'This project is not a Git repository, so it has no commit history.', {
      hint: 'Initialize Git in the project folder to record history.',
    });
  }
  let stdout: string;
  try {
    stdout = (await runGit(projectPath, ['log', `--skip=${offset}`, `--max-count=${limit + 1}`, '--format=%H%x1f%h%x1f%aI%x1f%an%x1f%s'])).stdout;
  } catch (error) {
    if (error instanceof AppError) {
      throw new AppError('GIT_UNAVAILABLE', 'This repository has no readable commits yet.', {
        hint: 'Create a commit first.',
      });
    }
    throw error;
  }
  const lines = stdout.split(/\r?\n/).filter((line) => line.trim() !== '');
  const hasMore = lines.length > limit;
  const items = lines.slice(0, limit).map((line) => {
    const [hash = '', shortHash = '', date = '', author = '', subjectRaw = ''] = line.split('\x1f');
    return {
      hash,
      shortHash,
      date,
      author: sanitizeInline(redactSecrets(author).text).slice(0, 80),
      subject: safeSummary(subjectRaw, 200),
    };
  });
  return { items, hasMore };
}
