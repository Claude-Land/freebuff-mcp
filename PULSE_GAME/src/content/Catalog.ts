import type { ChartFile, SongCatalogFile, SongDef, TutorialDef } from '../core/types';
import { parseChart, type ParsedChart } from '../gameplay/ChartRuntime';

export class Catalog {
  songs: SongDef[] = [];
  tutorial!: TutorialDef;
  private songMap = new Map<string, SongDef>();
  private chartCache = new Map<string, ChartFile>();
  private parsedCache = new Map<string, ParsedChart>();

  async load(): Promise<void> {
    const res = await fetch('content/songs.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Impossible de charger songs.json (${res.status})`);
    const data = (await res.json()) as SongCatalogFile;
    if (!data || !Array.isArray(data.songs) || !data.tutorial) throw new Error('Catalogue invalide');
    this.songs = data.songs;
    this.tutorial = data.tutorial;
    this.songMap = new Map(this.songs.map((s) => [s.id, s]));
  }

  song(id: string): SongDef | undefined {
    return this.songMap.get(id);
  }

  async chart(path: string): Promise<ChartFile> {
    const cached = this.chartCache.get(path);
    if (cached) return cached;
    const res = await fetch(`content/${path}`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Chart introuvable: ${path}`);
    const raw = (await res.json()) as ChartFile;
    this.chartCache.set(path, raw);
    return raw;
  }

  async parsedChart(path: string): Promise<ParsedChart> {
    const cached = this.parsedCache.get(path);
    if (cached) return cached;
    const raw = await this.chart(path);
    const parsed = parseChart(raw);
    this.parsedCache.set(path, parsed);
    return parsed;
  }

  /** Return fresh runtime notes for a new play (chart metadata cached, notes copied). */
  async freshChart(path: string): Promise<ParsedChart> {
    const raw = await this.chart(path);
    return parseChart(raw);
  }

  async tutorialChart(): Promise<ParsedChart> {
    return parseChart(await this.chart(this.tutorial.chart));
  }

  chartPath(songId: string, difficulty: string): string {
    if (songId === 'tutorial') return this.tutorial.chart;
    const s = this.song(songId);
    const ref = s?.charts[difficulty];
    if (!ref) throw new Error(`Difficulté inconnue: ${songId}/${difficulty}`);
    return ref.file;
  }
}
