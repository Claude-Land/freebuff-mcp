import type { Screen, ScreenCtx } from '../App';
import { images, PARTICLE_SPRITES, SPRITES, UI_IMAGES } from '../../core/Assets';
import { defaultEquipped, getItem } from '../../progression/cosmetics';
import { t } from '../i18n';
import { el, clear, button } from '../dom';

export function preloadUrls(): string[] {
  const eq = defaultEquipped();
  const urls: string[] = [
    'assets/pulse/Branding/Logo/pulse_logo_primary_on_dark.png',
    'assets/pulse/Branding/Logo/pulse_wordmark.png',
    'assets/pulse/Branding/Logo/pulse_logo_mark.png',
    'assets/pulse/Branding/AppIcon/app_icon_rounded_512.png',
    UI_IMAGES.coin,
    UI_IMAGES.comboFlame,
    UI_IMAGES.progressTrack,
    UI_IMAGES.progressFill,
    ...UI_IMAGES.backgrounds,
    ...UI_IMAGES.avatars,
    ...UI_IMAGES.avatarFrames,
    ...Object.values(UI_IMAGES.judgment),
    ...Object.values(UI_IMAGES.badges),
    ...Object.values(UI_IMAGES.difficulty),
    ...Object.values(UI_IMAGES.comboBadges),
    ...Object.values(SPRITES).map((s) => s.src),
    ...PARTICLE_SPRITES,
    ...['back', 'bolt', 'check', 'close', 'crown', 'gift', 'heart', 'home', 'info', 'lock', 'music', 'pause', 'play', 'profile', 'restart', 'settings', 'shop', 'star', 'trophy', 'volume'].map(
      (n) => `assets/pulse/Icons/icon_${n}.png`,
    ),
    ...['reward_02_pulse_coin', 'reward_01_prism_gem', 'reward_06_aurora_chest', 'reward_10_star_trophy'].map(
      (n) => `assets/pulse/Rewards/Icons/${n}.png`,
    ),
    ...['badge_01_rookie', 'badge_02_rising', 'badge_03_pro', 'badge_04_elite', 'badge_05_master', 'badge_06_legend'].map(
      (n) => `assets/pulse/Rewards/ProgressionBadges/${n}.png`,
    ),
    getItem(eq.skin)!.asset!,
    getItem(eq.trail)!.asset!,
    getItem(eq.ring)!.asset!,
    getItem(eq.impact)!.asset!,
    getItem(eq.particle)!.asset!,
  ];
  return urls;
}

export class LoadingScreen implements Screen {
  private cancelled = false;
  private root!: HTMLElement;
  private ctx!: ScreenCtx;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.ctx = ctx;
    root.append(
      el('div', { class: 'loading-bg' }),
      el('div', { class: 'loading-content' }, [
        el('div', { class: 'loading-logo-wrap' }, [
          el('img', { class: 'loading-logo', src: 'assets/pulse/Branding/Logo/pulse_logo_primary_on_dark.png', alt: 'PULSE' }),
        ]),
        el('div', { class: 'loading-tagline' }, t('loading.tagline')),
        el('div', { class: 'loading-bar-wrap' }, [
          el('div', { class: 'loading-bar' }, el('div', { class: 'loading-bar-fill' })),
          el('div', { class: 'loading-status' }, t('common.loading')),
        ]),
      ]),
    );
    void this.run();
  }

  unmount(): void {
    this.cancelled = true;
  }

  private setProgress(frac: number, label?: string): void {
    if (this.cancelled) return;
    const fill = this.root.querySelector<HTMLElement>('.loading-bar-fill');
    if (fill) fill.style.width = `${Math.min(100, Math.max(2, frac * 100)).toFixed(1)}%`;
    if (label) {
      const st = this.root.querySelector<HTMLElement>('.loading-status');
      if (st) st.textContent = label;
    }
  }

  private async run(): Promise<void> {
    try {
      if (this.ctx.app.catalog.songs.length === 0) {
        await this.ctx.app.catalog.load();
      }
      if (this.cancelled) return;
      this.setProgress(0.06, t('loading.preparing'));
      const urls = preloadUrls();
      await images.preload(urls, (loaded, total) => {
        this.setProgress(0.06 + 0.86 * (loaded / Math.max(1, total)), t('loading.assets', { loaded, total }));
      });
      if (this.cancelled) return;
      // Fonts (best effort, never blocks forever).
      try {
        await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 900))]);
      } catch {
        /* ignore */
      }
      this.setProgress(1, t('loading.ready'));
      await new Promise((r) => setTimeout(r, 420));
      if (this.cancelled) return;
      const app = this.ctx.app;
      if (!app.player.data.tutorialDone) {
        await app.navigate('game', { tutorial: true }, { replace: true });
      } else {
        await app.navigate('home', {}, { replace: true });
      }
    } catch (err) {
      console.error('[loading] failed', err);
      if (this.cancelled) return;
      clear(this.root);
      this.root.append(
        el('div', { class: 'loading-bg' }),
        el('div', { class: 'loading-error card glass' }, [
          el('img', { class: 'loading-error-icon', src: 'assets/pulse/Icons/icon_info.png', alt: '' }),
          el('h2', {}, t('loading.errorTitle')),
          el('p', {}, t('loading.errorHint')),
          el('pre', { class: 'error-detail' }, String((err as Error)?.message ?? err)),
          button(t('common.retry'), {
            class: 'btn-primary',
            icon: 'restart',
            onClick: () => {
              clear(this.root);
              this.mount(this.root, this.ctx);
            },
          }),
        ]),
      );
    }
  }
}
