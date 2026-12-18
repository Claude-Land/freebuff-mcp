import type { Settings } from '../core/types';
import { clamp } from '../core/utils';
import { JsonStore, storage } from '../core/Storage';

export const SETTINGS_KEY = 'pulse.settings.v1';

export const DEFAULT_SETTINGS: Settings = {
  musicVolume: 0.8,
  sfxVolume: 0.8,
  offsetMs: 0,
  visualIntensity: 'full',
  quality: 'high',
  language: 'fr',
  largeTargets: false,
  reduceMotion: false,
};

function sanitize(raw: Partial<Settings> | null | undefined): Settings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  s.musicVolume = clamp(Number(s.musicVolume) || 0, 0, 1);
  s.sfxVolume = clamp(Number.isFinite(Number(s.sfxVolume)) ? Number(s.sfxVolume) : 0.8, 0, 1);
  s.offsetMs = clamp(Math.round(Number(s.offsetMs) || 0), -200, 200);
  if (!['full', 'balanced', 'low'].includes(s.visualIntensity)) s.visualIntensity = 'full';
  if (!['high', 'medium', 'low'].includes(s.quality)) s.quality = 'high';
  if (s.language !== 'en' && s.language !== 'fr') s.language = 'fr';
  s.largeTargets = Boolean(s.largeTargets);
  s.reduceMotion = Boolean(s.reduceMotion);
  return s;
}

export class SettingsStore {
  private current: Settings;
  private store: JsonStore;
  private listeners = new Set<(s: Settings) => void>();

  constructor(store: JsonStore = storage) {
    this.store = store;
    this.current = sanitize(this.store.read<Partial<Settings>>(SETTINGS_KEY, {}));
  }

  get(): Settings {
    return { ...this.current };
  }

  update(patch: Partial<Settings>): Settings {
    this.current = sanitize({ ...this.current, ...patch });
    this.store.write(SETTINGS_KEY, this.current);
    for (const fn of this.listeners) fn(this.get());
    return this.get();
  }

  reset(): Settings {
    this.current = { ...DEFAULT_SETTINGS };
    this.store.write(SETTINGS_KEY, this.current);
    for (const fn of this.listeners) fn(this.get());
    return this.get();
  }

  subscribe(fn: (s: Settings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Multiplier applied to visual effect counts. */
  get visualFactor(): number {
    if (this.current.visualIntensity === 'low') return 0.35;
    if (this.current.visualIntensity === 'balanced') return 0.7;
    return 1;
  }

  get particleFactor(): number {
    const q = this.current.quality === 'low' ? 0.4 : this.current.quality === 'medium' ? 0.7 : 1;
    return q * this.visualFactor * (this.current.reduceMotion ? 0.5 : 1);
  }

  get dprCap(): number {
    return this.current.quality === 'low' ? 1 : this.current.quality === 'medium' ? 1.5 : 2;
  }
}

export const settingsStore = new SettingsStore();
export { sanitize as sanitizeSettings };
