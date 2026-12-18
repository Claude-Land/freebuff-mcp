import type { Screen, ScreenCtx } from '../App';
import type { SongDef } from '../../core/types';
import { formatInt } from '../../core/utils';
import { ACHIEVEMENTS, dailyDef } from '../../progression/challenges';
import { COSMETICS, getItem } from '../../progression/cosmetics';
import { UI_IMAGES } from '../../core/Assets';
import { t, loc } from '../i18n';
import { el, clear, icon, toast } from '../dom';

export class HomeScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    this.render();
  }

  unmount(): void {
    /* no timers */
  }

  private claimableCount(): number {
    const d = this.app.player.data;
    let n = 0;
    for (const it of d.daily.items) {
      const def = dailyDef(it.defId);
      if (def && !it.claimed && it.progress >= def.target) n++;
    }
    for (const a of ACHIEVEMENTS) {
      const p = d.achievements[a.id];
      if (p && !p.claimed && p.progress >= a.target) n++;
    }
    return n;
  }

  private featuredSong(): SongDef | null {
    const d = this.app.player.data;
    if (d.lastSongId) {
      const last = this.app.catalog.song(d.lastSongId);
      if (last) return last;
    }
    return this.app.catalog.songs[0] ?? null;
  }

  private render(): void {
    const app = this.app;
    const root = this.root;
    const player = app.player;
    player.ensureDaily();
    const d = player.data;
    const lvl = player.level;
    clear(root);

    const orbA = 'assets/pulse/Cosmetics/Skins/Balls/skin_05_holo_bubblegum.png';
    const orbB = 'assets/pulse/Cosmetics/Skins/Balls/skin_08_glass_rosewater.png';
    const orbC = 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png';
    const orbD = 'assets/pulse/Cosmetics/Skins/Balls/skin_16_jelly_galaxy.png';

    const bg = el('div', { class: 'home-bg' });
    bg.style.backgroundImage = `var(--menu-bg)`;
    const ambient = el('div', { class: 'ambient-orbs', 'aria-hidden': 'true' }, [
      el('img', { class: 'float-orb orb-a', src: orbA, alt: '' }),
      el('img', { class: 'float-orb orb-b', src: orbD, alt: '' }),
      el('img', { class: 'float-orb orb-c', src: orbC, alt: '' }),
      el('img', { class: 'float-orb orb-d', src: orbB, alt: '' }),
    ]);

    /* Top bar */
    const avatar = UI_IMAGES.avatars[0];
    const frame = UI_IMAGES.avatarFrames[0];
    const profileChip = el(
      'button',
      {
        class: 'profile-chip glass',
        type: 'button',
        onClick: () => {
          app.sfx.play('ui');
          void app.navigate('profile');
        },
      },
      [
        el('span', { class: 'avatar-wrap' }, [
          icon('profile', 'avatar-icon', ''),
          el('img', { class: 'avatar-frame', src: frame, alt: '' }),
        ]),
        el('span', { class: 'profile-chip-text' }, [
          el('span', { class: 'profile-chip-name' }, d.name),
          el('span', { class: 'profile-chip-level' }, `${t('common.level', { level: lvl.level })} · ${Math.round(lvl.progress * 100)} %`),
        ]),
      ],
    );
    void avatar;

    const coinPill = el('div', { class: 'coin-pill glass', title: t('common.coins') }, [
      el('img', { src: UI_IMAGES.coin, alt: '' }),
      el('span', { class: 'coin-value' }, formatInt(d.coins)),
    ]);

    const topbar = el('header', { class: 'topbar home-topbar' }, [
      el('div', { class: 'brand' }, [
        el('img', { class: 'brand-logo', src: 'assets/pulse/Branding/Logo/pulse_logo_primary_on_dark.png', alt: 'PULSE' }),
      ]),
      el('div', { class: 'topbar-right' }, [
        profileChip,
        coinPill,
        el('button', {
          class: 'icon-circle glass', type: 'button', 'aria-label': t('nav.settings'), title: t('nav.settings'),
          onClick: () => {
            app.sfx.play('ui');
            void app.navigate('settings');
          },
        }, icon('settings', 'icon', '')),
      ]),
    ]);

    /* Hero */
    const feat = this.featuredSong();
    const lastSong = d.lastSongId ? app.catalog.song(d.lastSongId) : undefined;
    let featuredMini: HTMLElement | null = null;
    if (feat) {
      const diff = lastSong ? d.lastDifficulty ?? 'normal' : 'normal';
      const rec = lastSong ? player.getRecord(feat.id, diff) : undefined;
      const onOpen = () => {
        app.sfx.play('ui');
        if (lastSong) void app.navigate('game', { songId: feat.id, difficulty: diff });
        else void app.navigate('songs', { select: feat.id });
      };
      featuredMini = el(
        'button',
        { class: 'featured-mini glass', type: 'button', onClick: onOpen },
        [
          el('span', { class: 'featured-thumb', style: { backgroundImage: `url("${feat.background}")` } }),
          el('span', { class: 'featured-info' }, [
            el('span', { class: 'eyebrow' }, lastSong ? t('home.continue') : t('home.featured')),
            el('span', { class: 'featured-title' }, feat.title),
            el('span', { class: 'featured-meta' }, `${feat.environmentName} · ${feat.bpm} BPM${rec ? ` · ${t('home.bestScore', { score: formatInt(rec.bestScore) })}` : ''}`),
          ]),
          el('span', { class: 'featured-play' }, icon(lastSong ? 'play' : 'music', 'icon', '')),
        ],
      );
    }

    const hero = el('section', { class: 'home-hero' }, [
      el('div', { class: 'hero-copy' }, [
        el('div', { class: 'hero-eyebrow' }, t('home.welcome', { name: d.name })),
        el('h1', { class: 'hero-tagline' }, t('app.tagline')),
      ]),
      el(
        'button',
        {
          class: 'play-cta', type: 'button',
          onClick: () => {
            app.sfx.play('confirm');
            void app.navigate('songs');
          },
        },
        [
          el('span', { class: 'play-cta-icon' }, icon('play', 'icon', '')),
          el('span', { class: 'play-cta-text' }, [
            el('span', { class: 'play-cta-label' }, t('home.play')),
            el('span', { class: 'play-cta-sub' }, t('home.playSub')),
          ]),
          el('span', { class: 'play-cta-shine', 'aria-hidden': 'true' }),
        ],
      ),
      !d.tutorialDone
        ? el('button', {
            class: 'tutorial-banner glass', type: 'button',
            onClick: () => {
              app.sfx.play('confirm');
              void app.navigate('game', { tutorial: true });
            },
          }, [
            el('img', { src: 'assets/pulse/Icons/icon_star.png', alt: '', class: 'tutorial-banner-icon' }),
            el('span', { class: 'tutorial-banner-text' }, [
              el('strong', {}, t('home.tutorialTitle')),
              el('span', {}, t('home.tutorialDesc')),
            ]),
            el('span', { class: 'pill-cta' }, t('home.tutorialCta')),
          ])
        : featuredMini,
    ]);

    /* Daily card */
    const dailyRows: HTMLElement[] = [];
    for (const item of d.daily.items) {
      const def = dailyDef(item.defId);
      if (!def) continue;
      const done = item.progress >= def.target;
      const ratio = Math.min(1, item.progress / def.target);
      const claimBtn = item.claimed
        ? el('span', { class: 'mini-status claimed' }, t('common.claimed'))
        : done
          ? el('button', {
              class: 'mini-claim', type: 'button',
              onClick: (e: Event) => {
                e.stopPropagation();
                const gained = player.claimDaily(def.id);
                if (gained > 0) {
                  app.sfx.play('coin');
                  toast(t('toast.dailyClaimed', { n: gained }), 'success');
                  this.render();
                }
              },
            }, t('home.claim'))
          : el('span', { class: 'mini-progress-num' }, `${Math.min(item.progress, def.target)}/${def.target}`);
      dailyRows.push(
        el('div', { class: `daily-row ${done ? 'done' : ''} ${item.claimed ? 'claimed' : ''}` }, [
          el('div', { class: 'daily-row-main' }, [
            el('div', { class: 'daily-row-title' }, loc(def.title)),
            el('div', { class: 'daily-row-desc' }, loc(def.desc)),
            el('div', { class: 'bar' }, el('div', { class: 'bar-fill', style: { width: `${ratio * 100}%` } })),
          ]),
          el('div', { class: 'daily-row-side' }, [
            el('span', { class: 'mini-reward' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), `+${def.reward}`]),
            claimBtn,
          ]),
        ]),
      );
    }
    const dailyCard = el('section', { class: 'daily-card glass' }, [
      el('div', { class: 'section-head' }, [
        el('div', {}, [
          el('div', { class: 'section-title' }, t('home.daily')),
          el('div', { class: 'section-sub' }, t('home.dailySub')),
        ]),
        el('button', {
          class: 'link-btn', type: 'button',
          onClick: () => {
            app.sfx.play('ui');
            void app.navigate('challenges');
          },
        }, t('home.seeAll')),
      ]),
      el('div', { class: 'daily-list' }, dailyRows),
    ]);

    /* Tiles */
    const nClaim = this.claimableCount();
    const ownedCount = d.owned.filter((id) => {
      const it = getItem(id);
      return it && it.unlock.type !== 'default';
    }).length;
    const totalCosmetics = COSMETICS.filter((c) => c.category !== 'badge').length;
    const tiles = el('nav', { class: 'home-tiles' }, [
      this.tile('shop', t('nav.collection'), t('home.collectionSub'), '', () => app.navigate('collection'), false),
      this.tile('trophy', t('nav.challenges'), t('home.challengesSub'), nClaim > 0 ? String(nClaim) : '', () => app.navigate('challenges'), nClaim > 0),
      this.tile('profile', t('nav.profile'), t('home.profileSub'), '', () => app.navigate('profile'), false),
      this.tile('settings', t('nav.settings'), t('home.settingsSub'), '', () => app.navigate('settings'), false),
    ]);
    void ownedCount;
    void totalCosmetics;

    const main = el('main', { class: 'home-main' }, [
      hero,
      el('div', { class: 'home-side' }, [dailyCard, tiles]),
    ]);

    // XP strip at the bottom of hero.
    const xpStrip = el('div', { class: 'home-xp' }, [
      el('span', { class: 'home-xp-label' }, t('home.levelProgress', { level: lvl.level })),
      el('div', { class: 'bar xp-bar' }, el('div', { class: 'bar-fill', style: { width: `${Math.round(lvl.progress * 100)}%` } })),
      el('span', { class: 'home-xp-value' }, `${lvl.currentXp} / ${lvl.needed} XP`),
    ]);
    hero.appendChild(xpStrip);

    root.append(bg, ambient, topbar, main);
  }

  private tile(iconName: string, title: string, sub: string, badge: string, go: () => void, highlight: boolean): HTMLElement {
    const app = this.app;
    return el(
      'button',
      {
        class: `home-tile glass ${highlight ? 'has-badge' : ''}`,
        type: 'button',
        onClick: () => {
          app.sfx.play('ui');
          void go();
        },
      },
      [
        el('span', { class: 'home-tile-icon' }, icon(iconName, 'icon', '')),
        el('span', { class: 'home-tile-text' }, [
          el('span', { class: 'home-tile-title' }, title),
          el('span', { class: 'home-tile-sub' }, sub),
        ]),
        badge ? el('span', { class: 'tile-badge' }, badge) : null,
      ],
    );
  }
}
