import type { Screen, ScreenCtx } from '../App';
import type { Judgment, PlayResult, RewardSummary } from '../../core/types';
import type { ActionReward } from '../../progression/PlayerState';
import { clamp, easeOutCubic, formatInt, formatPercent, formatTime, localDateKey } from '../../core/utils';
import { UI_IMAGES } from '../../core/Assets';
import { levelInfo } from '../../progression/PlayerState';
import { ACHIEVEMENT_MAP, dailyChallengeForDate, dailyChallengeSuccess } from '../../progression/challenges';
import { cosmeticName, getItem, RARITY_COLORS } from '../../progression/cosmetics';
import { settingsStore } from '../../settings/Settings';
import { t, loc, getLang } from '../i18n';
import { el, clear, icon, toast } from '../dom';

interface ResultParams {
  result: PlayResult;
  reward?: RewardSummary;
  tutorial?: boolean;
  actionReward?: ActionReward;
  firstTime?: boolean;
  songTitle?: string;
  background?: string;
  accent?: string;
  accent2?: string;
  songId?: string;
  difficulty?: string;
}

const JUDGMENTS: Judgment[] = ['perfect', 'great', 'good', 'miss'];

export class ResultScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private params!: ResultParams;
  private raf = 0;
  private timers = new Set<number>();

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    this.params = (ctx.params ?? {}) as unknown as ResultParams;
    if (!this.params?.result) {
      void this.app.navigate('home', {}, { replace: true });
      return;
    }
    if (this.params.tutorial) this.renderTutorial();
    else this.renderResult();
  }

  unmount(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    for (const id of this.timers) clearTimeout(id);
    this.timers.clear();
  }

  private later(fn: () => void, ms: number): void {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      fn();
    }, ms);
    this.timers.add(id);
  }

  /* ------------------------------ Tutorial ------------------------------ */

  private renderTutorial(): void {
    const app = this.app;
    const p = this.params;
    const root = this.root;
    clear(root);
    const accent = p.accent ?? '#7C4DFF';
    const accent2 = p.accent2 ?? '#FF4FA8';
    app.applyLocalAccent(root, accent, accent2);
    const bg = el('div', { class: 'screen-bg result-bg' });
    bg.style.backgroundImage = `linear-gradient(180deg, rgba(7,6,20,0.8), rgba(7,6,20,0.94)), url("${p.background ?? 'assets/pulse/Backgrounds/bg_04_digital_ocean.webp'}")`;

    const learned = ['tap', 'hold', 'slide', 'double', 'special'].map((type) =>
      el('span', { class: `learned-chip type-${type}` }, [
        el('strong', {}, this.noteLabel(type)),
        el('span', {}, this.noteShort(type)),
      ]),
    );

    const rewardBox = el('div', { class: 'tutorial-reward glass' }, [
      el('img', { src: UI_IMAGES.coin, alt: '', class: 'tutorial-reward-coin' }),
      el('div', { class: 'tutorial-reward-text' }, [
        el('span', { class: 'eyebrow' }, t('result.tutorialReward')),
        p.firstTime
          ? el('strong', {}, `${t('common.pcs', { n: p.actionReward?.coins ?? 150 })}  ·  +${p.actionReward?.xp ?? 80} XP`)
          : el('strong', { class: 'muted' }, t('result.tutorialRewardDone')),
      ]),
    ]);

    const newAch = p.actionReward?.newlyCompleted ?? [];
    const unlocked = p.actionReward?.newlyUnlocked ?? [];

    const buttons = el('div', { class: 'result-actions-row' }, [
      el('button', {
        class: 'btn btn-primary', type: 'button',
        onClick: () => {
          app.sfx.play('confirm');
          void app.navigate('songs', { select: app.catalog.songs[0]?.id, difficulty: 'easy' }, { replace: true });
        },
      }, [icon('play', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('result.changeSong'))]),
      el('button', {
        class: 'btn btn-secondary', type: 'button',
        onClick: () => {
          app.sfx.play('ui');
          void app.navigate('home', {}, { replace: true });
        },
      }, [icon('home', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('result.home'))]),
    ]);

    const card = el('div', { class: 'tutorial-result glass' }, [
      el('div', { class: 'tutorial-result-orb' }, [
        el('img', { src: 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png', alt: '' }),
        el('span', { class: 'tutorial-result-check' }, icon('check', 'icon', '')),
      ]),
      el('div', { class: 'eyebrow' }, t('game.tutorial')),
      el('h1', { class: 'tutorial-result-title' }, t('result.tutorialTitle')),
      el('p', { class: 'tutorial-result-sub' }, t('result.tutorialSub')),
      el('div', { class: 'learned-row' }, learned),
      rewardBox,
      newAch.length || unlocked.length
        ? el('div', { class: 'tutorial-extras' }, [
            ...newAch.map((id) => {
              const def = ACHIEVEMENT_MAP.get(id);
              return def ? el('div', { class: 'extra-row' }, [icon('trophy', 'extra-icon', ''), `${t('toast.achievement', { title: loc(def.title) })}`]) : null;
            }),
            ...unlocked.map((id) => {
              const it = getItem(id);
              return it ? el('div', { class: 'extra-row' }, [icon('star', 'extra-icon', ''), `${t('toast.unlocked', { name: cosmeticName(it) })}`]) : null;
            }),
          ])
        : null,
      buttons,
    ]);

    root.append(bg, el('div', { class: 'tutorial-result-wrap' }, card));
    app.sfx.play('record');
  }

  private noteLabel(type: string): string {
    switch (type) {
      case 'tap': return t('game.noteTap');
      case 'hold': return t('game.noteHold');
      case 'slide': return t('game.noteSlide');
      case 'double': return t('game.noteDouble');
      case 'special': return t('game.noteSpecial');
      default: return type;
    }
  }

  private noteShort(type: string): string {
    const map: Record<string, { fr: string; en: string }> = {
      tap: { fr: 'Touche au bon moment', en: 'Tap on time' },
      hold: { fr: 'Maintiens la traînée', en: 'Hold the ribbon' },
      slide: { fr: 'Glisse vers l’anneau', en: 'Slide to the ring' },
      double: { fr: 'Deux doigts simultanés', en: 'Two fingers at once' },
      special: { fr: 'Bonus et onde de choc', en: 'Bonus and shockwave' },
    };
    const l = map[type];
    return l ? l[getLang()] : '';
  }

  /* ------------------------------- Normal ------------------------------- */

  private renderResult(): void {
    const app = this.app;
    const p = this.params;
    const result = p.result;
    const reward: RewardSummary = p.reward ?? {
      baseCoins: 0, firstClearBonus: 0, fullComboBonus: 0, allPerfectBonus: 0, recordBonus: 0, totalCoins: 0,
      xpGained: 0, levelBefore: app.player.level.level, levelAfter: app.player.level.level,
      xpBefore: app.player.data.xp, xpAfter: app.player.data.xp, newRecord: false, firstClear: false,
      unlocked: [], completedAchievements: [],
    };
    const song = app.catalog.song(result.songId);
    const accent = song?.accent ?? app.player.theme().accent;
    const accent2 = song?.accent2 ?? app.player.theme().accent2;
    const root = this.root;
    clear(root);
    app.applyLocalAccent(root, accent, accent2);

    const bgUrl = song ? app.player.backgroundForSong(song.background) : app.player.theme().bg;
    const bg = el('div', { class: 'screen-bg result-bg' });
    bg.style.backgroundImage = `linear-gradient(180deg, rgba(7,6,20,0.78), rgba(7,6,20,0.93)), url("${bgUrl}")`;

    const reduce = settingsStore.get().reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    /* Topbar */
    const topbar = el('header', { class: 'topbar result-topbar' }, [
      el('div', { class: 'topbar-left' }, [
        el('button', {
          class: 'icon-circle glass', type: 'button', 'aria-label': t('result.home'),
          onClick: () => {
            app.sfx.play('ui');
            void app.navigate('home', {}, { replace: true });
          },
        }, icon('home', 'icon', '')),
        el('div', { class: 'result-song-line' }, [
          el('span', { class: 'eyebrow' }, t('result.summary')),
          el('strong', {}, `${song?.title ?? result.songId} · ${t(`diff.${result.difficulty}`)} · ${t('songs.level', { level: result.level })}`),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'coin-pill glass' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('span', {}, formatInt(app.player.data.coins))]),
      ]),
    ]);

    /* Left: rank + score */
    const badges: HTMLElement[] = [];
    if (reward.newRecord) {
      badges.push(el('div', { class: 'result-badge new' }, [el('img', { src: UI_IMAGES.badges.new, alt: '' }), el('span', {}, t('result.newRecord'))]));
    }
    if (result.allPerfect) {
      badges.push(el('div', { class: 'result-badge ap' }, [el('img', { src: UI_IMAGES.badges.ss, alt: '' }), el('span', {}, t('result.allPerfectTag'))]));
    } else if (result.fullCombo) {
      badges.push(el('div', { class: 'result-badge fc' }, [el('img', { src: UI_IMAGES.badges.fc, alt: '' }), el('span', {}, t('result.fullComboTag'))]));
    }

    const scoreEl = el('span', { class: 'result-score-value' }, reduce ? formatInt(result.score) : '0');
    const rankLetter = el('span', { class: `result-rank-letter rank-${result.rank}` }, result.rank);
    const left = el('section', { class: 'result-left glass' }, [
      el('div', { class: 'result-rank-wrap' }, [
        el('img', { class: 'result-rank-ring', src: 'assets/pulse/UI/Progress/progress_ring_512.png', alt: '' }),
        rankLetter,
        el('span', { class: 'result-rank-caption' }, t('result.rank')),
      ]),
      badges.length ? el('div', { class: 'result-badges' }, badges) : null,
      el('div', { class: 'result-score-box' }, [
        el('span', { class: 'hud-caption' }, t('result.score')),
        scoreEl,
        el('span', { class: 'result-max-score' }, t('result.maxScore', { score: formatInt(result.maxScore) })),
      ]),
      el('div', { class: 'result-rank-meta' }, [
        el('span', {}, `${song?.title ?? result.songId}`),
        el('span', { class: 'dot-sep' }, '·'),
        el('span', {}, t(`diff.${result.difficulty}`)),
        el('span', { class: 'dot-sep' }, '·'),
        el('span', {}, `${song?.bpm ?? 0} BPM · ${formatTime(song?.duration ?? 0)}`),
      ]),
    ]);

    /* Middle: stats + judgments */
    const total = Math.max(1, result.totalNotes);
    const statCell = (label: string, value: string, cls = '') =>
      el('div', { class: `stat-cell ${cls}` }, [el('span', { class: 'stat-label' }, label), el('strong', { class: 'stat-value' }, value)]);
    const stats = el('div', { class: 'result-stats' }, [
      statCell(t('result.accuracy'), formatPercent(result.accuracy, 2), 'accent'),
      statCell(t('result.maxCombo'), `${formatInt(result.maxCombo)} / ${formatInt(result.totalNotes)}`),
      statCell(t('result.special'), `${formatInt(result.specialHits)} ★`),
    ]);

    const rows = JUDGMENTS.map((j, i) => {
      const count = result.counts[j];
      const ratio = (count / total) * 100;
      return el('div', { class: `judgment-row j-${j}`, style: { animationDelay: `${reduce ? 0 : 0.18 + i * 0.09}s` } }, [
        el('img', { class: 'judgment-row-img', src: UI_IMAGES.judgment[j], alt: j }),
        el('div', { class: 'judgment-bar' }, el('div', { class: 'judgment-bar-fill', style: { width: `${ratio}%` } })),
        el('strong', { class: 'judgment-count' }, formatInt(count)),
      ]);
    });

    const middle = el('section', { class: 'result-mid glass' }, [
      stats,
      el('div', { class: 'result-section-title' }, t('result.judgments')),
      el('div', { class: 'judgment-rows' }, rows),
      el('div', { class: 'result-watermark' }, el('img', { src: 'assets/pulse/Branding/Logo/pulse_logo_mark.png', alt: '' })),
    ]);

    /* Right: reward + xp + unlocks + actions */
    const coinRows: HTMLElement[] = [
      el('div', { class: 'coin-row base' }, [el('span', {}, t('result.base')), el('strong', {}, `+${formatInt(reward.baseCoins)}`)]),
    ];
    if (reward.firstClearBonus > 0) coinRows.push(el('div', { class: 'coin-row bonus' }, [el('span', {}, t('result.firstClear')), el('strong', {}, `+${formatInt(reward.firstClearBonus)}`)]));
    if (reward.fullComboBonus > 0) coinRows.push(el('div', { class: 'coin-row bonus' }, [el('span', {}, t('result.fullCombo')), el('strong', {}, `+${formatInt(reward.fullComboBonus)}`)]));
    if (reward.allPerfectBonus > 0) coinRows.push(el('div', { class: 'coin-row bonus' }, [el('span', {}, t('result.allPerfect')), el('strong', {}, `+${formatInt(reward.allPerfectBonus)}`)]));
    if (reward.recordBonus > 0) coinRows.push(el('div', { class: 'coin-row bonus' }, [el('span', {}, t('result.recordBonus')), el('strong', {}, `+${formatInt(reward.recordBonus)}`)]));

    const totalCoins = el('strong', { class: 'reward-total-value' }, reduce ? formatInt(reward.totalCoins) : '0');
    const xpBarFill = el('div', { class: 'bar-fill' });
    const xpAfter = levelInfo(reward.xpAfter);
    const xpBefore = levelInfo(reward.xpBefore);
    const targetP = Math.round(xpAfter.progress * 100);
    const startP = reward.levelAfter > reward.levelBefore ? 0 : Math.round(xpBefore.progress * 100);
    xpBarFill.style.width = reduce ? `${targetP}%` : `${startP}%`;

    const rewardBox = el('div', { class: 'reward-box' }, [
      el('div', { class: 'reward-total' }, [
        el('img', { src: UI_IMAGES.coin, alt: '', class: 'reward-coin' }),
        el('div', {}, [
          el('span', { class: 'reward-total-label' }, t('result.coins')),
          totalCoins,
        ]),
      ]),
      el('div', { class: 'coin-breakdown' }, coinRows),
      el('div', { class: 'xp-block' }, [
        el('div', { class: 'xp-row' }, [
          el('span', {}, t('result.xp')),
          el('strong', {}, `+${formatInt(reward.xpGained)} XP`),
        ]),
        el('div', { class: 'bar xp-bar' }, xpBarFill),
        el('div', { class: 'xp-sub' }, [
          el('span', {}, t('result.level', { level: xpAfter.level })),
          reward.levelAfter > reward.levelBefore ? el('span', { class: 'level-up-chip' }, t('result.levelUp', { level: reward.levelAfter })) : null,
        ]),
      ]),
    ]);

    const extras: HTMLElement[] = [];
    if (reward.unlocked.length) {
      extras.push(el('div', { class: 'extras-title' }, t('result.unlocked')));
      for (const id of reward.unlocked) {
        const it = getItem(id);
        if (!it) continue;
        extras.push(el('div', { class: 'unlock-row' }, [
          el('span', { class: 'unlock-thumb' }, it.asset ? el('img', { src: it.asset, alt: '', loading: 'lazy' }) : null),
          el('span', { class: 'unlock-name' }, cosmeticName(it)),
          el('span', { class: 'rarity-tag', style: { color: RARITY_COLORS[it.rarity], borderColor: RARITY_COLORS[it.rarity] } }, t(`collection.rarity.${it.rarity}`)),
        ]));
      }
    }
    if (reward.completedAchievements.length) {
      extras.push(el('div', { class: 'extras-title extras-title-row' }, [
        el('span', {}, t('result.achievements')),
        el('span', { class: 'extras-hint' }, t('result.claimHint')),
      ]));
      for (const id of reward.completedAchievements) {
        const def = ACHIEVEMENT_MAP.get(id);
        if (!def) continue;
        extras.push(el('div', { class: 'ach-row' }, [icon('trophy', 'ach-icon', ''), el('span', {}, loc(def.title)), el('span', { class: 'ach-reward' }, `+${def.reward}`)]));
      }
    }

    const retryBtn = el('button', {
      class: 'btn btn-primary result-retry', type: 'button',
      onClick: () => {
        app.sfx.play('confirm');
        void app.navigate('game', { songId: result.songId, difficulty: result.difficulty }, { replace: true });
      },
    }, [icon('restart', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('result.retry'))]);

    const songsBtn = el('button', {
      class: 'btn btn-secondary', type: 'button',
      onClick: () => {
        app.sfx.play('ui');
        void app.navigate('songs', { select: result.songId, difficulty: result.difficulty }, { replace: true });
      },
    }, [icon('music', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('result.changeSong'))]);

    const right = el('section', { class: 'result-right glass' }, [
      el('div', { class: 'result-right-scroll' }, [
        el('div', { class: 'result-section-title' }, t('result.rewards')),
        rewardBox,
        extras.length ? el('div', { class: 'result-extras' }, extras) : null,
      ]),
      el('div', { class: 'result-actions' }, [retryBtn, songsBtn]),
    ]);

    const main = el('main', { class: 'result-layout' }, [left, middle, right]);
    root.append(bg, topbar, main);

    // Short feedback when this run was today's daily challenge chart.
    if (!result.isTutorial && result.finished) {
      const challenge = dailyChallengeForDate(localDateKey(app.player.now()));
      if (result.songId === challenge.songId && result.difficulty === challenge.difficulty) {
        const cleared = dailyChallengeSuccess(challenge, result);
        toast(t(cleared ? 'challenge.toastSuccess' : 'challenge.toastFail'), cleared ? 'success' : 'info');
      }
    }

    /* Animations */
    const finishAnim = () => {
      if (reduce) {
        totalCoins.textContent = formatInt(reward.totalCoins);
        xpBarFill.style.width = `${targetP}%`;
        return;
      }
      const t0 = performance.now();
      const dur = 1200;
      const tick = (now: number) => {
        const k = clamp((now - t0) / dur, 0, 1);
        const e = easeOutCubic(k);
        scoreEl.textContent = formatInt(Math.round(result.score * e));
        totalCoins.textContent = formatInt(Math.round(reward.totalCoins * e));
        if (k < 1) {
          this.raf = requestAnimationFrame(tick);
        } else {
          scoreEl.textContent = formatInt(result.score);
          totalCoins.textContent = formatInt(reward.totalCoins);
        }
      };
      this.raf = requestAnimationFrame(tick);
      this.later(() => {
        xpBarFill.style.width = `${targetP}%`;
      }, 650);
    };
    if (reduce) {
      finishAnim();
    } else {
      requestAnimationFrame(() => {
        this.root.classList.add('animate-in');
      });
      finishAnim();
    }

    // Sound feedback.
    this.later(() => {
      const highRank = ['S', 'SS', 'SSS'].includes(result.rank);
      if (reward.newRecord || highRank) app.sfx.play('rank');
      else app.sfx.play('confirm');
    }, 260);
  }
}
