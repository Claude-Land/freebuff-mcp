/**
 * Audio engine: Web Audio for gameplay (sample-accurate clock) and an
 * HTMLAudioElement for lightweight song previews in menus.
 */
export interface AudioSettings {
  musicVolume: number;
  sfxVolume: number;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  master: GainNode | null = null;
  musicGain: GainNode | null = null;
  sfxGain: GainNode | null = null;
  private source: AudioBufferSourceNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private startedAt = 0;
  private trackDuration = 0;
  private playing = false;
  private pausedFlag = false;
  private leadIn = 0;
  private volumes: AudioSettings = { musicVolume: 0.8, sfxVolume: 0.8 };
  private previewAudio: HTMLAudioElement | null = null;
  private previewTimeout: number | null = null;
  private previewUrl: string | null = null;
  private unlocked = false;
  onTrackEnded: (() => void) | null = null;

  /** Create/resume the AudioContext. Must be called from a user gesture. */
  async ensureContext(): Promise<AudioContext> {
    if (!this.ctx) {
      const Ctor: typeof AudioContext | undefined =
        window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) throw new Error('Web Audio non pris en charge');
      // iOS: play even when the ringer switch is on silent (AudioSession API, Safari 16.4+).
      try {
        const nav = navigator as Navigator & { audioSession?: { type?: string } };
        if (nav.audioSession) nav.audioSession.type = 'playback';
      } catch {
        /* not supported */
      }
      this.ctx = new Ctor({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.004;
      comp.release.value = 0.18;
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.musicGain.connect(this.master);
      this.sfxGain.connect(this.master);
      this.master.connect(comp);
      comp.connect(this.ctx.destination);
      this.applyVolumes();
    }
    if (this.ctx.state === 'suspended' && !this.pausedFlag) {
      // Resume can stay pending until a user gesture: never block loading on it.
      try {
        await Promise.race([
          this.ctx.resume().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 300)),
        ]);
      } catch {
        /* ignore */
      }
    }
    if (this.ctx.state === 'running') this.unlock();
    return this.ctx;
  }

  /** iOS/Android: a silent 1-sample source inside a gesture unlocks audio output. */
  private unlock(): void {
    if (this.unlocked || !this.ctx) return;
    this.unlocked = true;
    try {
      const src = this.ctx.createBufferSource();
      src.buffer = this.ctx.createBuffer(1, 1, this.ctx.sampleRate);
      src.connect(this.ctx.destination);
      src.start(0);
    } catch {
      /* ignore */
    }
  }

  /** Hardware output latency (seconds), used so visuals match what the player hears. */
  private outputLatency(): number {
    const ctx = this.ctx as (AudioContext & { outputLatency?: number }) | null;
    const v = ctx?.outputLatency;
    return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.min(v, 0.5) : 0;
  }

  setVolumes(v: Partial<AudioSettings>): void {
    this.volumes = { ...this.volumes, ...v };
    this.applyVolumes();
    if (this.previewAudio) this.previewAudio.volume = Math.max(0, Math.min(1, this.volumes.musicVolume * 0.85));
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.musicGain || !this.sfxGain) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(this.volumes.musicVolume, t, 0.015);
    this.sfxGain.gain.setTargetAtTime(this.volumes.sfxVolume, t, 0.015);
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  get isPaused(): boolean {
    return this.pausedFlag;
  }

  /** Current audio context time (seconds). */
  now(): number {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  /** Load and cache a decoded track. Keeps only the most recent few buffers. */
  async loadTrack(url: string): Promise<AudioBuffer> {
    const cached = this.buffers.get(url);
    if (cached) return cached;
    const ctx = await this.ensureContext();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Audio introuvable: ${url}`);
    const data = await res.arrayBuffer();
    const buffer = await ctx.decodeAudioData(data);
    // Keep at most 2 decoded tracks in memory (each can be ~35 MB PCM).
    if (this.buffers.size >= 2) {
      const firstKey = this.buffers.keys().next().value;
      if (firstKey) this.buffers.delete(firstKey);
    }
    this.buffers.set(url, buffer);
    return buffer;
  }

  /** Decode without caching (used for preloading or validation). */
  async decode(url: string): Promise<AudioBuffer> {
    const ctx = await this.ensureContext();
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Audio introuvable: ${url}`);
    return ctx.decodeAudioData(await res.arrayBuffer());
  }

  /**
   * Start a track after `leadIn` seconds. Chart time 0 is the first sample of
   * the audio; during the lead-in the chart clock is negative.
   */
  async startTrack(url: string, leadIn = 2.4): Promise<AudioBuffer> {
    const ctx = await this.ensureContext();
    this.stopTrack(true);
    this.pausedFlag = false;
    if (ctx.state === 'suspended') {
      // Never hang if the browser blocks resume without a user gesture.
      try {
        await Promise.race([
          ctx.resume().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 300)),
        ]);
      } catch {
        /* ignore */
      }
    }
    const buffer = await this.loadTrack(url);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.musicGain!);
    this.source = src;
    this.trackDuration = buffer.duration;
    this.leadIn = leadIn;
    this.startedAt = ctx.currentTime + leadIn;
    this.playing = true;
    src.onended = () => {
      if (this.source === src) {
        this.playing = false;
        this.source = null;
        this.onTrackEnded?.();
      }
    };
    src.start(this.startedAt);
    if (ctx.state === 'running') this.unlock();
    if (this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
      this.musicGain.gain.setValueAtTime(this.volumes.musicVolume, ctx.currentTime);
    }
    return buffer;
  }

  /**
   * Chart time in seconds: negative during the lead-in, 0 when the first
   * sample is heard. Output latency is subtracted so notes hit the ear, not
   * the audio graph clock (important on phone speakers and Bluetooth).
   */
  clock(): number {
    if (!this.ctx) return -this.leadIn;
    return this.ctx.currentTime - this.startedAt - this.outputLatency();
  }

  get duration(): number {
    return this.trackDuration;
  }

  async pause(): Promise<void> {
    if (!this.ctx || !this.playing || this.pausedFlag) return;
    this.pausedFlag = true;
    try {
      await this.ctx.suspend();
    } catch {
      /* ignore */
    }
  }

  async resume(): Promise<void> {
    if (!this.ctx || !this.playing) return;
    this.pausedFlag = false;
    if (this.ctx.state === 'running') return;
    try {
      // Bounded so a blocked resume can never freeze the pause menu.
      await Promise.race([
        this.ctx.resume().catch(() => undefined),
        new Promise<void>((resolve) => setTimeout(resolve, 800)),
      ]);
    } catch {
      /* ignore */
    }
    if ((this.ctx.state as string) === 'running') this.unlock();
  }

  /** Fade the music bus out over `seconds` (used at the end of a song). */
  fadeOut(seconds = 0.7): void {
    if (!this.ctx || !this.musicGain) return;
    const t = this.ctx.currentTime;
    const g = this.musicGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.max(0.0001, g.value), t);
    g.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, seconds));
  }

  /** Stop gameplay audio immediately (or silently). */
  stopTrack(silent = false): void {
    const ctx = this.ctx;
    if (this.source) {
      try {
        this.source.onended = null;
        this.source.stop();
      } catch {
        /* already stopped */
      }
      try {
        this.source.disconnect();
      } catch {
        /* ignore */
      }
      this.source = null;
    }
    if (silent && this.pausedFlag && ctx) {
      this.pausedFlag = false;
      void ctx.resume().catch(() => undefined);
    }
    this.playing = false;
    this.pausedFlag = false;
    if (ctx && this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
      this.musicGain.gain.setValueAtTime(this.volumes.musicVolume, ctx.currentTime);
    }
  }

  /* ------------------------- Menu preview playback ------------------------- */

  async playPreview(url: string, startSec: number, lengthSec = 12): Promise<void> {
    this.stopPreview();
    try {
      const audio = new Audio();
      audio.preload = 'auto';
      audio.src = url;
      audio.volume = Math.max(0, Math.min(1, this.volumes.musicVolume * 0.85));
      this.previewAudio = audio;
      const seek = () => {
        try {
          audio.currentTime = Math.max(0, startSec);
        } catch {
          /* metadata not ready yet */
        }
      };
      // iOS ignores currentTime before metadata is loaded: seek again when ready.
      audio.addEventListener('loadedmetadata', seek, { once: true });
      await audio.play();
      if (audio.readyState >= 1) seek();
      this.previewUrl = url;
      this.previewTimeout = window.setTimeout(() => this.stopPreview(), lengthSec * 1000);
    } catch {
      // Autoplay / decode failure is non-fatal for the menu preview.
      this.stopPreview();
    }
  }

  stopPreview(): void {
    if (this.previewTimeout !== null) {
      clearTimeout(this.previewTimeout);
      this.previewTimeout = null;
    }
    if (this.previewAudio) {
      try {
        this.previewAudio.pause();
        this.previewAudio.removeAttribute('src');
        this.previewAudio.load();
      } catch {
        /* ignore */
      }
      this.previewAudio = null;
    }
    this.previewUrl = null;
  }

  get previewingUrl(): string | null {
    return this.previewUrl;
  }

  dispose(): void {
    this.stopPreview();
    this.stopTrack(true);
    if (this.ctx) void this.ctx.close().catch(() => undefined);
    this.ctx = null;
  }
}

export const audioEngine = new AudioEngine();
