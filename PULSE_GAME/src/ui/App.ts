import type { ScreenName } from '../core/types';
import { hexToRgb } from '../core/utils';
import { Catalog } from '../content/Catalog';
import { audioEngine, type AudioEngine } from '../audio/AudioEngine';
import { Sfx } from '../audio/Sfx';
import { PlayerState } from '../progression/PlayerState';
import { settingsStore } from '../settings/Settings';
import { el, clear } from './dom';
import { getLang } from './i18n';
import { createScreen } from './screens';

export interface ScreenCtx<P = Record<string, unknown>> {
  app: App;
  params: P;
}

export interface Screen {
  mount(root: HTMLElement, ctx: ScreenCtx): void | Promise<void>;
  unmount(): void;
}

export interface NavigateOptions {
  replace?: boolean;
}

export class App {
  container: HTMLElement;
  screenRoot: HTMLElement;
  toastHost: HTMLElement;
  catalog = new Catalog();
  player = new PlayerState();
  audio: AudioEngine = audioEngine;
  sfx = new Sfx(audioEngine);
  current: Screen | null = null;
  currentName: ScreenName | null = null;
  private navToken = 0;
  private unsubSettings: () => void;
  private routeHistory: ScreenName[] = [];

  constructor(container: HTMLElement) {
    this.container = container;
    clear(container);
    this.screenRoot = el('div', { class: 'screen-root', id: 'screen-root' });
    this.toastHost = el('div', { class: 'toast-host', id: 'toast-host', 'aria-live': 'polite' });
    const rotate = el(
      'div',
      { class: 'rotate-overlay', role: 'status' },
      el('div', { class: 'rotate-card' }, [
        el('img', { class: 'rotate-icon', src: 'assets/pulse/Icons/icon_music.png', alt: '' }),
        el('div', { class: 'rotate-title fr-only' }, 'Tourne ton téléphone'),
        el('div', { class: 'rotate-title en-only' }, 'Rotate your phone'),
        el('div', { class: 'rotate-sub fr-only' }, 'PULSE se joue en paysage.'),
        el('div', { class: 'rotate-sub en-only' }, 'PULSE is played in landscape.'),
      ]),
    );
    container.append(this.screenRoot, this.toastHost, rotate);
    this.applyRootSettings();
    this.unsubSettings = settingsStore.subscribe(() => this.applyRootSettings());
    window.addEventListener('beforeunload', () => this.unsubSettings());
  }

  applyRootSettings(): void {
    const s = settingsStore.get();
    const html = document.documentElement;
    html.classList.toggle('reduce-motion', s.reduceMotion);
    html.lang = s.language;
    html.style.setProperty('--music-vol', String(s.musicVolume));
    this.audio.setVolumes({ musicVolume: s.musicVolume, sfxVolume: s.sfxVolume });
  }

  applyTheme(): void {
    const theme = this.player.theme();
    const html = document.documentElement;
    const [r, g, b] = hexToRgb(theme.accent);
    const [r2, g2, b2] = hexToRgb(theme.accent2);
    html.style.setProperty('--accent', theme.accent);
    html.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    html.style.setProperty('--accent-2', theme.accent2);
    html.style.setProperty('--accent2-rgb', `${r2}, ${g2}, ${b2}`);
    html.style.setProperty('--menu-bg', `url("${theme.bg}")`);
  }

  start(): void {
    this.applyTheme();
    void this.navigate('loading', {}, { replace: true });
  }

  async navigate(name: ScreenName, params: Record<string, unknown> = {}, opts: NavigateOptions = {}): Promise<void> {
    const token = ++this.navToken;
    this.audio.stopPreview();
    if (this.current) {
      try {
        this.current.unmount();
      } catch (err) {
        console.error('[app] unmount error', err);
      }
      this.current = null;
    }
    clear(this.screenRoot);
    this.applyTheme();
    const prevName = this.currentName;
    if (!opts.replace && prevName && prevName !== name) {
      this.routeHistory.push(prevName);
      if (this.routeHistory.length > 12) this.routeHistory.shift();
    }
    this.currentName = name;
    const root = el('div', { class: `screen screen-${name}`, dataset: { screen: name } });
    this.screenRoot.appendChild(root);
    const screen = createScreen(name);
    this.current = screen;
    try {
      await screen.mount(root, { app: this, params });
    } catch (err) {
      console.error('[app] mount error', err);
    }
    if (token !== this.navToken) {
      // A newer navigation started while this screen was mounting.
      try {
        screen.unmount();
      } catch {
        /* ignore */
      }
    }
  }

  back(fallback: ScreenName = 'home'): void {
    const prev = this.routeHistory.pop();
    if (prev && prev !== 'game' && prev !== 'loading') {
      void this.navigate(prev, {}, { replace: true });
    } else {
      void this.navigate(fallback, {}, { replace: true });
    }
  }

  /** Apply accent colors locally on a screen root (used by song/result/game screens). */
  applyLocalAccent(node: HTMLElement, accent: string, accent2: string): void {
    const [r, g, b] = hexToRgb(accent);
    const [r2, g2, b2] = hexToRgb(accent2);
    node.style.setProperty('--accent', accent);
    node.style.setProperty('--accent-rgb', `${r}, ${g}, ${b}`);
    node.style.setProperty('--accent-2', accent2);
    node.style.setProperty('--accent2-rgb', `${r2}, ${g2}, ${b2}`);
  }

  lang(): 'fr' | 'en' {
    return getLang();
  }
}
