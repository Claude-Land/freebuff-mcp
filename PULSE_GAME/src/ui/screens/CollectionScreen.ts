import type { Screen, ScreenCtx } from '../App';
import type { CosmeticCategory, CosmeticItem } from '../../core/types';
import { formatInt } from '../../core/utils';
import { UI_IMAGES } from '../../core/Assets';
import { ACHIEVEMENT_MAP } from '../../progression/challenges';
import {
  BADGE_ACHIEVEMENT,
  CATEGORY_ORDER,
  RARITY_COLORS,
  cosmeticName,
  getItem,
  itemsByCategory,
} from '../../progression/cosmetics';
import { t, loc } from '../i18n';
import { el, clear, icon, toast } from '../dom';

export class CollectionScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private category: CosmeticCategory = 'skin';
  private selectedByCat: Partial<Record<CosmeticCategory, string>> = {};

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    const params = ctx.params as { category?: CosmeticCategory; item?: string };
    if (params.category && CATEGORY_ORDER.includes(params.category)) this.category = params.category;
    if (params.item) {
      const it = getItem(params.item);
      if (it) {
        this.category = it.category;
        this.selectedByCat[it.category] = it.id;
      }
    }
    this.render();
  }

  unmount(): void {
    /* no timers */
  }

  private categoryIcon(cat: CosmeticCategory): string {
    switch (cat) {
      case 'skin': return 'star';
      case 'trail': return 'bolt';
      case 'ring': return 'heart';
      case 'impact': return 'gift';
      case 'particle': return 'music';
      case 'theme': return 'crown';
      case 'background': return 'home';
      case 'badge': return 'trophy';
    }
  }

  private ownedInCategory(cat: CosmeticCategory): number {
    const items = itemsByCategory(cat);
    return items.filter((i) => this.app.player.owns(i.id)).length;
  }

  private selectedItem(): CosmeticItem | 'auto' {
    const items = itemsByCategory(this.category);
    const id = this.selectedByCat[this.category];
    const found = id ? items.find((i) => i.id === id) : undefined;
    if (this.category === 'background') {
      if (id === 'auto') return 'auto';
      if (found) return found;
      return this.app.player.data.equipped.background === 'auto' ? 'auto' : items.find((i) => this.app.player.owns(i.id)) ?? items[0];
    }
    if (found) return found;
    const equipped = items.find((i) => this.app.player.isEquipped(i.id));
    return equipped ?? items[0];
  }

  private render(): void {
    const app = this.app;
    const root = this.root;
    const player = app.player;
    clear(root);
    root.style.backgroundImage = '';

    const bg = el('div', { class: 'screen-bg collection-bg' });
    bg.style.backgroundImage = 'linear-gradient(180deg, rgba(7,6,20,0.84), rgba(7,6,20,0.95)), var(--menu-bg)';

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
          el('h1', {}, t('collection.title')),
          el('p', {}, t('collection.subtitle')),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'coin-pill glass' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('span', {}, formatInt(player.data.coins))]),
      ]),
    ]);

    /* Tabs */
    const tabs = el('nav', { class: 'collection-tabs', role: 'tablist' }, CATEGORY_ORDER.map((cat) => {
      const active = cat === this.category;
      return el('button', {
        class: `collection-tab glass ${active ? 'active' : ''}`, type: 'button', role: 'tab', 'aria-selected': active ? 'true' : 'false',
        dataset: { cat },
        onClick: () => {
          app.sfx.play('ui');
          this.category = cat;
          this.render();
        },
      }, [
        icon(this.categoryIcon(cat), 'tab-icon', ''),
        el('span', { class: 'tab-label' }, t(`collection.cat.${cat}`)),
        el('span', { class: 'tab-count' }, `${this.ownedInCategory(cat)}/${itemsByCategory(cat).length}`),
      ]);
    }));

    /* Grid */
    const items = itemsByCategory(this.category);
    const selected = this.selectedItem();
    const grid = el('div', { class: 'collection-grid' });
    if (this.category === 'background') {
      grid.appendChild(this.autoCard(selected === 'auto'));
    }
    for (const item of items) {
      const owned = player.owns(item.id);
      const equipped = item.category !== 'badge' && player.isEquipped(item.id);
      const isSel = typeof selected !== 'string' && selected.id === item.id;
      grid.appendChild(
        el('button', {
          class: `collection-card glass rarity-${item.rarity} ${owned ? 'owned' : 'locked'} ${equipped ? 'equipped' : ''} ${isSel ? 'selected' : ''}`,
          type: 'button', dataset: { cat: item.category },
          onClick: () => {
            app.sfx.play('ui');
            this.selectedByCat[this.category] = item.id;
            this.render();
          },
        }, [
          el('span', { class: 'collection-thumb' }, [
            item.asset ? el('img', { src: item.asset, alt: '', loading: 'lazy', draggable: 'false' }) : null,
            item.category === 'theme' && item.colors ? el('span', { class: 'theme-swatches' }, item.colors.slice(0, 4).map((c) => el('i', { style: { background: c } }))) : null,
            !owned ? el('span', { class: 'card-lock' }, icon('lock', 'lock-icon', '')) : null,
            equipped ? el('span', { class: 'card-equipped' }, icon('check', 'check-icon', '')) : null,
          ]),
          el('span', { class: 'collection-card-name' }, cosmeticName(item)),
          el('span', { class: 'collection-card-foot' }, [
            el('span', { class: 'rarity-name', style: { color: RARITY_COLORS[item.rarity] } }, t(`collection.rarity.${item.rarity}`)),
            owned
              ? el('span', { class: 'card-state owned' }, equipped ? t('common.equipped') : t('common.owned'))
              : item.price
                ? el('span', { class: 'card-price' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), formatInt(item.price)])
                : el('span', { class: 'card-state locked' }, t('common.locked')),
          ]),
        ]),
      );
    }

    /* Detail panel */
    const detail = this.detailPanel(selected);

    const main = el('main', { class: 'collection-layout' }, [
      el('section', { class: 'collection-left' }, [grid]),
      detail,
    ]);

    root.append(bg, topbar, tabs, main);
  }

  private autoCard(selected: boolean): HTMLElement {
    const app = this.app;
    const theme = app.player.theme();
    const equipped = app.player.data.equipped.background === 'auto';
    return el('button', {
      class: `collection-card glass auto-card ${equipped ? 'equipped' : ''} ${selected ? 'selected' : ''}`,
      type: 'button',
      onClick: () => {
        app.sfx.play('ui');
        this.selectedByCat.background = 'auto';
        this.render();
      },
    }, [
      el('span', { class: 'collection-thumb auto-thumb' }, [
        el('img', { src: theme.bg, alt: '', loading: 'lazy' }),
        el('span', { class: 'auto-badge' }, icon('bolt', 'lock-icon', '')),
      ]),
      el('span', { class: 'collection-card-name' }, t('collection.auto')),
      el('span', { class: 'collection-card-foot' }, [
        el('span', { class: 'rarity-name', style: { color: '#22D3EE' } }, t('songs.env')),
        el('span', { class: 'card-state owned' }, equipped ? t('common.equipped') : t('collection.auto')),
      ]),
    ]);
  }

  private preview(item: CosmeticItem): HTMLElement {
    const rarity = RARITY_COLORS[item.rarity];
    const wrap = el('div', { class: `detail-preview preview-${item.category}` });
    wrap.style.setProperty('--rarity', rarity);
    if (item.category === 'theme' || item.category === 'background') {
      wrap.append(
        el('div', { class: 'preview-bg', style: { backgroundImage: `url("${item.asset}")` } }),
        el('div', { class: 'preview-bg-shade' }),
        el('img', { class: 'preview-orb-float', src: 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png', alt: '' }),
      );
    } else if (item.asset) {
      wrap.append(el('img', { class: 'preview-img', src: item.asset, alt: cosmeticName(item), draggable: 'false' }));
    }
    if (item.category === 'theme' && item.colors) {
      wrap.append(el('div', { class: 'preview-palette' }, item.colors.map((c) => el('span', { style: { background: c }, title: c }))));
    }
    if (item.category === 'skin' || item.category === 'trail' || item.category === 'ring' || item.category === 'impact' || item.category === 'particle') {
      wrap.append(el('div', { class: 'preview-glow' }));
    }
    return wrap;
  }

  private detailPanel(sel: CosmeticItem | 'auto'): HTMLElement {
    const app = this.app;
    const player = app.player;
    if (sel === 'auto') {
      const equipped = player.data.equipped.background === 'auto';
      return el('aside', { class: 'collection-detail glass' }, [
        el('div', { class: 'detail-preview preview-background' }, [
          el('div', { class: 'preview-bg', style: { backgroundImage: `url("${player.theme().bg}")` } }),
          el('div', { class: 'preview-bg-shade' }),
          el('img', { class: 'preview-orb-float', src: 'assets/pulse/Cosmetics/Skins/Balls/skin_01_holo_dream.png', alt: '' }),
        ]),
        el('div', { class: 'detail-head' }, [
          el('div', {}, [
            el('div', { class: 'eyebrow' }, t('collection.cat.background')),
            el('h2', {}, t('collection.auto')),
          ]),
          el('span', { class: 'rarity-chip', style: { color: '#22D3EE', borderColor: '#22D3EE' } }, t('collection.autoEquip')),
        ]),
        el('p', { class: 'detail-desc' }, t('collection.autoDesc')),
        el('div', { class: 'detail-spacer' }),
        el('button', {
          class: `btn ${equipped ? 'btn-secondary is-equipped' : 'btn-primary'}`, type: 'button', disabled: equipped,
          onClick: () => {
            if (equipped) {
              toast(t('collection.equippedAlready'));
              return;
            }
            player.setAutoBackground();
            app.applyTheme();
            app.sfx.play('confirm');
            toast(t('collection.autoDone'), 'success');
            this.render();
          },
        }, [icon(equipped ? 'check' : 'home', 'btn-icon', ''), el('span', { class: 'btn-label' }, equipped ? t('common.equipped') : t('collection.autoEquip'))]),
      ]);
    }

    const item = sel;
    const owned = player.owns(item.id);
    const isEquippable = item.category !== 'badge';
    const equipped = isEquippable && player.isEquipped(item.id);
    const rarity = RARITY_COLORS[item.rarity];

    let unlockInfo: HTMLElement | null = null;
    if (!owned) {
      if (item.unlock.type === 'coins' && item.price) {
        const missing = Math.max(0, item.price - player.data.coins);
        unlockInfo = el('div', { class: 'unlock-info' }, [
          el('div', { class: 'price-line' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('strong', {}, formatInt(item.price)), el('span', {}, t('common.coins'))]),
          missing > 0 ? el('div', { class: 'unlock-hint warn' }, t('collection.needMore', { n: formatInt(missing) })) : el('div', { class: 'unlock-hint ok' }, t('collection.buyTitle')),
        ]);
      } else if (item.category === 'badge') {
        const achId = BADGE_ACHIEVEMENT[item.id];
        const def = achId ? ACHIEVEMENT_MAP.get(achId) : undefined;
        const prog = achId ? player.data.achievements[achId] : undefined;
        unlockInfo = el('div', { class: 'unlock-info' }, [
          def ? el('div', { class: 'unlock-hint' }, t('collection.lockedBadge', { title: loc(def.title) })) : null,
          def
            ? el('div', { class: 'lock-progress' }, [
                el('div', { class: 'bar' }, el('div', { class: 'bar-fill', style: { width: `${Math.min(100, ((prog?.progress ?? 0) / def.target) * 100)}%` } })),
                el('span', {}, `${Math.min(prog?.progress ?? 0, def.target)} / ${def.target}`),
              ])
            : null,
        ]);
      } else if (item.unlock.type === 'achievement') {
        const def = ACHIEVEMENT_MAP.get(item.unlock.achievementId);
        const prog = player.data.achievements[item.unlock.achievementId];
        unlockInfo = el('div', { class: 'unlock-info' }, [
          def ? el('div', { class: 'unlock-hint' }, t('collection.lockedAchievement', { title: loc(def.title) })) : null,
          def
            ? el('div', { class: 'lock-progress' }, [
                el('div', { class: 'bar' }, el('div', { class: 'bar-fill', style: { width: `${Math.min(100, ((prog?.progress ?? 0) / def.target) * 100)}%` } })),
                el('span', {}, `${Math.min(prog?.progress ?? 0, def.target)} / ${def.target}`),
              ])
            : null,
        ]);
      }
    }

    const actions: HTMLElement[] = [];
    if (owned) {
      if (item.category === 'badge') {
        actions.push(el('div', { class: 'badge-owned-note' }, [icon('check', 'btn-icon', ''), t('collection.badgeTitle')]));
      } else {
        actions.push(
          el('button', {
            class: `btn ${equipped ? 'btn-secondary is-equipped' : 'btn-primary'}`, type: 'button', disabled: equipped,
            onClick: () => {
              if (equipped) {
                toast(t('collection.equippedAlready'));
                return;
              }
              const ok = player.equipItem(item.id);
              if (ok) {
                if (item.category === 'theme') app.applyTheme();
                app.sfx.play('confirm');
                toast(t('collection.equipSuccess', { name: cosmeticName(item) }), 'success');
                this.render();
              }
            },
          }, [icon(equipped ? 'check' : 'star', 'btn-icon', ''), el('span', { class: 'btn-label' }, equipped ? t('common.equipped') : t('common.equip'))]),
        );
      }
    } else if (item.unlock.type === 'coins' && item.price) {
      const canAfford = player.data.coins >= item.price;
      actions.push(
        el('button', {
          class: 'btn btn-primary', type: 'button', disabled: !canAfford,
          onClick: () => {
            const res = player.buyItem(item.id);
            if (res.ok) {
              app.sfx.play('coin');
              toast(t('collection.buySuccess', { name: cosmeticName(item) }), 'success');
              for (const id of res.newlyUnlocked ?? []) {
                const it = getItem(id);
                if (it) toast(t('toast.unlocked', { name: cosmeticName(it) }), 'success');
              }
              this.render();
            } else {
              app.sfx.play('back');
              toast(t('collection.notEnough'), 'error');
            }
          },
        }, [el('span', { class: 'btn-label' }, `${t('common.buy')} · ${formatInt(item.price)}`), el('img', { src: UI_IMAGES.coin, alt: '', class: 'btn-icon btn-icon-right' })]),
      );
    }

    return el('aside', { class: 'collection-detail glass' }, [
      this.preview(item),
      el('div', { class: 'detail-head' }, [
        el('div', {}, [
          el('div', { class: 'eyebrow' }, t(`collection.cat.${item.category}`)),
          el('h2', {}, cosmeticName(item)),
        ]),
        el('span', { class: 'rarity-chip', style: { color: rarity, borderColor: rarity } }, t(`collection.rarity.${item.rarity}`)),
      ]),
      el('p', { class: 'detail-desc' }, loc(item.desc)),
      unlockInfo,
      el('div', { class: 'detail-spacer' }),
      el('div', { class: 'detail-actions' }, actions),
    ]);
  }
}
