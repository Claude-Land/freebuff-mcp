import type { Screen, ScreenCtx } from '../App';
import type { DifficultyKey, LocalizedText, PlayResult, SongDef, TutorialDef } from '../../core/types';
import { clamp, formatInt, formatPercent, formatSignedMs, formatTime, recordDeltaDisplay } from '../../core/utils';
import { images, PARTICLE_SPRITES, SPRITES, UI_IMAGES } from '../../core/Assets';
import { GameplayEngine, type JudgeEvent } from '../../gameplay/GameplayEngine';
import { multiplierForCombo } from '../../gameplay/ScoreSystem';
import type { ParsedChart } from '../../gameplay/ChartRuntime';
import { GameRenderer, type RenderMeta } from '../../render/Renderer';
import { InputManager } from '../../gameplay/InputManager';
import { settingsStore } from '../../settings/Settings';
import { t } from '../i18n';
import { el, clear, icon, toast } from '../dom';

const LEAD_IN = 2.4;
const LOAD_TIMEOUT_MS = 15000;

interface GameParams {
  songId?: string;
  difficulty?: string;
  tutorial?: boolean;
}

type GameState = 'loading' | 'ready' | 'starting' | 'playing' | 'paused' | 'ending' | 'ended' | 'error';

export class GameScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private canvas!: HTMLCanvasElement;
  private renderer!: GameRenderer;
  private input!: InputManager;
  private engine: GameplayEngine | null = null;
  private params: GameParams = {};
  private state: GameState = 'loading';
  private isTutorial = false;
  private tutorialDef: TutorialDef | null = null;
  private song: SongDef | null = null;
  private difficulty: DifficultyKey = 'normal';
  private chartPath = '';
  private musicUrl = '';
  private parsed: ParsedChart | null = null;
  private meta!: RenderMeta;
  private raf = 0;
  private lastTs = 0;
  private offsetSec = 0;
  private endAt = 0;
  private currentTime = -LEAD_IN;
  private keepAudio = false;
  private cancelled = false;
  private timers = new Set<number>();
  private lastMilestone = 0;
  private lastHintIndex = -1;
  private lastCountLabel = '';
  private lastJudgmentTimer: number | null = null;
  private bestScore = 0;
  private recordBeaten = false;
  private resuming = false;
  private loadTimer: number | null = null;
  private loadReject: ((err: Error) => void) | null = null;
  private accent = '#7C4DFF';
  private accent2 = '#22D3EE';
  private intensity = 1;
  private particleFactor = 1;
  private wakeLock: { release: () => Promise<void> } | null = null;
  private boundCtx: AudioContext | null = null;
  private adaptiveStage = 0;
  private fpsFrames = 0;
  private fpsStart = 0;

  // DOM refs
  private hud!: HTMLElement;
  private scoreVal!: HTMLElement;
  private accVal!: HTMLElement;
  private recordDelta!: HTMLElement;
  private comboWrap!: HTMLElement;
  private comboVal!: HTMLElement;
  private multImg!: HTMLImageElement;
  private flameImg!: HTMLImageElement;
  private comboBadgeWrap!: HTMLElement;
  private progressFill!: HTMLElement;
  private progressText!: HTMLElement;
  private judgmentPop!: HTMLElement;
  private judgmentImg!: HTMLImageElement;
  private deltaLabel!: HTMLElement;
  private hintBar!: HTMLElement;
  private hintPill!: HTMLElement;
  private hintText!: HTMLElement;
  private countdownWrap!: HTMLElement;
  private countdownNum!: HTMLElement;
  private countdownSong!: HTMLElement;
  private loadingOverlay!: HTMLElement;
  private loadingFill!: HTMLElement;
  private loadingLabel!: HTMLElement;
  private startOverlay!: HTMLElement;
  private pauseOverlay!: HTMLElement;
  private errorOverlay!: HTMLElement;
  private hintTutorialChip!: HTMLElement;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    this.params = (ctx.params ?? {}) as GameParams;
    this.isTutorial = Boolean(this.params.tutorial);
    this.cancelled = false;
    this.keepAudio = false;
    this.state = 'loading';
    this.buildDom();
    this.bindGlobal();
    void this.init();
  }

  unmount(): void {
    this.cancelled = true;
    this.state = 'ended';
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
    if (this.lastJudgmentTimer !== null) clearTimeout(this.lastJudgmentTimer);
    if (this.loadTimer !== null) {
      clearTimeout(this.loadTimer);
      this.loadTimer = null;
    }
    const rejectLoad = this.loadReject;
    this.loadReject = null;
    rejectLoad?.(new Error('Chargement annulé'));
    this.input?.detach();
    this.unbindGlobal();
    this.releaseWakeLock();
    if (!this.keepAudio) this.app.audio.stopTrack(true);
  }

  /* ------------------------------- DOM setup ------------------------------- */

  private buildDom(): void {
    const root = this.root;
    clear(root);
    root.classList.add('game-screen');

    this.canvas = el('canvas', { class: 'game-canvas', id: 'game-canvas', 'aria-label': 'PULSE gameplay' });

    this.scoreVal = el('span', { class: 'hud-score-value' }, '0000000');
    this.accVal = el('span', { class: 'hud-acc-pill' }, '100.00%');
    this.comboVal = el('span', { class: 'hud-combo-value' }, '0');
    this.multImg = el('img', { class: 'hud-mult-img', alt: '', draggable: 'false' });
    this.flameImg = el('img', { class: 'hud-flame', alt: '', src: UI_IMAGES.comboFlame, draggable: 'false' });
    this.comboBadgeWrap = el('span', { class: 'hud-combo-badge' });
    this.comboWrap = el('div', { class: 'hud-combo' }, [
      el('div', { class: 'hud-combo-main' }, [this.flameImg, this.comboVal]),
      el('div', { class: 'hud-combo-label' }, t('game.combo')),
      this.comboBadgeWrap,
    ]);

    this.recordDelta = el('span', { class: 'hud-score-delta hidden' }, '');
    const scoreBox = el('div', { class: 'hud-score' }, [
      el('div', { class: 'hud-caption' }, t('game.score')),
      this.scoreVal,
      el('div', { class: 'hud-score-meta' }, [this.accVal, this.recordDelta]),
    ]);

    this.progressFill = el('div', { class: 'hud-progress-fill' });
    this.progressText = el('span', { class: 'hud-progress-text' }, `0:00 / 0:00`);
    const pauseBtn = el(
      'button',
      { class: 'hud-pause-btn', type: 'button', 'aria-label': t('game.pause'), title: t('game.pause'), onClick: () => this.togglePause() },
      icon('pause', 'icon', ''),
    );
    const skipBtn = this.isTutorial
      ? el('button', {
          class: 'hud-skip glass', type: 'button',
          onClick: () => {
            this.app.sfx.play('back');
            this.app.audio.stopTrack(true);
            this.keepAudio = true;
            void this.app.navigate('home', {}, { replace: true });
          },
        }, t('game.skipTutorial'))
      : null;

    const rightBox = el('div', { class: 'hud-right' }, [
      el('div', { class: 'hud-progress-wrap' }, [
        el('div', { class: 'hud-progress-track' }, this.progressFill),
        el('div', { class: 'hud-progress-row' }, [
          el('span', { class: 'hud-song-name' }, this.isTutorial ? `${t('game.tutorial')} · First Pulse` : ''),
          this.progressText,
        ]),
      ]),
      el('div', { class: 'hud-top-buttons' }, [skipBtn, pauseBtn]),
    ]);

    this.hintTutorialChip = el('span', { class: 'hud-tutorial-chip' }, t('game.tutorial'));
    if (this.isTutorial) this.scoreVal.parentElement?.prepend(this.hintTutorialChip);

    this.judgmentImg = el('img', { class: 'judgment-img', alt: '', draggable: 'false' });
    this.deltaLabel = el('span', { class: 'judgment-delta' }, '');
    this.judgmentPop = el('div', { class: 'judgment-pop' }, [this.judgmentImg, this.deltaLabel]);

    this.hintPill = el('span', { class: 'hint-pill' }, 'TAP');
    this.hintText = el('span', { class: 'hint-text' }, '');
    this.hintBar = el('div', { class: 'tutorial-hint hidden' }, [this.hintPill, this.hintText]);

    this.countdownNum = el('span', { class: 'countdown-num' }, '');
    this.countdownSong = el('span', { class: 'countdown-song' }, '');
    this.countdownWrap = el('div', { class: 'countdown hidden' }, [
      el('div', { class: 'countdown-card' }, [
        el('span', { class: 'countdown-kicker' }, t('game.getReady')),
        this.countdownSong,
        this.countdownNum,
      ]),
    ]);

    this.hud = el('div', { class: 'game-hud' }, [
      el('div', { class: 'hud-top' }, [scoreBox, this.comboWrap, rightBox]),
      this.judgmentPop,
      this.hintBar,
    ]);

    /* Overlays */
    this.loadingFill = el('div', { class: 'bar-fill' });
    this.loadingLabel = el('div', { class: 'game-loading-label' }, t('game.loading'));
    this.loadingOverlay = el('div', { class: 'game-overlay loading-overlay' }, [
      el('div', { class: 'game-loading-card' }, [
        el('img', { class: 'game-loading-orb', src: 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png', alt: '' }),
        this.loadingLabel,
        el('div', { class: 'bar game-loading-bar' }, this.loadingFill),
        el('button', {
          class: 'btn btn-ghost btn-mini game-loading-back', type: 'button',
          onClick: () => this.quitToMenu(this.isTutorial),
        }, [icon('back', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('common.back'))]),
      ]),
    ]);

    this.startOverlay = el('div', { class: 'game-overlay start-overlay hidden' }, [
      el('div', { class: 'start-stack' }, [
        el('button', { class: 'start-card glass', type: 'button', onClick: () => void this.onStartTap() }, [
          el('img', { class: 'start-orb', src: 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png', alt: '' }),
          el('span', { class: 'start-title' }, t('game.tapToStart')),
          el('span', { class: 'start-sub' }, t('game.tapToStartSub')),
          el('span', { class: 'start-tap-ring' }, icon('play', 'icon', '')),
        ]),
        el('button', { class: 'btn btn-ghost btn-mini start-back', type: 'button', onClick: () => this.quitToMenu(this.isTutorial) }, [
          icon('back', 'btn-icon', ''),
          el('span', { class: 'btn-label' }, t('common.back')),
        ]),
      ]),
    ]);

    const pausePanel = el('div', { class: 'pause-card glass' }, [
      el('div', { class: 'pause-icon' }, icon('pause', 'icon', '')),
      el('h2', {}, t('game.paused')),
      el('p', { class: 'pause-sub' }, t('game.pauseSub')),
      el('div', { class: 'pause-actions' }, [
        el('button', { class: 'btn btn-primary', type: 'button', onClick: () => this.resumeGame() }, [icon('play', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('game.resume'))]),
        el('button', { class: 'btn btn-secondary', type: 'button', onClick: () => this.restartGame() }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('game.restart'))]),
        el('button', { class: 'btn btn-ghost', type: 'button', onClick: () => this.quitToMenu(this.isTutorial) }, [icon('close', 'btn-icon', ''), el('span', { class: 'btn-label' }, this.isTutorial ? t('game.skipTutorial') : t('game.quit'))]),
      ]),
    ]);
    this.pauseOverlay = el('div', { class: 'game-overlay pause-overlay hidden' }, pausePanel);

    this.errorOverlay = el('div', { class: 'game-overlay error-overlay hidden' }, [
      el('div', { class: 'card glass error-card' }, [
        icon('info', 'error-icon', ''),
        el('h2', {}, t('game.loadError')),
        el('p', { class: 'error-detail' }, ''),
        el('div', { class: 'error-actions' }, [
          el('button', {
            class: 'btn btn-primary', type: 'button',
            onClick: () => this.retryLoad(),
          }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('common.retry'))]),
          el('button', {
            class: 'btn btn-secondary', type: 'button',
            onClick: () => this.leaveGame(),
          }, [icon('back', 'btn-icon', ''), el('span', { class: 'btn-label' }, this.isTutorial ? t('common.back') : t('game.backToSongs'))]),
        ]),
      ]),
    ]);

    root.append(
      el('div', { class: 'game-stage' }, [this.canvas, this.hud, this.countdownWrap, this.loadingOverlay, this.startOverlay, this.pauseOverlay, this.errorOverlay]),
    );
  }

  /* ------------------------------ Lifecycle ------------------------------ */

  private bindGlobal(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('keydown', this.onKeyDown);
  }

  private unbindGlobal(): void {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('keydown', this.onKeyDown);
    if (this.boundCtx) {
      this.boundCtx.removeEventListener('statechange', this.onAudioState);
      this.boundCtx = null;
    }
  }

  private onResize = (): void => {
    if (this.renderer) this.renderer.resize();
  };

  private onVisibility = (): void => {
    if (document.hidden && this.state === 'playing') this.pauseGame(false);
  };

  private onAudioState = (): void => {
    if (this.state !== 'playing') return;
    const ctx = this.boundCtx;
    // OS interruption (call, audio focus loss, lock screen): ctx freezes, so pause
    // instead of letting notes run without music.
    if (ctx && ctx.state !== 'running' && !this.app.audio.isPaused) this.pauseGame(false);
  };

  private async acquireWakeLock(): Promise<void> {
    if (this.wakeLock || document.hidden) return;
    const wl = (navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    }).wakeLock;
    if (!wl) return;
    try {
      const sentinel = await wl.request('screen');
      if (this.cancelled || this.state !== 'playing') {
        void sentinel.release().catch(() => undefined);
        return;
      }
      this.wakeLock = sentinel;
    } catch {
      /* denied or unsupported: the screen may dim during long songs */
    }
  }

  private releaseWakeLock(): void {
    const w = this.wakeLock;
    this.wakeLock = null;
    if (w) void w.release().catch(() => undefined);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.state === 'playing' || this.state === 'paused') {
        e.preventDefault();
        this.togglePause();
      } else if (this.state === 'ready' || this.state === 'error' || this.state === 'loading') {
        e.preventDefault();
        this.quitToMenu(this.isTutorial);
      }
    }
  };

  private isPlayingInput = (): boolean => this.state === 'playing';

  private async init(): Promise<void> {
    const app = this.app;
    try {
      if (this.isTutorial) {
        this.tutorialDef = app.catalog.tutorial;
        this.chartPath = app.catalog.tutorial.chart;
        this.musicUrl = `content/${this.tutorialDef.music}`;
        this.accent = this.tutorialDef.accent;
        this.accent2 = this.tutorialDef.accent2;
        this.difficulty = 'tutorial';
      } else {
        const songId = this.params.songId ?? app.catalog.songs[0]?.id ?? '';
        const song = app.catalog.song(songId);
        if (!song) throw new Error(`Morceau inconnu: ${songId}`);
        const diff = this.params.difficulty ?? 'normal';
        if (!song.charts[diff]) throw new Error(`Difficulté inconnue: ${diff}`);
        this.song = song;
        this.difficulty = diff as DifficultyKey;
        this.chartPath = app.catalog.chartPath(song.id, this.difficulty);
        this.musicUrl = `content/${song.music}`;
        this.accent = song.accent;
        this.accent2 = song.accent2;
        this.bestScore = app.player.getRecord(song.id, this.difficulty)?.bestScore ?? 0;
      }
      this.recordBeaten = false;

      const settings = settingsStore.get();
      this.intensity = settingsStore.visualFactor;
      this.particleFactor = settingsStore.particleFactor;
      app.applyLocalAccent(this.root, this.accent, this.accent2);

      const player = app.player;
      const eq = player.equippedDetails();
      const bgUrl = this.isTutorial && this.tutorialDef
        ? player.backgroundForSong(this.tutorialDef.background)
        : player.backgroundForSong(this.song!.background);
      this.accent = this.isTutorial && this.tutorialDef ? this.tutorialDef.accent : this.song!.accent;
      this.accent2 = this.isTutorial && this.tutorialDef ? this.tutorialDef.accent2 : this.song!.accent2;
      const desktop = typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
      this.meta = {
        accent: this.accent,
        accent2: this.accent2,
        background: bgUrl,
        skinUrl: eq.skin.asset ?? '',
        trailUrl: eq.trail?.asset,
        ringUrl: eq.ring?.asset,
        impactUrl: eq.impact?.asset,
        particleFxUrl: eq.particle?.asset,
        approachTime: 2.3,
        intensity: this.intensity,
        particleFactor: this.particleFactor,
        reduceMotion: settings.reduceMotion,
        largeTargets: settings.largeTargets,
        bpm: this.isTutorial ? 90 : this.song!.bpm,
        duration: 24,
        desktop,
      };

      // Renderer + input.
      this.renderer = new GameRenderer(this.canvas, desktop);
      this.renderer.setLargeTargets(settings.largeTargets);
      this.renderer.setDprCap(settingsStore.dprCap);
      this.renderer.resize();
      this.input = new InputManager(this.canvas, this.renderer, {
        getTime: () => this.app.audio.clock() - this.offsetSec,
        isEnabled: this.isPlayingInput,
        onPadTouch: (pad) => this.onPadTouch(pad),
      });
      this.input.attach();

      // Load chart, audio and images in parallel.
      const urls = [
        bgUrl, this.meta.skinUrl, this.meta.trailUrl, this.meta.ringUrl, this.meta.impactUrl, this.meta.particleFxUrl,
        ...Object.values(SPRITES).map((s) => s.src),
        ...PARTICLE_SPRITES,
        ...Object.values(UI_IMAGES.judgment),
      ].filter((u): u is string => Boolean(u));

      let imgDone = 0;
      let audioReady = false;
      let chartDone = false;
      const setLoad = () => {
        const frac = (imgDone + (audioReady ? 1 : 0) + (chartDone ? 1 : 0)) / (urls.length + 2);
        if (this.loadingFill) this.loadingFill.style.width = `${Math.max(4, frac * 100)}%`;
      };
      const chartPromise = app.catalog.freshChart(this.chartPath).then((p) => {
        chartDone = true;
        setLoad();
        return p;
      });
      const audioPromise = app.audio.loadTrack(this.musicUrl).then((b) => {
        audioReady = true;
        setLoad();
        return b;
      });
      const imgPromise = images.preload(urls, (loaded) => {
        imgDone = loaded;
        setLoad();
      }).then(() => undefined);
      const timeoutPromise = new Promise<never>((_, reject) => {
        this.loadReject = reject;
        this.loadTimer = window.setTimeout(() => {
          this.loadTimer = null;
          reject(new Error(t('game.loadTimeout')));
        }, LOAD_TIMEOUT_MS);
      });
      let parsed: ParsedChart;
      try {
        [parsed] = await Promise.race([Promise.all([chartPromise, audioPromise, imgPromise]), timeoutPromise]);
      } finally {
        if (this.loadTimer !== null) {
          clearTimeout(this.loadTimer);
          this.loadTimer = null;
        }
        this.loadReject = null;
      }
      if (this.cancelled) return;

      this.parsed = parsed;
      const src = parsed.source;
      this.meta.approachTime = src.approachTime;
      this.meta.bpm = src.bpm;
      this.meta.duration = src.duration;
      this.endAt = this.isTutorial
        ? Math.min(src.duration - 0.35, Math.max(...parsed.notes.map((n) => n.end ?? n.time), 0) + 2.6)
        : src.duration - 0.35;

      const title = this.isTutorial ? `${this.tutorialDef!.title}` : this.song!.title;
      this.countdownSong.textContent = title;
      const songNameEl = this.root.querySelector<HTMLElement>('.hud-song-name');
      if (songNameEl) songNameEl.textContent = this.isTutorial ? `${t('game.tutorial')} · ${title}` : title;

      this.engine = new GameplayEngine(parsed, {
        onJudge: (e) => this.onJudge(e),
        onHoldStart: (note) => {
          this.app.sfx.play('hold');
          this.renderer.pulsePad(note.pad);
        },
        onSlideStart: (note) => {
          this.app.sfx.play('slide');
          this.renderer.pulsePad(note.pad);
        },
      });
      this.renderer.setNotes(this.engine.notes);
      this.renderer.reset(this.engine.notes);
      this.input.setEngine(this.engine);
      this.offsetSec = settingsStore.get().offsetMs / 1000 + (this.parsed?.source.offset ?? 0);
      this.currentTime = -LEAD_IN;
      this.renderer.render(-LEAD_IN, 0.016, this.engine.notes, this.meta);

      this.loadingOverlay.classList.add('hidden');
      this.state = 'ready';

      const audioCtx = app.audio.ctx;
      if (audioCtx) {
        this.boundCtx = audioCtx;
        audioCtx.addEventListener('statechange', this.onAudioState);
      }
      if (audioCtx && audioCtx.state === 'running' && !app.audio.isPlaying) {
        void this.beginPlay();
      } else {
        this.startOverlay.classList.remove('hidden');
      }
    } catch (err) {
      if (this.cancelled) return;
      console.error('[game] init failed', err);
      this.state = 'error';
      this.loadingOverlay.classList.add('hidden');
      this.startOverlay.classList.add('hidden');
      this.errorOverlay.classList.remove('hidden');
      const detail = this.errorOverlay.querySelector<HTMLElement>('.error-detail');
      if (detail) detail.textContent = String((err as Error)?.message ?? err);
    }
  }

  private async onStartTap(): Promise<void> {
    if (this.state !== 'ready') return;
    try {
      await this.app.audio.ensureContext();
    } catch {
      /* ignore */
    }
    if (this.cancelled) return;
    this.startOverlay.classList.add('hidden');
    await this.beginPlay();
  }

  private async beginPlay(): Promise<void> {
    if (this.state !== 'ready') return;
    this.state = 'starting';
    this.lastMilestone = 0;
    this.lastHintIndex = -1;
    this.lastCountLabel = '';
    try {
      await this.app.audio.startTrack(this.musicUrl, LEAD_IN, this.parsed?.source.duration);
    } catch (err) {
      if (this.cancelled) return;
      console.error('[game] audio start failed', err);
      this.state = 'ready';
      this.startOverlay.classList.remove('hidden');
      toast(t('game.startError'), 'error');
      return;
    }
    if (this.cancelled) return;
    // Mobile browsers can refuse to resume until a gesture: never start a frozen clock.
    const ctx = this.app.audio.ctx;
    if (ctx && ctx.state !== 'running') {
      try {
        await Promise.race([
          ctx.resume().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 700)),
        ]);
      } catch {
        /* ignore */
      }
    }
    if (this.cancelled) return;
    if (ctx && ctx.state !== 'running') {
      this.app.audio.stopTrack(true);
      this.state = 'ready';
      this.startOverlay.classList.remove('hidden');
      toast(t('game.startError'), 'error');
      return;
    }
    this.offsetSec = settingsStore.get().offsetMs / 1000 + (this.parsed?.source.offset ?? 0);
    this.state = 'playing';
    this.lastTs = performance.now();
    this.lastCountLabel = '';
    this.adaptiveStage = 0;
    this.fpsFrames = 0;
    this.fpsStart = 0;
    void this.acquireWakeLock();
    this.updateTutorialHint(-LEAD_IN);
    if (document.hidden) {
      this.pauseGame(false);
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
  }

  /* -------------------------------- Loop -------------------------------- */

  private frame = (nowMs: number): void => {
    if (this.state !== 'playing' || this.cancelled) return;
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - this.lastTs) / 1000));
    this.lastTs = nowMs;
    const time = this.app.audio.clock() - this.offsetSec;
    this.currentTime = time;
    // Measure real frame rate once the music and notes are on screen (after lead-in),
    // in 2.5 s windows, and step quality down at most twice.
    if (time >= 0 && this.adaptiveStage < 2) {
      if (!this.fpsStart) this.fpsStart = nowMs;
      this.fpsFrames += 1;
      const elapsed = nowMs - this.fpsStart;
      if (elapsed >= 2500) {
        const fps = (this.fpsFrames * 1000) / elapsed;
        this.fpsFrames = 0;
        this.fpsStart = nowMs;
        this.applyAdaptiveQuality(fps);
      }
    }
    const engine = this.engine!;
    engine.update(time);
    this.renderer.render(time, dt, engine.notes, this.meta);
    this.updateHud(time);
    this.updateCountdown(time);
    this.updateTutorialHint(time);
    if (time >= this.endAt) {
      this.finish();
    }
  };

  /** Real phones can drop frames at high DPR: reduce render cost automatically. */
  private applyAdaptiveQuality(fps: number): void {
    if (!this.renderer) return;
    if (this.adaptiveStage === 0 && fps < 50) {
      if (this.renderer.effectiveDpr > 1.05) this.renderer.setDprCap(1);
      this.meta.particleFactor = Math.min(this.meta.particleFactor, 0.6);
      this.meta.intensity = Math.min(this.meta.intensity, 0.7);
      this.particleFactor = this.meta.particleFactor;
      this.intensity = this.meta.intensity;
      this.adaptiveStage = 1;
      console.info(`[perf] ${fps.toFixed(1)} fps: quality reduced (DPR 1)`);
    } else if (this.adaptiveStage === 1 && fps < 42) {
      this.meta.particleFactor = Math.min(this.meta.particleFactor, 0.3);
      this.meta.intensity = Math.min(this.meta.intensity, 0.5);
      this.particleFactor = this.meta.particleFactor;
      this.intensity = this.meta.intensity;
      this.adaptiveStage = 2;
      console.info(`[perf] ${fps.toFixed(1)} fps: effects reduced further`);
    }
  }

  private updateHud(time: number): void {
    const engine = this.engine!;
    const score = engine.score;
    const scoreText = formatInt(score.score);
    if (this.scoreVal.textContent !== scoreText) this.scoreVal.textContent = scoreText;
    const acc = formatPercent(score.accuracyLive, 2);
    if (this.accVal.textContent !== acc) this.accVal.textContent = acc;
    this.updateRecordDelta(score.score, time);
    const combo = score.combo;
    const comboText = String(combo);
    if (this.comboVal.textContent !== comboText) this.comboVal.textContent = comboText;
    this.comboWrap.classList.toggle('has-combo', combo > 0);
    this.comboWrap.classList.toggle('hot', combo >= 25);
    this.updateMultiplierUi(combo);

    const dur = this.meta.duration;
    const frac = clamp(time / Math.max(0.001, dur), 0, 1);
    this.progressFill.style.width = `${(frac * 100).toFixed(2)}%`;
    const pText = `${formatTime(Math.max(0, time))} / ${formatTime(dur)}`;
    if (this.progressText.textContent !== pText) this.progressText.textContent = pText;
  }

  /** Live gap against the same song+difficulty record, hidden on a first attempt. */
  private updateRecordDelta(score: number, time: number): void {
    const display = time >= 0 ? recordDeltaDisplay(score, this.bestScore) : null;
    if (!display) {
      if (!this.recordDelta.classList.contains('hidden')) this.recordDelta.classList.add('hidden');
      return;
    }
    if (this.recordDelta.textContent !== display.text) this.recordDelta.textContent = display.text;
    this.recordDelta.classList.remove('hidden', 'ahead', 'behind', 'even');
    this.recordDelta.classList.add(display.state);
    if (display.state === 'ahead' && !this.recordBeaten) {
      this.recordBeaten = true;
      this.recordDelta.classList.remove('beat');
      void this.recordDelta.offsetWidth;
      this.recordDelta.classList.add('beat');
      this.app.sfx.play('record');
    }
  }

  private currentMult = 0;
  private updateMultiplierUi(combo: number): void {
    const mult = combo > 0 ? multiplierForCombo(combo) : 0;
    if (mult === this.currentMult) return;
    this.currentMult = mult;
    if (mult >= 2) {
      const src = UI_IMAGES.comboBadges[Math.min(5, mult)];
      this.comboBadgeWrap.innerHTML = '';
      this.multImg.src = src;
      this.multImg.className = `hud-mult-img pop mult-${mult}`;
      this.comboBadgeWrap.appendChild(this.multImg);
      this.comboBadgeWrap.classList.add('visible');
      // restart pop animation
      this.comboBadgeWrap.classList.remove('pulse');
      void this.comboBadgeWrap.offsetWidth;
      this.comboBadgeWrap.classList.add('pulse');
    } else {
      this.comboBadgeWrap.classList.remove('visible');
    }
  }

  private updateCountdown(time: number): void {
    let label = '';
    if (time < -1.4) label = '3';
    else if (time < -0.4) label = '2';
    else if (time < 0) label = '1';
    else if (time < 0.55) label = t('game.go');
    else label = '';
    if (label !== this.lastCountLabel) {
      this.lastCountLabel = label;
      if (label) {
        this.countdownWrap.classList.remove('hidden');
        this.countdownNum.textContent = label;
        this.countdownNum.classList.toggle('go', label === t('game.go'));
        this.countdownNum.classList.remove('tick');
        void this.countdownNum.offsetWidth;
        this.countdownNum.classList.add('tick');
        if (label === t('game.go')) this.app.sfx.play('go');
        else this.app.sfx.play('count');
      } else {
        this.countdownWrap.classList.add('hidden');
      }
    }
  }

  private updateTutorialHint(time: number): void {
    if (!this.isTutorial || !this.engine) return;
    const steps = this.engine.tutorialSteps;
    if (!steps.length) return;
    let idx = -1;
    for (let i = 0; i < steps.length; i++) {
      if (time >= steps[i].at - 0.3) idx = i;
    }
    let visible = idx >= 0;
    if (idx >= 0) {
      const nextAt = steps[idx + 1]?.at ?? steps[idx].at + 4.2;
      if (time > nextAt + 0.4) visible = false;
      if (time > this.endAt - 1.4) visible = false;
    }
    this.hintBar.classList.toggle('hidden', !visible);
    if (visible && idx !== this.lastHintIndex) {
      this.lastHintIndex = idx;
      const step = steps[idx];
      const stepLoc: LocalizedText = { fr: step.fr, en: step.en };
      this.hintText.textContent = stepLoc[this.app.lang()] ?? step.fr;
      this.hintPill.textContent = this.noteTypeLabel(step.noteType);
      this.hintPill.dataset.type = step.noteType;
      this.hintBar.classList.remove('animate');
      void this.hintBar.offsetWidth;
      this.hintBar.classList.add('animate');
    }
  }

  private noteTypeLabel(type: string): string {
    switch (type) {
      case 'tap': return t('game.noteTap');
      case 'hold': return t('game.noteHold');
      case 'slide': return t('game.noteSlide');
      case 'double': return t('game.noteDouble');
      case 'special': return t('game.noteSpecial');
      default: return type.toUpperCase();
    }
  }

  /* ------------------------------- Events ------------------------------- */

  private onPadTouch(pad: number): void {
    if (this.state !== 'playing' || !this.renderer) return;
    this.renderer.pulsePad(pad);
    const [x, y] = this.renderer.padPos(pad);
    this.renderer.vfx.spawnPress(x, y, this.accent, this.renderer.geom.u * 0.9);
  }

  private onJudge(e: JudgeEvent): void {
    if (!this.renderer) return;
    const { note, judgment, delta, combo } = e;
    const geom = this.renderer.geom;
    const u = geom.u;
    const isSlideComplete = note.type === 'slide' && note.arrivedAt !== undefined;
    const pad = isSlideComplete ? note.to ?? note.pad : note.pad;
    const [x, y] = this.renderer.padPos(pad);
    const isSpecial = note.type === 'special';

    if (judgment === 'miss') {
      this.app.sfx.play('miss');
      this.renderer.vfx.spawnMiss(x, y, this.accent, u, this.particleFactor);
    } else {
      this.app.sfx.play(isSpecial ? 'special' : judgment);
      this.renderer.vfx.spawnHit(x, y, judgment, {
        accent: this.accent,
        accent2: this.accent2,
        intensity: this.intensity,
        particleFactor: this.particleFactor,
        u,
        impactUrl: this.meta.impactUrl,
        particleFxUrl: this.meta.particleFxUrl,
        isSpecial,
        noteType: note.type,
      });
      this.renderer.pulsePad(pad);
    }

    // Judgment popup.
    this.judgmentImg.src = UI_IMAGES.judgment[judgment];
    this.judgmentImg.alt = judgment;
    this.judgmentPop.dataset.judgment = judgment;
    if (delta !== null && judgment !== 'miss') {
      const ms = delta * 1000;
      const dir = ms < -1 ? t('game.early') : ms > 1 ? t('game.late') : '';
      this.deltaLabel.textContent = `${dir ? dir + ' · ' : ''}${formatSignedMs(ms)}`;
      this.deltaLabel.className = `judgment-delta ${ms < -1 ? 'early' : ms > 1 ? 'late' : ''}`;
    } else {
      this.deltaLabel.textContent = '';
    }
    this.judgmentPop.classList.remove('show');
    void this.judgmentPop.offsetWidth;
    this.judgmentPop.classList.add('show');
    if (this.lastJudgmentTimer !== null) clearTimeout(this.lastJudgmentTimer);
    this.lastJudgmentTimer = window.setTimeout(() => {
      this.judgmentPop.classList.remove('show');
    }, 620);

    // Combo milestones.
    if (combo > 0 && combo % 50 === 0 && combo > this.lastMilestone) {
      this.lastMilestone = combo;
      this.renderer.vfx.spawnComboMilestone(geom.W / 2, geom.H * 0.46, this.accent, this.accent2, u * 0.9);
      this.comboWrap.classList.remove('milestone');
      void this.comboWrap.offsetWidth;
      this.comboWrap.classList.add('milestone');
    }
    if (combo === 0) {
      this.comboWrap.classList.remove('has-combo', 'hot', 'milestone');
    }
    this.updateHud(this.currentTime);
  }

  /* ------------------------------ Pause etc ------------------------------ */

  private togglePause(): void {
    if (this.state === 'playing') this.pauseGame(true);
    else if (this.state === 'paused') void this.resumeGame();
  }

  private pauseGame(playSfx = true): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    // A held note cannot survive a pause: release fingers/keys while the clock is frozen.
    this.input?.releaseAll();
    this.releaseWakeLock();
    this.fpsStart = 0;
    this.fpsFrames = 0;
    void this.app.audio.pause();
    this.pauseOverlay.classList.remove('hidden');
    if (playSfx) this.app.sfx.play('back');
  }

  private async resumeGame(): Promise<void> {
    if (this.state !== 'paused' || this.resuming) return;
    this.resuming = true;
    try {
      this.app.sfx.play('confirm');
      await this.app.audio.resume();
      if (this.cancelled || this.state !== 'paused') return;
      const ctx = this.app.audio.ctx;
      if (ctx && ctx.state !== 'running') {
        // Audio still blocked (mobile autoplay policy / OS interruption): stay paused.
        toast(t('game.startError'), 'error');
        return;
      }
      if (document.hidden) {
        // The tab went to the background during resume: freeze the track again.
        await this.app.audio.pause();
        return;
      }
      this.pauseOverlay.classList.add('hidden');
      this.state = 'playing';
      this.lastTs = performance.now();
      void this.acquireWakeLock();
      this.raf = requestAnimationFrame(this.frame);
    } finally {
      this.resuming = false;
    }
  }

  private async restartGame(): Promise<void> {
    if (this.state !== 'playing' && this.state !== 'paused') return;
    this.keepAudio = true;
    this.state = 'ending';
    this.app.audio.stopTrack(true);
    this.app.sfx.play('confirm');
    const ctx = this.app.audio.ctx;
    if (ctx && ctx.state === 'suspended') {
      // Resume inside the click gesture so the reloaded chart can auto-start.
      try {
        await Promise.race([
          ctx.resume().catch(() => undefined),
          new Promise<void>((resolve) => setTimeout(resolve, 250)),
        ]);
      } catch {
        /* ignore */
      }
    }
    if (this.cancelled) return;
    void this.app.navigate('game', { ...this.params }, { replace: true });
  }

  private retryLoad(): void {
    this.app.sfx.play('confirm');
    this.app.audio.stopTrack(true);
    this.keepAudio = true;
    void this.app.navigate('game', { ...this.params }, { replace: true });
  }

  private leaveGame(): void {
    this.app.audio.stopTrack(true);
    this.keepAudio = true;
    if (this.isTutorial) void this.app.navigate('home', {}, { replace: true });
    else void this.app.navigate('songs', { select: this.params.songId, difficulty: this.difficulty }, { replace: true });
  }

  private quitToMenu(tutorialSkip = false): void {
    this.keepAudio = true;
    this.app.audio.stopTrack(true);
    this.app.sfx.play('back');
    if (this.isTutorial || tutorialSkip) {
      void this.app.navigate('home', {}, { replace: true });
    } else {
      void this.app.navigate('songs', { select: this.params.songId, difficulty: this.difficulty }, { replace: true });
    }
  }

  private finish(): void {
    if (this.state !== 'playing') return;
    this.state = 'ending';
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.releaseWakeLock();
    this.keepAudio = true;
    const app = this.app;
    app.audio.fadeOutAndStop(0.3);

    const engine = this.engine!;
    const snap = engine.snapshot();
    const parsed = this.parsed!;
    const result: PlayResult = {
      songId: this.isTutorial ? 'tutorial' : this.song!.id,
      difficulty: this.difficulty,
      level: parsed.source.level,
      score: snap.score,
      maxScore: engine.score.maxScore,
      accuracy: snap.accuracyFinal,
      maxCombo: snap.maxCombo,
      counts: { ...snap.counts },
      totalNotes: engine.totalNotes,
      rank: snap.rank,
      fullCombo: snap.fullCombo,
      allPerfect: snap.allPerfect,
      specialHits: engine.score.specialHits,
      isTutorial: this.isTutorial,
      finished: true,
    };

    if (this.isTutorial) {
      const actionReward = app.player.completeTutorial();
      void app.navigate('result', {
        result,
        tutorial: true,
        actionReward,
        firstTime: actionReward.firstTime,
        songTitle: this.tutorialDef?.title ?? 'First Pulse',
        background: this.meta.background,
        accent: this.accent,
        accent2: this.accent2,
      }, { replace: true });
    } else {
      const reward = app.player.recordPlay(result, this.song!, parsed.source.duration);
      void app.navigate('result', {
        result,
        reward,
        songId: this.song!.id,
        difficulty: this.difficulty,
      }, { replace: true });
    }
  }
}
