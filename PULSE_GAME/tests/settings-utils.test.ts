import { afterEach, describe, expect, it } from 'vitest';
import { JsonStore, type StorageLike } from '../src/core/Storage';
import {
  DEFAULT_SETTINGS,
  SETTINGS_KEY,
  SettingsStore,
  sanitizeSettings,
} from '../src/settings/Settings';
import {
  clamp,
  easeOutBack,
  easeOutCubic,
  formatInt,
  formatPercent,
  formatSignedMs,
  formatTime,
  hashString,
  hexToRgb,
  lerp,
  localDateKey,
  mixHex,
  rgba,
  seededRandom,
  titleFromSlug,
} from '../src/core/utils';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(key: string): string | null { return this.map.get(key) ?? null; }
  setItem(key: string, value: string): void { this.map.set(key, value); }
  removeItem(key: string): void { this.map.delete(key); }
}

describe('formatting helpers', () => {
  it('formats integers, scores, times, percents and signed offsets', () => {
    expect(formatInt(0)).toBe('0');
    expect(formatInt(1234567)).toBe('1,234,567');
    expect(formatInt(-9876)).toBe('-9,876');
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(78.857)).toBe('1:18');
    expect(formatTime(110.4)).toBe('1:50');
    expect(formatTime(-2)).toBe('0:00');
    expect(formatPercent(100)).toBe('100.00%');
    expect(formatPercent(87.3456, 2)).toBe('87.35%');
    expect(formatSignedMs(0)).toBe('0 ms');
    expect(formatSignedMs(49)).toBe('+49 ms');
    expect(formatSignedMs(-30)).toBe('-30 ms');
    expect(formatSignedMs(48.6)).toBe('+49 ms');
  });

  it('clamps, lerps and eases inside their domains', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 1)).toBe(0);
    expect(lerp(10, 20, 0.25)).toBe(12.5);
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
    expect(easeOutBack(0)).toBeCloseTo(0, 6);
    expect(easeOutBack(1)).toBeCloseTo(1, 6);
    expect(easeOutBack(0.6)).toBeGreaterThan(easeOutCubic(0.6) - 0.2);
  });

  it('converts and mixes colors', () => {
    expect(hexToRgb('#FF4FA8')).toEqual([255, 79, 168]);
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(rgba('#7C4DFF', 0.5)).toBe('rgba(124,77,255,0.5)');
    expect(rgba('#7C4DFF', 3)).toBe('rgba(124,77,255,1)');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });

  it('produces deterministic seeds, hashes and slugs', () => {
    expect(hashString('pulse')).toBe(hashString('pulse'));
    expect(hashString('pulse')).not.toBe(hashString('pulsf'));
    const r1 = seededRandom(hashString('pulse-daily:2026-12-17'));
    const r2 = seededRandom(hashString('pulse-daily:2026-12-17'));
    const seq1 = Array.from({ length: 5 }, () => r1());
    const seq2 = Array.from({ length: 5 }, () => r2());
    expect(seq1).toEqual(seq2);
    expect(seq1.every((v) => v >= 0 && v < 1)).toBe(true);
    expect(titleFromSlug('aurora_ribbon')).toBe('Aurora Ribbon');
    expect(titleFromSlug('liquid_mercury')).toBe('Liquid Mercury');
    expect(titleFromSlug('holo_dream')).toBe('Holo Dream');
    expect(titleFromSlug('trail_01_aurora_ribbon')).toBe('Trail Aurora Ribbon');
    expect(localDateKey(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDateKey(new Date(2026, 11, 17, 0, 0))).toBe('2026-12-17');
  });
});

describe('SettingsStore', () => {
  afterEach(() => {
    // Nothing global to clean: each test builds its own store.
  });

  it('starts from documented defaults', () => {
    const store = new SettingsStore(new JsonStore(new MemStorage()));
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS).toEqual({
      musicVolume: 0.8,
      sfxVolume: 0.8,
      offsetMs: 0,
      visualIntensity: 'full',
      quality: 'high',
      language: 'fr',
      largeTargets: false,
      reduceMotion: false,
    });
  });

  it('sanitizes invalid values and clamps ranges', () => {
    const s = sanitizeSettings({
      musicVolume: 3,
      sfxVolume: -2,
      offsetMs: 999,
      visualIntensity: 'ultra' as never,
      quality: 'potato' as never,
      language: 'de' as never,
      largeTargets: 1 as never,
    });
    expect(s.musicVolume).toBe(1);
    expect(s.sfxVolume).toBe(0);
    expect(s.offsetMs).toBe(200);
    expect(s.visualIntensity).toBe('full');
    expect(s.quality).toBe('high');
    expect(s.language).toBe('fr');
    expect(s.largeTargets).toBe(true);
    expect(sanitizeSettings({ offsetMs: -500 }).offsetMs).toBe(-200);
    expect(sanitizeSettings(null).musicVolume).toBe(0.8);
  });

  it('updates, persists, notifies subscribers and resets', () => {
    const mem = new MemStorage();
    const store = new SettingsStore(new JsonStore(mem));
    const seen: number[] = [];
    const unsub = store.subscribe((s) => seen.push(s.offsetMs));

    store.update({ musicVolume: 0.25, offsetMs: 45, language: 'en' });
    expect(store.get().musicVolume).toBe(0.25);
    expect(store.get().offsetMs).toBe(45);
    expect(store.get().language).toBe('en');
    const raw = JSON.parse(mem.getItem(SETTINGS_KEY) ?? '{}');
    expect(raw.offsetMs).toBe(45);
    expect(raw.language).toBe('en');
    store.update({ offsetMs: 50 });
    expect(seen).toEqual([45, 50]);
    unsub();
    store.update({ offsetMs: 60 });
    expect(seen).toEqual([45, 50]);

    const reloaded = new SettingsStore(new JsonStore(mem));
    expect(reloaded.get().offsetMs).toBe(60);
    expect(reloaded.get().musicVolume).toBe(0.25);

    store.reset();
    expect(store.get()).toEqual(DEFAULT_SETTINGS);
  });

  it('derives visual, particle and resolution factors from quality and accessibility', () => {
    const store = new SettingsStore(new JsonStore(new MemStorage()));
    expect(store.visualFactor).toBe(1);
    expect(store.particleFactor).toBe(1);
    expect(store.dprCap).toBe(2);

    store.update({ visualIntensity: 'balanced' });
    expect(store.visualFactor).toBeCloseTo(0.7, 6);
    expect(store.particleFactor).toBeCloseTo(0.7, 6);

    store.update({ visualIntensity: 'low' });
    expect(store.visualFactor).toBeCloseTo(0.35, 6);
    expect(store.particleFactor).toBeCloseTo(0.35, 6);

    store.update({ visualIntensity: 'full', quality: 'medium' });
    expect(store.particleFactor).toBeCloseTo(0.7, 6);
    expect(store.dprCap).toBe(1.5);

    store.update({ quality: 'low' });
    expect(store.particleFactor).toBeCloseTo(0.4, 6);
    expect(store.dprCap).toBe(1);

    store.update({ quality: 'high', reduceMotion: true });
    expect(store.particleFactor).toBeCloseTo(0.5, 6);
    expect(store.dprCap).toBe(2);
  });
});
