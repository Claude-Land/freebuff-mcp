import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { ChartFile, SourceNoteType, SongCatalogFile } from '../src/core/types';
import { parseChart } from '../src/gameplay/ChartRuntime';
import { PARTICLE_SPRITES, SPRITES, UI_IMAGES } from '../src/core/Assets';

const ROOT = process.cwd();
const PUBLIC = path.resolve(ROOT, 'public');
const CONTENT = path.resolve(PUBLIC, 'content');

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as T;
}

function exists(rel: string): boolean {
  return fs.existsSync(path.resolve(PUBLIC, rel));
}

function flattenAssets(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach((v) => flattenAssets(v, out));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => flattenAssets(v, out));
  return out;
}

const catalog = readJson<SongCatalogFile>(path.join(CONTENT, 'songs.json'));
const DIFFS = ['easy', 'normal', 'hard', 'expert'] as const;

describe('Song catalog', () => {
  it('ships 6 original songs, one per environment, plus the tutorial', () => {
    expect(catalog.songs).toHaveLength(6);
    const envs = catalog.songs.map((s) => s.environment);
    expect(new Set(envs).size).toBe(6);
    expect(catalog.songs.map((s) => s.background)).toEqual([
      'assets/pulse/Backgrounds/bg_01_liquid_dreams.webp',
      'assets/pulse/Backgrounds/bg_02_neon_galaxy.webp',
      'assets/pulse/Backgrounds/bg_03_crystal_world.webp',
      'assets/pulse/Backgrounds/bg_04_digital_ocean.webp',
      'assets/pulse/Backgrounds/bg_05_candy_universe.webp',
      'assets/pulse/Backgrounds/bg_06_cyber_space.webp',
    ]);
    for (const song of catalog.songs) {
      expect(song.title.length, song.id).toBeGreaterThan(0);
      expect(song.artist.length, song.id).toBeGreaterThan(0);
      expect(song.bpm, song.id).toBeGreaterThanOrEqual(80);
      expect(song.bpm, song.id).toBeLessThanOrEqual(180);
      expect(song.duration, song.id).toBeGreaterThan(60);
      expect(song.tagline.fr.length && song.tagline.en.length, song.id).toBeTruthy();
      expect(song.description.fr.length && song.description.en.length, song.id).toBeTruthy();
      expect(song.previewStart, song.id).toBeGreaterThanOrEqual(0);
      expect(song.previewStart, song.id).toBeLessThan(song.duration);
      expect(Object.keys(song.charts).sort(), song.id).toEqual([...DIFFS].sort());
      expect(exists(song.background), song.background).toBe(true);
      expect(exists('content/' + song.music), song.music).toBe(true);
      expect(fs.statSync(path.join(CONTENT, song.music)).size, song.music).toBeGreaterThan(100_000);
    }
    expect(catalog.tutorial.id).toBe('tutorial');
    expect(exists('content/' + catalog.tutorial.music)).toBe(true);
    expect(exists('content/' + catalog.tutorial.chart)).toBe(true);
  });

  it('keeps chart metadata consistent with the song (BPM, duration, levels ascending)', () => {
    for (const song of catalog.songs) {
      const levels: number[] = [];
      for (const diff of DIFFS) {
        const raw = readJson<ChartFile>(path.join(CONTENT, song.charts[diff].file));
        expect(raw.songId, `${song.id}/${diff}`).toBe(song.id);
        expect(raw.difficulty, `${song.id}/${diff}`).toBe(diff);
        expect(raw.bpm, `${song.id}/${diff}`).toBe(song.bpm);
        expect(raw.duration, `${song.id}/${diff}`).toBeCloseTo(song.duration, 2);
        expect(raw.approachTime, `${song.id}/${diff}`).toBeGreaterThan(1);
        levels.push(raw.level);
        expect(song.charts[diff].level).toBe(raw.level);
      }
      for (let i = 1; i < levels.length; i++) expect(levels[i], `${song.id} levels`).toBeGreaterThan(levels[i - 1]);
    }
  });

  it('grows difficulty through density, variety and simultaneous patterns (not only speed)', () => {
    for (const song of catalog.songs) {
      let prevDensity = 0;
      let prevSpecials = 0;
      for (const diff of DIFFS) {
        const raw = readJson<ChartFile>(path.join(CONTENT, song.charts[diff].file));
        const parsed = parseChart(raw);
        const density = parsed.totalNotes / raw.duration;
        expect(density, `${song.id}/${diff} density`).toBeGreaterThan(prevDensity);
        prevDensity = density;
        // Every difficulty uses all 5 note types, with more specials on higher difficulties.
        for (const type of ['tap', 'hold', 'slide', 'double', 'special'] as SourceNoteType[]) {
          expect(parsed.counts[type], `${song.id}/${diff} ${type}`).toBeGreaterThan(0);
        }
        expect(parsed.counts.special, `${song.id}/${diff} specials`).toBeGreaterThanOrEqual(prevSpecials);
        prevSpecials = parsed.counts.special;
        // Density stays humanly playable (max ~7 judged notes per second).
        expect(density, `${song.id}/${diff}`).toBeLessThan(7);
      }
      // Expert adds linked doubles and slides compared with Easy.
      const easy = parseChart(readJson<ChartFile>(path.join(CONTENT, song.charts.easy.file)));
      const expert = parseChart(readJson<ChartFile>(path.join(CONTENT, song.charts.expert.file)));
      expect(expert.counts.double).toBeGreaterThan(easy.counts.double * 3);
      expect(expert.counts.slide).toBeGreaterThan(easy.counts.slide * 3);
    }
  });

  it('validates every chart: counts, ordering, note geometry and timing', () => {
    const files = [catalog.tutorial.chart, ...catalog.songs.flatMap((s) => DIFFS.map((d) => s.charts[d].file))];
    expect(files).toHaveLength(25);
    for (const rel of files) {
      const raw = readJson<ChartFile>(path.join(CONTENT, rel));
      const parsed = parseChart(raw);
      expect(raw.noteCount, `${rel} noteCount`).toBe(parsed.totalNotes);
      expect(parsed.totalNotes, `${rel} notes`).toBeGreaterThan(0);
      // Reported counts must match the source notes.
      const sourceCounts: Record<SourceNoteType, number> = { tap: 0, hold: 0, slide: 0, double: 0, special: 0 };
      for (const n of raw.notes) sourceCounts[n.type]++;
      expect(raw.counts, `${rel} counts`).toEqual(sourceCounts);
      // Initial offset and progression metadata are part of the chart contract.
      expect(typeof raw.offset, `${rel} offset`).toBe('number');
      expect(Math.abs(raw.offset), `${rel} offset range`).toBeLessThanOrEqual(0.5);
      expect(Array.isArray(raw.sections), `${rel} sections`).toBe(true);
      expect(raw.sections.length, `${rel} sections`).toBeGreaterThan(0);
      let cursor = 0;
      for (const sec of raw.sections) {
        expect(sec.id.length && sec.name.fr.length && sec.name.en.length, `${rel} section ${sec.id}`).toBeTruthy();
        expect(sec.start, `${rel} section ${sec.id} start`).toBeCloseTo(cursor, 2);
        expect(sec.end, `${rel} section ${sec.id} end`).toBeGreaterThan(sec.start);
        expect(sec.endBar, `${rel} section ${sec.id} bars`).toBeGreaterThan(sec.startBar);
        cursor = sec.end;
      }
      expect(cursor, `${rel} sections cover the song`).toBeCloseTo(raw.duration, 2);
      if (rel !== catalog.tutorial.chart) {
        expect(raw.sections.map((s) => s.id), `${rel} sections`).toEqual(['intro', 'a', 'b', 'build', 'drop1', 'break', 'drop2', 'outro']);
        expect(raw.sections[0].startBar).toBe(0);
        expect(raw.sections[raw.sections.length - 1].endBar).toBe(46);
      }
      const ids = new Set<string>();
      let prevTime = -1;
      for (const n of raw.notes) {
        expect(ids.has(n.id), `${rel} duplicate id ${n.id}`).toBe(false);
        ids.add(n.id);
        expect(n.time, `${rel}/${n.id} time`).toBeGreaterThanOrEqual(0);
        expect(n.time, `${rel}/${n.id} sorted`).toBeGreaterThanOrEqual(prevTime);
        prevTime = n.time;
        expect(n.time, `${rel}/${n.id} before end`).toBeLessThan(raw.duration - 0.5);
        if (n.type === 'hold' || n.type === 'slide') {
          expect(typeof n.pad, `${rel}/${n.id} pad`).toBe('number');
          expect(n.pad! >= 0 && n.pad! <= 3, `${rel}/${n.id} pad range`).toBe(true);
          expect(n.end!, `${rel}/${n.id} end`).toBeGreaterThan(n.time);
          expect(n.end!, `${rel}/${n.id} end inside song`).toBeLessThan(raw.duration);
        }
        if (n.type === 'slide') {
          expect(n.to, `${rel}/${n.id} to`).not.toBe(n.pad);
          expect(n.to! >= 0 && n.to! <= 3, `${rel}/${n.id} to range`).toBe(true);
          expect(n.end! - n.time, `${rel}/${n.id} slide length`).toBeGreaterThanOrEqual(0.25);
          expect(n.end! - n.time, `${rel}/${n.id} slide length`).toBeLessThanOrEqual(1.2);
        }
        if (n.type === 'double') {
          expect(n.pads, `${rel}/${n.id} pads`).toHaveLength(2);
          expect(n.pads![0]).not.toBe(n.pads![1]);
        }
        if (n.type === 'tap' || n.type === 'special' || n.type === 'double') {
          // Simultaneous notes on the same pad are not allowed.
          const clash = raw.notes.find((m) => m !== n && Math.abs(m.time - n.time) < 0.08 && (
            (m.type === 'double' ? m.pads!.includes(n.pad!) : m.pad === n.pad) ||
            (n.type === 'double' && (m.type === 'double' ? m.pads!.some((p) => n.pads!.includes(p)) : n.pads!.includes(m.pad!)))
          ));
          expect(clash, `${rel}/${n.id} clashes with a note on the same pad`).toBeUndefined();
        }
      }
      // Holds and slides do not overlap notes on the same pad while active.
      for (const n of raw.notes) {
        if (n.type !== 'hold' && n.type !== 'slide') continue;
        const overlapping = raw.notes.find((m) => m !== n && m.time > n.time + 0.05 && m.time < (n.end ?? 0) - 0.02 && (
          (m.type === 'double' ? m.pads!.includes(n.pad!) : m.pad === n.pad)
        ));
        expect(overlapping, `${rel}/${n.id} overlap on pad ${n.pad}`).toBeUndefined();
      }
    }
  });

  it('tutorial teaches TAP, HOLD, SLIDE, DOUBLE and SPECIAL in order', () => {
    const raw = readJson<ChartFile>(path.join(CONTENT, 'charts/tutorial.json'));
    const parsed = parseChart(raw);
    expect(parsed.totalNotes).toBe(9);
    expect(parsed.source.notes).toHaveLength(8);
    expect(parsed.counts).toEqual({ tap: 4, hold: 1, slide: 1, double: 1, special: 1 });
    expect(parsed.specialNotes).toBe(1);
    const stepTypes = (raw.tutorialSteps ?? []).map((s) => s.noteType);
    for (const t of ['tap', 'hold', 'slide', 'double', 'special'] as SourceNoteType[]) {
      expect(stepTypes, `step for ${t}`).toContain(t);
    }
    expect(parsed.tutorialSteps.length).toBeGreaterThanOrEqual(5);
    for (const step of parsed.tutorialSteps) {
      expect(step.fr.length && step.en.length, `step ${step.at}`).toBeTruthy();
      expect(parsed.source.notes.some((n) => Math.abs(n.time - step.at) < 1.2), `step near a note at ${step.at}`).toBe(true);
    }
  });
});

describe('Integrated PULSE assets', () => {
  it('resolves every sprite, UI image and particle referenced by the game', () => {
    const assets = new Set<string>(flattenAssets({ SPRITES, PARTICLE_SPRITES, UI_IMAGES }));
    expect(assets.size).toBeGreaterThan(30);
    for (const rel of assets) {
      expect(exists(rel), rel).toBe(true);
      expect(fs.statSync(path.resolve(PUBLIC, rel)).size, rel).toBeGreaterThan(100);
    }
  });

  it('ships fonts and UI background art referenced in CSS', () => {
    for (const f of ['Unbounded.ttf', 'Outfit.ttf', 'Manrope.ttf', 'Sora.ttf']) {
      const file = path.resolve(PUBLIC, 'assets/pulse/Fonts', f);
      expect(fs.existsSync(file), f).toBe(true);
    }
    const css = fs.readFileSync(path.resolve(ROOT, 'src/styles/main.css'), 'utf8');
    const urls = [...css.matchAll(/url\(['"]?\/?(assets\/[^'")]+)['"]?\)/g)].map((m) => m[1]);
    expect(urls.length).toBeGreaterThan(0);
    for (const rel of urls) {
      expect(exists(rel), `CSS asset ${rel}`).toBe(true);
    }
  });

  it('includes the PWA manifest, service worker and install icons', () => {
    const manifest = readJson<{ name: string; display: string; orientation: string; icons: { src: string; sizes: string }[]; start_url: string }>(
      path.join(PUBLIC, 'manifest.webmanifest'),
    );
    expect(manifest.name).toContain('PULSE');
    expect(manifest.display).toBe('fullscreen');
    expect(manifest.orientation).toBe('landscape');
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
    for (const icon of manifest.icons) {
      const rel = icon.src.startsWith('/') ? icon.src.slice(1) : icon.src;
      expect(fs.existsSync(path.resolve(PUBLIC, rel)), icon.src).toBe(true);
    }
    expect(manifest.icons.some((i) => (i as { purpose?: string }).purpose === 'maskable')).toBe(true);
    expect(fs.existsSync(path.join(PUBLIC, 'sw.js'))).toBe(true);
    const html = fs.readFileSync(path.resolve(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('manifest.webmanifest');
    expect(html).toContain('viewport-fit=cover');
    expect(html).toContain('apple-touch-icon');
    expect(fs.existsSync(path.join(PUBLIC, 'apple-touch-icon.png'))).toBe(true);
  });

  it('service worker precaches only files that exist in public/', () => {
    const sw = fs.readFileSync(path.join(PUBLIC, 'sw.js'), 'utf8');
    // Extract every quoted relative path ('./...') from the preload lists.
    const rels = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
    expect(rels.length).toBeGreaterThan(30);
    for (const rel of rels) {
      if (rel === 'index.html') continue; // generated by Vite in dist/
      expect(fs.existsSync(path.resolve(PUBLIC, rel)), `SW cache ${rel}`).toBe(true);
    }
    // Every chart and every song must be listed for offline caching.
    for (const chart of fs.readdirSync(path.join(PUBLIC, 'content/charts'))) {
      expect(sw).toContain(`'${chart.replace(/\.json$/, '')}'`);
    }
    for (const song of readJson<{ songs: { music: string }[] }>(path.join(PUBLIC, 'content/songs.json')).songs) {
      expect(sw).toContain(`'${song.music.replace(/^music\//, '').replace(/\.mp3$/, '')}'`);
    }
  });
});
