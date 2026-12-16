import { randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { AppError } from './errors.js';

export async function ensurePrivateDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    await fs.chmod(dir, 0o700);
  } catch {
    // Some filesystems (for example, mounted volumes) do not support chmod.
  }
}

export async function readJsonFile<T>(file: string, fallback: () => T): Promise<T> {
  let raw: string;
  try {
    raw = await fs.readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return fallback();
    throw new AppError('INTERNAL_ERROR', `Cannot read state file ${path.basename(file)}.`, {
      hint: 'Check permissions on FREEBUFF_STATE_DIR.',
    });
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new AppError('INTERNAL_ERROR', `State file ${path.basename(file)} is not valid JSON.`, {
      hint: 'Restore the file from a backup or remove it to start with empty state. Do not remove it if you need the saved metadata.',
    });
  }
}

export async function writeJsonAtomic(file: string, value: unknown): Promise<void> {
  const dir = path.dirname(file);
  await ensurePrivateDir(dir);
  const temp = path.join(dir, `.${path.basename(file)}.${randomBytes(6).toString('hex')}.tmp`);
  const data = `${JSON.stringify(value, null, 2)}\n`;
  try {
    await fs.writeFile(temp, data, { encoding: 'utf8', mode: 0o600 });
    await fs.rename(temp, file);
    try {
      await fs.chmod(file, 0o600);
    } catch {
      // Ignore chmod failures on filesystems without POSIX permissions.
    }
  } catch (error) {
    await fs.rm(temp, { force: true }).catch(() => undefined);
    throw error;
  }
}

/** Serialize asynchronous mutations to one JSON file inside this process. */
export class JsonFileQueue {
  private chain: Promise<void> = Promise.resolve();

  run<T>(task: () => Promise<T>): Promise<T> {
    const next = this.chain.then(task, task);
    this.chain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
}
