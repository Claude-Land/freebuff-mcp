import type { Screen, ScreenCtx } from '../App';
import type { CosmeticItem, DifficultyKey } from '../../core/types';
import { formatInt, formatPercent, formatTime } from '../../core/utils';
import { UI_IMAGES } from '../../core/Assets';
import { ACHIEVEMENTS } from '../../progression/challenges';
import { itemsByCategory } from '../../progression/cosmetics';
import { t } from '../i18n';
import { el, clear, icon, formatLongDate } from '../dom';

const DIFFS: DifficultyKey[] = ['easy', 'normal', 'hard', 'expert'];

export class ProfileScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private editing = false;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    this.editing = false;
    this.render();
  }

  unmount(): void {
    /* no timers */
  }

  private render(): void {
    const app = this.app;
    const player = app.player;
    const d = player.data;
    const lvl = player.level;
    const root = this.root;
    clear(root);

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
          el('h1', {}, t('profile.title')),
          el('p', {}, t('profile.subtitle')),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'coin-pill glass' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('span', {}, formatInt(d.coins))]),
      ]),
    ]);

    /* Profile card */
    let nameArea: HTMLElement;
    if (this.editing) {
      const input = el('input', { class: 'name-input', type: 'text', maxlength: '16', value: d.name, placeholder: t('profile.namePlaceholder'), 'aria-label': t('profile.namePlaceholder') });
      const save = () => {
        const v = input.value.trim();
        if (v) {
          player.setName(v);
          app.sfx.play('confirm');
        }
        this.editing = false;
        this.render();
      };
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') save();
        if (e.key === 'Escape') {
          this.editing = false;
          this.render();
        }
      });
      nameArea = el('div', { class: 'name-edit' }, [input, el('button', { class: 'btn btn-primary btn-small', type: 'button', onClick: save }, t('profile.save'))]);
      window.setTimeout(() => {
        input.focus();
        input.select();
      }, 0);
    } else {
      nameArea = el('div', { class: 'name-row' }, [
        el('h2', { class: 'profile-name' }, d.name),
        el('button', {
          class: 'icon-mini glass', type: 'button', 'aria-label': t('profile.edit'), title: t('profile.edit'),
          onClick: () => {
            app.sfx.play('ui');
            this.editing = true;
            this.render();
          },
        }, icon('settings', 'mini-icon', '')),
      ]);
    }

    const badgeCount = itemsByCategory('badge').filter((b) => player.owns(b.id)).length;
    const profileCard = el('section', { class: 'profile-card glass' }, [
      el('div', { class: 'profile-avatar' }, [
        el('img', { class: 'profile-avatar-img', src: UI_IMAGES.avatars[0], alt: '' }),
        el('img', { class: 'profile-avatar-frame', src: UI_IMAGES.avatarFrames[0], alt: '' }),
        el('span', { class: 'profile-level-badge' }, String(lvl.level)),
      ]),
      nameArea,
      el('div', { class: 'profile-level-line' }, [el('strong', {}, t('profile.level', { level: lvl.level })), el('span', {}, `${formatInt(lvl.currentXp)} / ${formatInt(lvl.needed)} XP`)]),
      el('div', { class: 'bar xp-bar profile-xp' }, el('div', { class: 'bar-fill', style: { width: `${Math.round(lvl.progress * 100)}%` } })),
      el('div', { class: 'profile-quick' }, [
        el('div', { class: 'quick-cell' }, [icon('star', 'quick-icon', ''), el('span', {}, t('nav.collection')), el('strong', {}, `${d.owned.length}`)]),
        el('div', { class: 'quick-cell' }, [icon('trophy', 'quick-icon', ''), el('span', {}, t('profile.badges')), el('strong', {}, `${badgeCount}/6`)]),
        el('div', { class: 'quick-cell' }, [icon('music', 'quick-icon', ''), el('span', {}, t('profile.totalPlays')), el('strong', {}, formatInt(d.totalPlays))]),
      ]),
      el('div', { class: 'profile-since' }, t('profile.since', { date: formatLongDate(d.createdAt, app.lang()) })),
    ]);

    /* Stats */
    const accAvg = d.totalNotes > 0 ? ((d.totalPerfect + d.totalGreat * 0.8 + d.totalGood * 0.5) / d.totalNotes) * 100 : 0;
    const stat = (label: string, value: string, iconName?: string) =>
      el('div', { class: 'profile-stat glass' }, [
        iconName ? icon(iconName, 'stat-icon', '') : null,
        el('span', { class: 'stat-label' }, label),
        el('strong', { class: 'stat-value' }, value),
      ]);
    const playTime = d.totalTimeSec >= 3600
      ? `${Math.floor(d.totalTimeSec / 3600)} h ${Math.floor((d.totalTimeSec % 3600) / 60)} min`
      : `${Math.floor(d.totalTimeSec / 60)} min ${Math.floor(d.totalTimeSec % 60)} s`;
    const statsGrid = el('div', { class: 'profile-stats-grid' }, [
      stat(t('profile.totalPlays'), formatInt(d.totalPlays), 'music'),
      stat(t('profile.totalScore'), formatInt(d.totalScore), 'star'),
      stat(t('profile.totalNotes'), formatInt(d.totalNotes), 'bolt'),
      stat(t('profile.perfects'), formatInt(d.totalPerfect), 'check'),
      stat(t('profile.bestCombo'), formatInt(d.bestCombo), 'heart'),
      stat(t('profile.accuracy'), formatPercent(accAvg, 1)),
      stat(t('profile.playTime'), playTime),
      stat(t('profile.coinsEarned'), formatInt(d.coinsEarned)),
    ]);

    /* Badge wall */
    const badges = itemsByCategory('badge');
    const badgeWall = el('div', { class: 'badge-wall' }, badges.map((b: CosmeticItem) => {
      const owned = player.owns(b.id);
      return el('div', { class: `badge-item glass ${owned ? 'earned' : 'locked'}`, title: owned ? b.name : `${b.name} — ${t('profile.badgeLocked')}` }, [
        el('div', { class: 'badge-img-wrap' }, [
          b.asset ? el('img', { class: 'badge-img', src: b.asset, alt: b.name }) : null,
          !owned ? icon('lock', 'badge-lock', '') : null,
        ]),
        el('span', { class: 'badge-name' }, b.name),
      ]);
    }));

    /* Records */
    const recordsRows: HTMLElement[] = [];
    let hasAny = false;
    for (const song of app.catalog.songs) {
      const cells = DIFFS.map((diff) => {
        const rec = player.getRecord(song.id, diff);
        if (rec) hasAny = true;
        return el('td', { class: 'rec-cell' }, rec
          ? el('button', {
              class: 'rec-chip', type: 'button', title: `${t('songs.best')} · ${formatInt(rec.bestScore)}`,
              onClick: () => {
                app.sfx.play('ui');
                void app.navigate('songs', { select: song.id, difficulty: diff });
              },
            }, [
              el('span', { class: `rank-chip rank-${rec.bestRank}` }, rec.bestRank),
              el('span', { class: 'rec-score' }, formatInt(rec.bestScore)),
            ])
          : el('span', { class: 'rec-empty' }, '—'));
      });
      recordsRows.push(el('tr', {}, [
        el('td', { class: 'rec-song' }, [
          el('span', { class: 'rec-thumb', style: { backgroundImage: `url("${song.background}")` } }),
          el('span', { class: 'rec-song-name' }, song.title),
        ]),
        ...cells,
      ]));
    }

    const records = el('section', { class: 'profile-records glass' }, [
      el('div', { class: 'section-head' }, [
        el('div', { class: 'section-title' }, t('profile.records')),
        el('div', { class: 'section-sub' }, t('profile.subtitle')),
      ]),
      !hasAny ? el('div', { class: 'records-empty' }, t('profile.noRecords')) : null,
      el('table', { class: 'records-table' }, [
        el('thead', {}, el('tr', {}, [
          el('th', {}, t('nav.songs')),
          ...DIFFS.map((d) => el('th', {}, [icon('star', 'th-icon', ''), t(`diff.${d}`)])),
        ])),
        el('tbody', {}, recordsRows),
      ]),
    ]);

    /* Right column */
    const right = el('div', { class: 'profile-right' }, [
      el('div', { class: 'profile-stats-block' }, [
        el('div', { class: 'section-title' }, t('profile.stats')),
        statsGrid,
      ]),
      el('div', { class: 'profile-badges-block glass' }, [
        el('div', { class: 'section-head' }, [
          el('div', { class: 'section-title' }, t('profile.wall')),
          el('div', { class: 'section-sub' }, t('profile.badgesOwned', { n: badgeCount, total: badges.length })),
        ]),
        badgeWall,
      ]),
      records,
    ]);

    const achCount = ACHIEVEMENTS.filter((a) => (d.achievements[a.id]?.progress ?? 0) >= a.target).length;
    void achCount;
    void formatTime;

    root.append(bg, topbar, el('main', { class: 'profile-layout' }, [profileCard, right]));
  }
}
