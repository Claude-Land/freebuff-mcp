import type { AudioEngine } from './AudioEngine';

export type SfxName =
  | 'perfect'
  | 'great'
  | 'good'
  | 'miss'
  | 'hold'
  | 'slide'
  | 'special'
  | 'ui'
  | 'confirm'
  | 'back'
  | 'coin'
  | 'record'
  | 'rank'
  | 'tick'
  | 'count'
  | 'go';

/** Tiny synthesized sound effects, generated on the fly (no audio files). */
export class Sfx {
  private audio: AudioEngine;
  private noiseBuffer: AudioBuffer | null = null;
  private lastPlayed = new Map<SfxName, number>();

  constructor(audio: AudioEngine) {
    this.audio = audio;
  }

  private get ctx(): AudioContext | null {
    return this.audio.ctx;
  }

  private noise(): AudioBuffer | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 0.5);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    return this.noiseBuffer;
  }

  private tone(
    freq: number,
    dur: number,
    opts: { type?: OscillatorType; vol?: number; when?: number; endFreq?: number; attack?: number } = {},
  ): void {
    const ctx = this.ctx;
    if (!ctx || !this.audio.sfxGain) return;
    const t0 = opts.when ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type ?? 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (opts.endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, opts.endFreq), t0 + dur);
    const vol = Math.max(0.0001, opts.vol ?? 0.15);
    const att = Math.min(opts.attack ?? 0.005, dur * 0.5);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(this.audio.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        /* ignore */
      }
    };
  }

  private noiseSweep(dur: number, f0: number, f1: number, vol = 0.12, when?: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.audio.sfxGain) return;
    const buf = this.noise();
    if (!buf) return;
    const t0 = when ?? ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.audio.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        g.disconnect();
      } catch {
        /* ignore */
      }
    };
  }

  play(name: SfxName, when?: number): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    // Light throttle for repeated hits on the same frame.
    const now = ctx.currentTime;
    if (!when) {
      const last = this.lastPlayed.get(name) ?? -1;
      if (now - last < 0.018) return;
      this.lastPlayed.set(name, now);
    }
    const t = when ?? now;
    switch (name) {
      case 'perfect':
        this.tone(1318.51, 0.11, { type: 'triangle', vol: 0.12, when: t });
        this.tone(1760, 0.09, { type: 'sine', vol: 0.07, when: t + 0.01 });
        this.noiseSweep(0.06, 4200, 6800, 0.035, t);
        break;
      case 'great':
        this.tone(1046.5, 0.1, { type: 'triangle', vol: 0.11, when: t });
        this.tone(1318.51, 0.07, { type: 'sine', vol: 0.05, when: t + 0.01 });
        break;
      case 'good':
        this.tone(783.99, 0.09, { type: 'sine', vol: 0.09, when: t });
        break;
      case 'miss':
        this.tone(150, 0.14, { type: 'sine', vol: 0.11, when: t, endFreq: 70 });
        this.tone(98, 0.16, { type: 'triangle', vol: 0.06, when: t });
        break;
      case 'hold':
        this.tone(660, 0.045, { type: 'sine', vol: 0.06, when: t });
        break;
      case 'slide':
        this.noiseSweep(0.18, 800, 2600, 0.09, t);
        this.tone(587.33, 0.12, { type: 'sine', vol: 0.05, when: t, endFreq: 880 });
        break;
      case 'special':
        [1046.5, 1318.51, 1567.98, 2093].forEach((f, i) =>
          this.tone(f, 0.24, { type: 'triangle', vol: 0.075, when: t + i * 0.035 }),
        );
        this.noiseSweep(0.3, 2500, 7000, 0.05, t);
        break;
      case 'ui':
        this.tone(560, 0.045, { type: 'sine', vol: 0.06, when: t });
        break;
      case 'confirm':
        this.tone(659.25, 0.08, { type: 'triangle', vol: 0.08, when: t });
        this.tone(987.77, 0.1, { type: 'triangle', vol: 0.075, when: t + 0.06 });
        break;
      case 'back':
        this.tone(440, 0.07, { type: 'sine', vol: 0.06, when: t });
        this.tone(329.63, 0.09, { type: 'sine', vol: 0.05, when: t + 0.05 });
        break;
      case 'coin':
        this.tone(1567.98, 0.07, { type: 'triangle', vol: 0.08, when: t });
        this.tone(2093, 0.1, { type: 'triangle', vol: 0.07, when: t + 0.055 });
        break;
      case 'record':
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) =>
          this.tone(f, 0.24, { type: 'triangle', vol: 0.08, when: t + i * 0.075 }),
        );
        break;
      case 'rank':
        [523.25, 659.25, 783.99, 987.77, 1318.51].forEach((f, i) =>
          this.tone(f, 0.42, { type: 'triangle', vol: 0.065, when: t + i * 0.045 }),
        );
        break;
      case 'tick':
        this.tone(1320, 0.035, { type: 'sine', vol: 0.12, when: t });
        this.noiseSweep(0.025, 3000, 4200, 0.03, t);
        break;
      case 'count':
        this.tone(659.25, 0.07, { type: 'sine', vol: 0.08, when: t });
        break;
      case 'go':
        this.tone(987.77, 0.15, { type: 'triangle', vol: 0.1, when: t });
        break;
    }
  }
}
