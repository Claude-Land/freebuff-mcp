import type { Screen, ScreenCtx } from '../App';
import { formatInt } from '../../core/utils';
import { UI_IMAGES } from '../../core/Assets';
import { ACHIEVEMENTS, dailyDef } from '../../progression/challenges';
import { getItem } from '../../progression/cosmetics';
import { t, loc } from '../i18n';
import { el, clear, icon, toast } from '../dom';

type Tab = 'daily' | 'achievements';

export class ChallengesScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private tab: Tab = 'daily';

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    const params = ctx.params as { tab?: Tab };
    if (params?.tab === 'achievements' || params?.tab === 'daily') this.tab = params.tab;
    this.render();
  }

  unmount(): void {
    /* no timers */
  }

  private render(): void {
    const app = this.app;
    const player = app.player;
    const root = this.root;
    clear(root);
    player.ensureDaily();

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
          el('h1', {}, t('challenges.title')),
          el('p', {}, t('challenges.subtitle')),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'coin-pill glass' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('span', {}, formatInt(player.data.coins))]),
      ]),
    ]);

    const dailyDone = player.data.daily.items.filter((it) => dailyDef(it.defId) && it.progress >= dailyDef(it.defId)!.target).length;
    const achDone = ACHIEVEMENTS.filter((a) => (player.data.achievements[a.id]?.progress ?? 0) >= a.target).length;

    const tabs = el('div', { class: 'seg-tabs glass' }, [
      el('button', {
        class: `seg-tab ${this.tab === 'daily' ? 'active' : ''}`, type: 'button',
        onClick: () => {
          app.sfx.play('ui');
          this.tab = 'daily';
          this.render();
        },
      }, [icon('star', 'tab-icon', ''), el('span', {}, t('challenges.daily')), el('span', { class: 'tab-count' }, `${dailyDone}/3`)]),
      el('button', {
        class: `seg-tab ${this.tab === 'achievements' ? 'active' : ''}`, type: 'button',
        onClick: () => {
          app.sfx.play('ui');
          this.tab = 'achievements';
          this.render();
        },
      }, [icon('trophy', 'tab-icon', ''), el('span', {}, t('challenges.achievements')), el('span', { class: 'tab-count' }, `${achDone}/${ACHIEVEMENTS.length}`)]),
    ]);

    const content = this.tab === 'daily' ? this.renderDaily() : this.renderAchievements();

    root.append(bg, topbar, el('main', { class: 'challenges-main' }, [tabs, content]));
  }

  private renderDaily(): HTMLElement {
    const app = this.app;
    const player = app.player;
    const items = player.data.daily.items;
    const cards: HTMLElement[] = [];
    let allClaimed = true;
    let anyClaimed = false;

    for (const item of items) {
      const def = dailyDef(item.defId);
      if (!def) continue;
      const done = item.progress >= def.target;
      const ratio = Math.min(1, item.progress / def.target);
      if (!item.claimed) allClaimed = false;
      if (item.claimed) anyClaimed = true;
      const claimable = done && !item.claimed;

      cards.push(
        el('article', { class: `challenge-card glass ${done ? 'done' : ''} ${claimable ? 'claimable' : ''} ${item.claimed ? 'claimed' : ''}` }, [
          el('div', { class: 'challenge-top' }, [
            el('span', { class: 'challenge-icon' }, icon(done ? 'check' : 'star', 'icon', '')),
            el('span', { class: 'challenge-reward' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), `+${def.reward}`]),
          ]),
          el('h3', { class: 'challenge-title' }, loc(def.title)),
          el('p', { class: 'challenge-desc' }, loc(def.desc)),
          el('div', { class: 'challenge-progress' }, [
            el('div', { class: 'bar' }, el('div', { class: 'bar-fill', style: { width: `${ratio * 100}%` } })),
            el('span', { class: 'challenge-progress-num' }, t('challenges.progressLabel', { a: Math.min(item.progress, def.target), b: def.target })),
          ]),
          el('div', { class: 'challenge-foot' }, [
            item.claimed
              ? el('span', { class: 'status-pill claimed' }, [icon('check', 'status-icon', ''), t('common.claimed')])
              : done
                ? el('button', {
                    class: 'btn btn-primary btn-claim', type: 'button',
                    onClick: () => {
                      const gained = player.claimDaily(def.id);
                      if (gained > 0) {
                        app.sfx.play('coin');
                        toast(t('challenges.claimToast', { n: gained }), 'success');
                        this.render();
                      }
                    },
                  }, [el('span', { class: 'btn-label' }, `${t('common.claim')} +${def.reward}`)])
                : el('span', { class: 'status-pill pending' }, `${Math.round(ratio * 100)} %`),
          ]),
        ]),
      );
    }

    const header = el('div', { class: 'challenges-head' }, [
      el('div', { class: 'daily-note' }, [icon('music', 'note-icon', ''), t('challenges.dailyNote')]),
      anyClaimed && allClaimed ? el('div', { class: 'all-claimed' }, [icon('trophy', 'note-icon', ''), t('challenges.allClaimed')]) : null,
    ]);

    return el('section', { class: 'challenges-panel daily-panel' }, [header, el('div', { class: 'daily-grid' }, cards)]);
  }

  private renderAchievements(): HTMLElement {
    const app = this.app;
    const player = app.player;
    const rows = ACHIEVEMENTS.map((def) => {
      const prog = player.data.achievements[def.id] ?? { progress: 0, claimed: false };
      const value = Math.min(prog.progress, def.target);
      const done = value >= def.target;
      const ratio = value / def.target;
      const badge = def.badge ? getItem(def.badge) : undefined;
      const unlockItems = (def.unlocks ?? []).map((id) => getItem(id)).filter(Boolean);
      return {
        def,
        prog,
        done,
        row: el('article', { class: `ach-card glass ${done ? 'done' : ''} ${done && !prog.claimed ? 'claimable' : ''} ${prog.claimed ? 'claimed' : ''}` }, [
          el('div', { class: `ach-icon-wrap ${badge ? 'has-badge' : ''}` }, [
            badge && badge.asset
              ? el('img', { class: `ach-badge-img ${player.owns(badge.id) ? '' : 'locked'}`, src: badge.asset, alt: '', loading: 'lazy' })
              : icon(done ? 'check' : 'star', 'ach-icon', ''),
          ]),
          el('div', { class: 'ach-body' }, [
            el('div', { class: 'ach-head' }, [
              el('h3', { class: 'ach-title' }, loc(def.title)),
              el('span', { class: 'ach-reward' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), `+${def.reward}`]),
            ]),
            el('p', { class: 'ach-desc' }, loc(def.desc)),
            el('div', { class: 'ach-progress' }, [
              el('div', { class: 'bar' }, el('div', { class: 'bar-fill', style: { width: `${Math.min(100, ratio * 100)}%` } })),
              el('span', { class: 'ach-progress-num' }, `${formatInt(value)} / ${formatInt(def.target)}`),
            ]),
            unlockItems.length
              ? el('div', { class: 'ach-unlocks' }, unlockItems.map((it) => it?.asset
                  ? el('span', { class: 'ach-unlock-item' }, [el('img', { src: it.asset, alt: '', loading: 'lazy' }), it.name])
                  : null))
              : null,
          ]),
          el('div', { class: 'ach-action' }, [
            prog.claimed
              ? el('span', { class: 'status-pill claimed' }, [icon('check', 'status-icon', ''), t('common.claimed')])
              : done
                ? el('button', {
                    class: 'btn btn-primary btn-claim', type: 'button',
                    onClick: () => {
                      const gained = player.claimAchievement(def.id);
                      if (gained > 0) {
                        app.sfx.play('coin');
                        toast(t('challenges.claimToast', { n: gained }), 'success');
                        this.render();
                      }
                    },
                  }, [el('span', { class: 'btn-label' }, `${t('common.claim')} +${def.reward}`)])
                : el('span', { class: 'status-pill pending' }, `${Math.round(ratio * 100)} %`),
          ]),
        ]),
      };
    });

    // Claimable first, then in-progress, then claimed.
    rows.sort((a, b) => {
      const score = (r: typeof a) => (r.done && !r.prog.claimed ? 0 : r.prog.claimed ? 2 : 1);
      return score(a) - score(b);
    });

    return el('section', { class: 'challenges-panel ach-panel' }, el('div', { class: 'ach-list' }, rows.map((r) => r.row)));
  }
}
