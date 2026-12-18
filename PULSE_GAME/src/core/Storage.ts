/** Safe localStorage JSON wrapper (private mode / quota safe). */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class JsonStore {
  private mem = new Map<string, string>();
  private backing: StorageLike | null;

  constructor(backing?: StorageLike | null) {
    if (backing !== undefined) {
      this.backing = backing;
    } else {
      try {
        this.backing = typeof localStorage !== 'undefined' ? localStorage : null;
      } catch {
        this.backing = null;
      }
    }
  }

  read<T>(key: string, fallback: T): T {
    try {
      const raw = this.backing ? this.backing.getItem(key) : this.mem.get(key) ?? null;
      if (raw === null) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  write<T>(key: string, value: T): boolean {
    try {
      const raw = JSON.stringify(value);
      if (this.backing) this.backing.setItem(key, raw);
      else this.mem.set(key, raw);
      return true;
    } catch {
      // Quota exceeded or storage disabled: keep in memory so the session still works.
      try {
        this.mem.set(key, JSON.stringify(value));
      } catch {
        /* ignore */
      }
      return false;
    }
  }

  remove(key: string): void {
    try {
      if (this.backing) this.backing.removeItem(key);
    } catch {
      /* ignore */
    }
    this.mem.delete(key);
  }
}

export const storage = new JsonStore();
