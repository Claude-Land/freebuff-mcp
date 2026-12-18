import type { Screen, ScreenCtx } from '../App';
import type { Language, Settings } from '../../core/types';
import { clamp, formatSignedMs } from '../../core/utils';
import { settingsStore } from '../../settings/Settings';
import { t } from '../i18n';
import { el, clear, icon, toast } from '../dom';

interface CalibrationState {
  active: boolean;
  beats: number[];
  taps: { beat: number; delta: number }[];
  t0: number;
  timers: number[];
  ended: boolean;
  recommendation: number | null;
  failed: boolean;
}

export class SettingsScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private modal: HTMLElement | null = null;
  private cal: CalibrationState | null = null;
  private keyHandler: ((e: KeyboardEvent) => void) | null = null;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    this.render();
  }

  unmount(): void {
    this.closeModal();
    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = null;
  }

  private s(): Settings {
    return settingsStore.get();
  }

  private update(patch: Partial<Settings>): void {
    settingsStore.update(patch);
  }

  private render(): void {
    const app = this.app;
    const s = this.s();
    const root = this.root;
    clear(root);
    root.style.backgroundImage = '';

    const bg = el('div', { class: 'screen-bg' });
    bg.style.backgroundImage = 'linear-gradient(180deg, rgba(7,6,20,0.86), rgba(7,6,20,0.96)), var(--menu-bg)';

    const topbar = el('header', { class: 'topbar' }, [
      el('div', { class: 'topbar-left' }, [
        el('button', {
          class: 'icon-circle glass', type: 'button', 'aria-label': t('common.back'),
          onClick: () => {
            app.sfx.play('back');
            void app.navigate('home', {}, { replace: true });
          },
        }, icon('back', 'icon', '')),
        el('div', { class: 'screen-heading' }, [
          el('h1', {}, t('settings.title')),
          el('p', {}, t('settings.subtitle')),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'level-chip glass' }, [
          icon('star', 'chip-icon', ''),
          el('span', {}, t('common.level', { level: app.player.level.level })),
        ]),
      ]),
    ]);

    /* ---------- Audio card ---------- */
    const musicValue = el('span', { class: 'slider-value' }, `${Math.round(s.musicVolume * 100)} %`);
    const musicSlider = this.slider(0, 100, Math.round(s.musicVolume * 100), 'music-volume', (v) => {
      this.update({ musicVolume: v / 100 });
      musicValue.textContent = `${v} %`;
    });
    const sfxValue = el('span', { class: 'slider-value' }, `${Math.round(s.sfxVolume * 100)} %`);
    const sfxSlider = this.slider(0, 100, Math.round(s.sfxVolume * 100), 'sfx-volume', (v) => {
      this.update({ sfxVolume: v / 100 });
      sfxValue.textContent = `${v} %`;
    });
    const testSfx = async () => {
      try {
        await app.audio.ensureContext();
        app.sfx.play('confirm');
        window.setTimeout(() => app.sfx.play('coin'), 160);
      } catch {
        /* ignore */
      }
    };
    const offsetValue = el('span', { class: 'slider-value' }, formatSignedMs(s.offsetMs));
    const offsetSlider = this.slider(-200, 200, s.offsetMs, 'offset', (v) => {
      this.update({ offsetMs: v });
      offsetValue.textContent = formatSignedMs(v);
    });
    offsetSlider.step = '5';

    const audioCard = el('section', { class: 'settings-card glass' }, [
      el('div', { class: 'settings-card-title' }, [icon('volume', 'section-icon', ''), t('settings.audio')]),
      el('div', { class: 'setting-row' }, [
        el('label', { class: 'setting-label', for: 'music-volume' }, t('settings.music')),
        el('div', { class: 'slider-wrap' }, [musicSlider, musicValue]),
      ]),
      el('div', { class: 'setting-row' }, [
        el('label', { class: 'setting-label', for: 'sfx-volume' }, t('settings.sfx')),
        el('div', { class: 'slider-wrap' }, [sfxSlider, sfxValue]),
        el('button', { class: 'btn btn-secondary btn-mini', type: 'button', onClick: () => void testSfx() }, [icon('volume', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.testSfx'))]),
      ]),
      el('div', { class: 'setting-divider' }),
      el('div', { class: 'setting-row' }, [
        el('label', { class: 'setting-label', for: 'offset' }, t('settings.offset')),
        el('div', { class: 'slider-wrap' }, [offsetSlider, offsetValue]),
        el('button', {
          class: 'btn btn-ghost btn-mini', type: 'button', title: '0 ms',
          onClick: () => {
            this.update({ offsetMs: 0 });
            offsetSlider.value = '0';
            offsetValue.textContent = formatSignedMs(0);
            app.sfx.play('ui');
          },
        }, '0 ms'),
      ]),
      el('p', { class: 'setting-hint' }, t('settings.offsetHint')),
      el('button', { class: 'btn btn-primary calibrate-btn', type: 'button', onClick: () => void this.openCalibration() }, [
        icon('music', 'btn-icon', ''),
        el('span', { class: 'btn-label' }, t('settings.calibrate')),
      ]),
    ]);

    /* ---------- Display card ---------- */
    const seg = (options: { value: string; label: string }[], current: string, onPick: (v: string) => void) =>
      el('div', { class: 'seg-control' }, options.map((o) =>
        el('button', {
          class: `seg-btn ${o.value === current ? 'active' : ''}`, type: 'button', dataset: { value: o.value },
          onClick: () => {
            app.sfx.play('ui');
            onPick(o.value);
          },
        }, o.label),
      ));

    const toggle = (key: 'largeTargets' | 'reduceMotion', label: string, hint: string) => {
      const checked = s[key];
      const btn = el('button', {
        class: `switch ${checked ? 'on' : ''}`, type: 'button', role: 'switch', 'aria-checked': checked ? 'true' : 'false', 'aria-label': label,
        onClick: () => {
          const next = !this.s()[key];
          this.update({ [key]: next } as Partial<Settings>);
          btn.classList.toggle('on', next);
          btn.setAttribute('aria-checked', next ? 'true' : 'false');
          app.sfx.play('ui');
        },
      }, el('span', { class: 'switch-thumb' }));
      return el('div', { class: 'toggle-row' }, [
        el('div', { class: 'toggle-text' }, [el('span', { class: 'setting-label' }, label), el('span', { class: 'setting-hint' }, hint)]),
        btn,
      ]);
    };

    const displayCard = el('section', { class: 'settings-card glass' }, [
      el('div', { class: 'settings-card-title' }, [icon('bolt', 'section-icon', ''), t('settings.display')]),
      el('div', { class: 'setting-row wrap' }, [
        el('span', { class: 'setting-label' }, t('settings.visualIntensity')),
        seg([
          { value: 'full', label: t('settings.intensity.full') },
          { value: 'balanced', label: t('settings.intensity.balanced') },
          { value: 'low', label: t('settings.intensity.low') },
        ], s.visualIntensity, (v) => {
          this.update({ visualIntensity: v as Settings['visualIntensity'] });
          this.render();
        }),
      ]),
      el('div', { class: 'setting-row wrap' }, [
        el('span', { class: 'setting-label' }, t('settings.quality')),
        seg([
          { value: 'high', label: t('settings.quality.high') },
          { value: 'medium', label: t('settings.quality.medium') },
          { value: 'low', label: t('settings.quality.low') },
        ], s.quality, (v) => {
          this.update({ quality: v as Settings['quality'] });
          this.render();
        }),
      ]),
      el('div', { class: 'setting-divider' }),
      toggle('largeTargets', t('settings.largeTargets'), t('settings.largeTargetsHint')),
      toggle('reduceMotion', t('settings.reduceMotion'), t('settings.reduceMotionHint')),
      el('div', { class: 'setting-row wrap' }, [
        el('span', { class: 'setting-label' }, t('settings.language')),
        seg([
          { value: 'fr', label: t('settings.lang.fr') },
          { value: 'en', label: t('settings.lang.en') },
        ], s.language, (v) => {
          this.update({ language: v as Language });
          this.render();
        }),
      ]),
    ]);

    /* ---------- Data card ---------- */
    const dataCard = el('section', { class: 'settings-card glass' }, [
      el('div', { class: 'settings-card-title' }, [icon('info', 'section-icon', ''), t('settings.data')]),
      el('div', { class: 'data-actions' }, [
        el('button', {
          class: 'btn btn-secondary', type: 'button',
          onClick: () => {
            app.sfx.play('confirm');
            void app.navigate('game', { tutorial: true });
          },
        }, [icon('play', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.replayTutorial'))]),
        el('button', {
          class: 'btn btn-danger', type: 'button',
          onClick: () => {
            app.sfx.play('ui');
            this.openResetConfirm();
          },
        }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.reset'))]),
      ]),
    ]);

    /* ---------- About card ---------- */
    const aboutCard = el('section', { class: 'settings-card glass about-card' }, [
      el('div', { class: 'settings-card-title' }, [icon('info', 'section-icon', ''), t('settings.about')]),
      el('p', { class: 'about-text' }, t('settings.aboutText')),
      el('p', { class: 'about-credits' }, t('settings.credits')),
    ]);

    const left = el('div', { class: 'settings-col' }, [audioCard]);
    const right = el('div', { class: 'settings-col' }, [displayCard, dataCard, aboutCard]);

    root.append(bg, topbar, el('main', { class: 'settings-layout' }, [left, right]));

    if (this.keyHandler) window.removeEventListener('keydown', this.keyHandler);
    this.keyHandler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && this.modal) {
        e.preventDefault();
        this.closeModal();
      }
    };
    window.addEventListener('keydown', this.keyHandler);
  }

  private slider(min: number, max: number, value: number, id: string, onInput: (v: number) => void): HTMLInputElement {
    const input = el('input', { class: 'range', type: 'range', id, min: String(min), max: String(max), step: '1', value: String(value) });
    input.style.setProperty('--pct', `${((value - min) / (max - min)) * 100}%`);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      input.style.setProperty('--pct', `${((v - min) / (max - min)) * 100}%`);
      onInput(v);
    });
    return input;
  }

  /* ------------------------------- Modals ------------------------------- */

  private closeModal(): void {
    if (this.cal) {
      for (const id of this.cal.timers) clearTimeout(id);
      this.cal.active = false;
      this.cal = null;
    }
    if (this.modal) {
      this.modal.remove();
      this.modal = null;
    }
  }

  private openResetConfirm(): void {
    this.closeModal();
    const card = el('div', { class: 'modal-card glass confirm-card' }, [
      el('div', { class: 'modal-icon danger' }, icon('info', 'icon', '')),
      el('h2', {}, t('settings.resetTitle')),
      el('p', {}, t('settings.resetDesc')),
      el('div', { class: 'modal-actions' }, [
        el('button', {
          class: 'btn btn-secondary', type: 'button',
          onClick: () => {
            this.app.sfx.play('back');
            this.closeModal();
          },
        }, [el('span', { class: 'btn-label' }, t('common.cancel'))]),
        el('button', {
          class: 'btn btn-danger', type: 'button',
          onClick: () => {
            this.app.player.resetProgress();
            this.app.applyTheme();
            this.closeModal();
            this.app.sfx.play('back');
            toast(t('settings.resetDone'), 'info');
            this.render();
          },
        }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.resetConfirm'))]),
      ]),
    ]);
    this.modal = el('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true' }, card);
    this.modal.addEventListener('pointerdown', (e) => {
      if (e.target === this.modal) this.closeModal();
    });
    this.root.appendChild(this.modal);
  }

  private async openCalibration(): Promise<void> {
    this.closeModal();
    const app = this.app;
    this.app.sfx.play('ui');

    const tapLabel = el('span', { class: 'cal-tap-label' }, t('settings.calibrationTap'));
    const tapBtn = el('button', { class: 'cal-tap', type: 'button' }, [
      el('span', { class: 'cal-tap-ring' }),
      icon('music', 'cal-tap-icon', ''),
      tapLabel,
    ]);
    const progressText = el('div', { class: 'cal-progress' }, t('settings.calibrationProgress', { n: 0 }));
    const resultBox = el('div', { class: 'cal-result' });
    const statusText = el('div', { class: 'cal-status' }, t('settings.calibrationWait'));
    const retryBtn = el('button', { class: 'btn btn-secondary', type: 'button' }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.calibrationAgain'))]);
    const applyBtn = el('button', { class: 'btn btn-primary', type: 'button' }, [icon('check', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('settings.calibrationApply'))]);
    const footer = el('div', { class: 'modal-actions cal-actions' }, [retryBtn, applyBtn]);
    const closeBtn = el('button', {
      class: 'icon-circle glass modal-close', type: 'button', 'aria-label': t('settings.close'),
      onClick: () => {
        this.closeModal();
      },
    }, icon('close', 'icon', ''));

    const card = el('div', { class: 'modal-card glass calibration-card' }, [
      closeBtn,
      el('div', { class: 'eyebrow' }, t('settings.calibration')),
      el('h2', {}, t('settings.calibrationTitle')),
      el('p', { class: 'modal-desc' }, t('settings.calibrationDesc')),
      el('div', { class: 'cal-stage' }, [tapBtn, progressText, statusText, resultBox]),
      footer,
    ]);
    this.modal = el('div', { class: 'modal-overlay', role: 'dialog', 'aria-modal': 'true' }, card);
    this.root.appendChild(this.modal);

    let ctx: AudioContext;
    try {
      ctx = await app.audio.ensureContext();
      if (ctx.state === 'suspended') await ctx.resume();
    } catch {
      statusText.textContent = t('common.error');
      return;
    }

    const state: CalibrationState = { active: true, beats: [], taps: [], t0: 0, timers: [], ended: false, recommendation: null, failed: false };
    this.cal = state;

    const finish = () => {
      if (!state.active || state.ended) return;
      state.ended = true;
      state.active = false;
      for (const id of state.timers) clearTimeout(id);
      state.timers = [];
      const taps = state.taps;
      if (taps.length < 4) {
        state.failed = true;
        tapBtn.classList.add('disabled');
        statusText.textContent = t('settings.calibrationFail');
        resultBox.innerHTML = '';
        footer.classList.add('show');
        retryBtn.style.display = '';
        applyBtn.style.display = 'none';
        return;
      }
      const avg = taps.reduce((sum, tp) => sum + tp.delta, 0) / taps.length;
      const rec = clamp(Math.round(avg * 1000), -200, 200);
      state.recommendation = rec;
      tapBtn.classList.add('disabled');
      statusText.textContent = '✓';
      resultBox.innerHTML = '';
      resultBox.appendChild(el('div', { class: 'cal-result-value' }, t('settings.calibrationResult', { ms: formatSignedMs(rec) })));
      footer.classList.add('show');
      retryBtn.style.display = '';
      applyBtn.style.display = '';
    };

    const startRun = () => {
      if (!this.cal) return;
      const cal = this.cal;
      for (const id of cal.timers) clearTimeout(id);
      cal.timers = [];
      cal.taps = [];
      cal.ended = false;
      cal.failed = false;
      cal.recommendation = null;
      cal.active = true;
      tapBtn.classList.remove('disabled');
      footer.classList.remove('show');
      resultBox.innerHTML = '';
      statusText.textContent = t('settings.calibrationWait');
      progressText.textContent = t('settings.calibrationProgress', { n: 0 });
      const t0 = ctx.currentTime + 1.1;
      cal.t0 = t0;
      cal.beats = Array.from({ length: 8 }, (_, i) => t0 + i * 0.75);
      for (let i = 0; i < 8; i++) {
        app.sfx.play('tick', cal.beats[i]);
        const delay = Math.max(0, (cal.beats[i] - ctx.currentTime) * 1000);
        const id = window.setTimeout(() => {
          if (!this.cal || this.cal !== cal) return;
          tapBtn.classList.remove('beat');
          void tapBtn.offsetWidth;
          tapBtn.classList.add('beat');
        }, delay);
        cal.timers.push(id);
      }
      const endDelay = Math.max(0, (cal.beats[7] + 0.95 - ctx.currentTime) * 1000);
      cal.timers.push(window.setTimeout(() => finish(), endDelay));
    };

    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (!state.active || state.ended) return;
      const now = ctx.currentTime;
      if (now < state.t0 - 0.35) return;
      let nearest = -1;
      let best = Infinity;
      for (let i = 0; i < state.beats.length; i++) {
        const d = Math.abs(now - state.beats[i]);
        if (d < best) {
          best = d;
          nearest = i;
        }
      }
      if (nearest < 0 || best > 0.34) return;
      if (state.taps.some((tp) => tp.beat === nearest)) return;
      state.taps.push({ beat: nearest, delta: now - state.beats[nearest] });
      tapBtn.classList.remove('hit');
      void tapBtn.offsetWidth;
      tapBtn.classList.add('hit');
      progressText.textContent = t('settings.calibrationProgress', { n: state.taps.length });
      if (state.taps.length >= 8) finish();
    });

    retryBtn.addEventListener('click', () => startRun());
    applyBtn.addEventListener('click', () => {
      const rec = this.cal?.recommendation;
      if (rec === null || rec === undefined) return;
      this.update({ offsetMs: rec });
      app.sfx.play('confirm');
      toast(t('settings.calibrationResult', { ms: formatSignedMs(rec) }), 'success');
      this.closeModal();
      this.render();
    });
    applyBtn.style.display = 'none';
    startRun();
  }
}
