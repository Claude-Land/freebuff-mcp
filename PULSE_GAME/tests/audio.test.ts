import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '../src/audio/AudioEngine';

class FakeParam {
  value = 1;
  events: { type: string; value: number; time: number }[] = [];
  setTargetAtTime(v: number, t: number): void { this.events.push({ type: 'target', value: v, time: t }); this.value = v; }
  cancelScheduledValues(t: number): void { this.events.push({ type: 'cancel', value: 0, time: t }); }
  setValueAtTime(v: number, t: number): void { this.events.push({ type: 'set', value: v, time: t }); this.value = v; }
  exponentialRampToValueAtTime(v: number, t: number): void { this.events.push({ type: 'ramp', value: v, time: t }); this.value = v; }
}

class FakeNode {
  connect(dest: unknown): unknown { return dest; }
  disconnect(): void { /* no links to drop */ }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeCompressor extends FakeNode {
  threshold = new FakeParam();
  knee = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
}

class FakeBuffer {
  constructor(readonly duration: number) {}
  getChannelData(): Float32Array { return new Float32Array(1); }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  onended: (() => void) | null = null;
  startAt: number | null = null;
  startOffset: number | null = null;
  stopAt: number[] = [];
  start(when = 0, offset = 0): void { this.startAt = when; this.startOffset = offset; }
  stop(when = 0): void { this.stopAt.push(when); }
  finish(): void { this.onended?.(); }
}

class FakeAudioContext {
  static last: FakeAudioContext | null = null;
  static blockNextResume = false;
  state: 'suspended' | 'running' | 'closed' = 'suspended';
  currentTime = 0;
  sampleRate = 48000;
  destination = {};
  sources: FakeSource[] = [];
  gains: FakeGain[] = [];
  resumeCalls = 0;
  suspendCalls = 0;
  blockResume = false;
  private pendingResume: (() => void) | null = null;

  constructor(_options?: unknown) {
    FakeAudioContext.last = this;
    this.blockResume = FakeAudioContext.blockNextResume;
    FakeAudioContext.blockNextResume = false;
  }

  createGain(): FakeGain {
    const g = new FakeGain();
    this.gains.push(g);
    return g;
  }

  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }

  createBufferSource(): FakeSource {
    const s = new FakeSource();
    this.sources.push(s);
    return s;
  }

  createBuffer(_channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(length / sampleRate);
  }

  async decodeAudioData(data: ArrayBuffer): Promise<FakeBuffer> {
    const tag = new Uint8Array(data)[0] ?? 0;
    return new FakeBuffer(60 + tag);
  }

  resume(): Promise<void> {
    this.resumeCalls += 1;
    if (this.blockResume) {
      return new Promise<void>((resolve) => {
        this.pendingResume = () => {
          this.state = 'running';
          resolve();
        };
      });
    }
    this.state = 'running';
    return Promise.resolve();
  }

  suspend(): Promise<void> {
    this.suspendCalls += 1;
    this.state = 'suspended';
    return Promise.resolve();
  }

  /** Simulates the browser finally accepting a previously blocked resume. */
  allowResume(): void {
    const resolve = this.pendingResume;
    this.pendingResume = null;
    resolve?.();
  }

  advance(seconds: number): void {
    this.currentTime += seconds;
  }
}

const TAG_SLOW = 1;
const TAG_FAST = 2;
const TAG_OTHER = 3;

let fetchMock: ReturnType<typeof vi.fn>;
let releaseSlowFetch: (() => void) | null = null;

function audioResponse(tag: number): { ok: boolean; status: number; arrayBuffer: () => Promise<ArrayBuffer> } {
  return {
    ok: true,
    status: 200,
    arrayBuffer: async () => new Uint8Array([tag]).buffer,
  };
}

async function newEngine(): Promise<{ engine: AudioEngine; ctx: FakeAudioContext }> {
  const engine = new AudioEngine();
  await engine.ensureContext();
  const ctx = FakeAudioContext.last;
  if (!ctx) throw new Error('AudioContext not created');
  return { engine, ctx };
}

function musicGain(engine: AudioEngine): FakeParam {
  return engine.musicGain!.gain as unknown as FakeParam;
}

/** Track sources only (the silent one-sample unlock source has a tiny buffer). */
function tracks(ctx: FakeAudioContext): FakeSource[] {
  return ctx.sources.filter((s) => (s.buffer?.duration ?? 0) > 1);
}

beforeEach(() => {
  FakeAudioContext.last = null;
  FakeAudioContext.blockNextResume = false;
  releaseSlowFetch = null;
  vi.stubGlobal('window', { AudioContext: FakeAudioContext });
  fetchMock = vi.fn(async (url: string | URL | Request) => {
    const u = String(url);
    if (u === 'slow') {
      return new Promise((resolve) => {
        releaseSlowFetch = () => resolve(audioResponse(TAG_SLOW));
      });
    }
    if (u === 'fast') return audioResponse(TAG_FAST);
    return audioResponse(TAG_OTHER);
  });
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('AudioEngine track lifecycle', () => {
  it('replaces the current source when a new track starts (no double playback)', async () => {
    const { engine, ctx } = await newEngine();
    await engine.startTrack('first', 2.4);
    expect(tracks(ctx)).toHaveLength(1);
    const first = tracks(ctx)[0];
    expect(first.startAt).toBeCloseTo(2.4, 5);
    expect(engine.isPlaying).toBe(true);

    ctx.advance(1);
    await engine.startTrack('second', 2.4);
    expect(tracks(ctx)).toHaveLength(2);
    expect(first.onended).toBeNull();
    expect(first.stopAt).toHaveLength(1);
    expect(tracks(ctx)[1].buffer?.duration).toBe(60 + TAG_OTHER);
    expect(engine.isPlaying).toBe(true);

    engine.stopTrack();
    expect(tracks(ctx)[1].stopAt).toHaveLength(1);
    expect(engine.isPlaying).toBe(false);
    expect(engine.isPaused).toBe(false);
  });

  it('does not start a stale pending track after a newer start', async () => {
    const { engine, ctx } = await newEngine();
    const slow = engine.startTrack('slow', 2.4);
    slow.catch(() => undefined);
    for (let i = 0; i < 20 && !releaseSlowFetch; i++) await Promise.resolve();
    expect(releaseSlowFetch).not.toBeNull();
    const fast = engine.startTrack('fast', 2.4);
    await fast;
    expect(tracks(ctx)).toHaveLength(1);
    expect(tracks(ctx)[0].buffer?.duration).toBe(60 + TAG_FAST);
    releaseSlowFetch!();
    await expect(slow).rejects.toMatchObject({ name: 'AbortError' });
    expect(tracks(ctx)).toHaveLength(1);
    expect(engine.isPlaying).toBe(true);
  });

  it('skips the MP3 encoder delay so chart time 0 is the first audible beat', async () => {
    const { engine, ctx } = await newEngine();
    // 'fast' decodes to 62 s: longer than the 61.98 s chart -> padding is still in the buffer.
    await engine.startTrack('fast', 2.4, 61.98);
    const src = tracks(ctx)[0];
    expect(src.startAt).toBeCloseTo(2.4, 5);
    expect(src.startOffset).toBeCloseTo(1105 / 44100, 6);
    ctx.advance(2.4 + 10);
    expect(engine.clock()).toBeCloseTo(10, 5);
    expect(engine.duration).toBeCloseTo(62 - 1105 / 44100, 5);

    // A decoder that already trims the padding returns the exact chart length: no extra skip.
    engine.stopTrack(true);
    await engine.startTrack('first', 2.4, 63);
    expect(tracks(ctx)[1].startOffset).toBe(0);
  });

  it('fades out and stops the source at the end of the song without JS timers', async () => {
    const { engine, ctx } = await newEngine();
    let ended = 0;
    engine.onTrackEnded = () => { ended += 1; };
    await engine.startTrack('first', 2.4);
    ctx.advance(78);
    const src = tracks(ctx)[0];

    engine.fadeOutAndStop(0.3);
    expect(engine.isPlaying).toBe(false);
    expect(engine.isPaused).toBe(false);
    expect(src.stopAt.at(-1)).toBeCloseTo(78.3, 5);
    const ramp = musicGain(engine).events.at(-1);
    expect(ramp).toMatchObject({ type: 'ramp', value: 0.0001 });
    expect(ramp?.time).toBeCloseTo(78.3, 5);

    // The browser fires ended when the scheduled stop is reached.
    src.finish();
    expect(ended).toBe(1);
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'set', value: 0.8 });
    expect(engine.isPlaying).toBe(false);
  });

  it('lets a new track or an explicit stop cancel a fade in progress', async () => {
    const { engine, ctx } = await newEngine();
    await engine.startTrack('first', 2.4);
    ctx.advance(10);
    const first = tracks(ctx)[0];
    engine.fadeOutAndStop(0.3);
    await engine.startTrack('second', 2.4);
    expect(first.onended).toBeNull();
    expect(first.stopAt.length).toBeGreaterThanOrEqual(2); // scheduled end + immediate stop
    expect(tracks(ctx)).toHaveLength(2);
    expect(engine.isPlaying).toBe(true);
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'set', value: 0.8 });

    ctx.advance(1);
    const second = tracks(ctx)[1];
    engine.fadeOutAndStop(0.3);
    engine.stopTrack(true);
    expect(second.stopAt.length).toBeGreaterThanOrEqual(2);
    expect(engine.isPlaying).toBe(false);
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'set', value: 0.8 });
  });
});

describe('AudioEngine pause, resume and blocked audio', () => {
  it('freezes the musical clock while paused and resumes at the same position', async () => {
    const { engine, ctx } = await newEngine();
    await engine.startTrack('first', 2.4);
    ctx.advance(5);
    expect(engine.clock()).toBeCloseTo(2.6, 5);

    const before = engine.clock();
    await engine.pause();
    expect(engine.isPaused).toBe(true);
    expect(ctx.state).toBe('suspended');
    expect(engine.clock()).toBe(before);

    await engine.resume();
    expect(engine.isPaused).toBe(false);
    expect(ctx.state).toBe('running');
    expect(engine.clock()).toBeCloseTo(before, 5);
    ctx.advance(0.5);
    expect(engine.clock()).toBeCloseTo(before + 0.5, 5);
  });

  it('stays paused when the browser blocks resume, and freezes a late resume', async () => {
    vi.useFakeTimers();
    const { engine, ctx } = await newEngine();
    await engine.startTrack('first', 2.4);
    ctx.advance(3);
    await engine.pause();
    const before = engine.clock();
    const suspendsAfterPause = ctx.suspendCalls;

    ctx.blockResume = true;
    const resuming = engine.resume();
    await vi.advanceTimersByTimeAsync(800);
    await resuming;
    expect(engine.isPaused).toBe(true);
    expect(ctx.state).toBe('suspended');
    expect(engine.clock()).toBe(before);

    // The pending resume resolves later (slow device): the track must be frozen again.
    ctx.allowResume();
    await Promise.resolve();
    await Promise.resolve();
    expect(ctx.suspendCalls).toBe(suspendsAfterPause + 1);
    expect(ctx.state).toBe('suspended');
    expect(engine.isPaused).toBe(true);
    expect(engine.clock()).toBe(before);

    // A later attempt, now allowed by the browser, succeeds.
    ctx.blockResume = false;
    await engine.resume();
    expect(engine.isPaused).toBe(false);
    expect(ctx.state).toBe('running');
  });

  it('returns a suspended context without hanging before the first user interaction', async () => {
    vi.useFakeTimers();
    FakeAudioContext.blockNextResume = true;
    const engine = new AudioEngine();
    const pending = engine.ensureContext();
    await vi.advanceTimersByTimeAsync(300);
    const ctx = (await pending) as unknown as FakeAudioContext;
    expect(ctx.state).toBe('suspended');
    expect(ctx.resumeCalls).toBe(1);
    expect(engine.isPlaying).toBe(false);
  });

  it('keeps music and effects silent at volume zero and restores them', async () => {
    const { engine, ctx } = await newEngine();
    engine.setVolumes({ musicVolume: 0, sfxVolume: 0 });
    await engine.startTrack('first', 2.4);
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'set', value: 0 });
    expect(engine.musicGain?.gain.value).toBe(0);
    ctx.advance(4);
    expect(() => engine.fadeOutAndStop(0.3)).not.toThrow();
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'ramp', value: 0.0001 });

    engine.setVolumes({ musicVolume: 0.8, sfxVolume: 0.8 });
    expect(engine.musicGain?.gain.value).toBe(0.8);
    await engine.startTrack('second', 2.4);
    expect(musicGain(engine).events.at(-1)).toMatchObject({ type: 'set', value: 0.8 });
  });
});
