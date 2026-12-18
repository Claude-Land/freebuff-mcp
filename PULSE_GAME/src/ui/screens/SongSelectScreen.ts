import type { Screen, ScreenCtx } from '../App';
import type { SongDef, SongRecord } from '../../core/types';
import { formatInt, formatPercent, formatTime, localDateKey } from '../../core/utils';
import { UI_IMAGES } from '../../core/Assets';
import { t, loc } from '../i18n';
import { el, clear, icon } from '../dom';

type PlayDiff = 'easy' | 'normal' | 'hard' | 'expert';
const DIFFS: PlayDiff[] = ['easy', 'normal', 'hard', 'expert'];

export class SongSelectScreen implements Screen {
  private app!: ScreenCtx['app'];
  private root!: HTMLElement;
  private selectedId = '';
  private selectedDiff: PlayDiff = 'normal';
  private previewingId: string | null = null;
  private previewTimeout: number | null = null;

  mount(root: HTMLElement, ctx: ScreenCtx): void {
    this.root = root;
    this.app = ctx.app;
    const params = ctx.params as { select?: string; difficulty?: string };
    const songs = this.app.catalog.songs;
    this.selectedId = params.select && this.app.catalog.song(params.select) ? params.select : this.app.player.data.lastSongId ?? songs[0]?.id ?? '';
    const lastDiff = params.difficulty ?? this.app.player.data.lastDifficulty;
    this.selectedDiff = lastDiff && DIFFS.includes(lastDiff as PlayDiff) ? (lastDiff as PlayDiff) : 'normal';
    this.render();
  }

  unmount(): void {
    this.stopPreview();
  }

  private stopPreview(): void {
    if (this.previewTimeout !== null) {
      clearTimeout(this.previewTimeout);
      this.previewTimeout = null;
    }
    this.previewingId = null;
    this.app.audio.stopPreview();
  }

  private song(): SongDef {
    return this.app.catalog.song(this.selectedId) ?? this.app.catalog.songs[0];
  }

  private selectSong(id: string, autoplay = true): void {
    if (this.selectedId !== id) {
      this.selectedId = id;
      this.stopPreview();
    }
    this.render();
    if (autoplay) void this.togglePreview(true);
  }

  private async togglePreview(forcePlay = false): Promise<void> {
    const song = this.song();
    const url = `content/${song.music}`;
    if (!forcePlay && this.previewingId === song.id) {
      this.stopPreview();
      this.updatePreviewButton();
      return;
    }
    this.stopPreview();
    this.previewingId = song.id;
    this.updatePreviewButton();
    await this.app.audio.playPreview(url, song.previewStart, 12);
    if (this.previewingId !== song.id) return;
    // Reflect the real state (playback may have been blocked).
    if (this.app.audio.previewingUrl !== url) this.previewingId = null;
    this.updatePreviewButton();
    if (this.previewingId !== song.id) return;
    this.previewTimeout = window.setTimeout(() => {
      if (this.previewingId === song.id) {
        this.previewingId = null;
        this.updatePreviewButton();
      }
    }, 12100);
  }

  private updatePreviewButton(): void {
    const btn = this.root.querySelector<HTMLButtonElement>('.preview-btn');
    if (!btn) return;
    const on = this.previewingId === this.song().id;
    btn.classList.toggle('is-on', on);
    const label = btn.querySelector('.btn-label');
    if (label) label.textContent = on ? t('songs.stopPreview') : t('songs.preview');
    const img = btn.querySelector<HTMLImageElement>('.btn-icon');
    if (img) img.src = on ? 'assets/pulse/Icons/icon_pause.png' : 'assets/pulse/Icons/icon_music.png';
  }

  private render(): void {
    const app = this.app;
    const root = this.root;
    const song = this.song();
    if (!song) return;
    clear(root);
    app.applyLocalAccent(root, song.accent, song.accent2);
    const player = app.player;
    const rec = player.getRecord(song.id, this.selectedDiff);
    const chartRef = song.charts[this.selectedDiff];

    const bg = el('div', { class: 'screen-bg songs-bg' });
    bg.style.backgroundImage = `linear-gradient(180deg, rgba(7,6,20,0.82), rgba(7,6,20,0.93)), url("${song.background}")`;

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
          el('h1', {}, t('songs.title')),
          el('p', {}, t('songs.subtitle')),
        ]),
      ]),
      el('div', { class: 'topbar-right' }, [
        el('div', { class: 'coin-pill glass' }, [el('img', { src: UI_IMAGES.coin, alt: '' }), el('span', {}, formatInt(player.data.coins))]),
        el('div', { class: 'level-chip glass' }, [
          el('img', { src: 'assets/pulse/Icons/icon_star.png', alt: '' }),
          el('span', {}, t('common.level', { level: player.level.level })),
        ]),
      ]),
    ]);

    /* Song list: today's challenge first, then the songs. */
    const list = el('aside', { class: 'song-list', role: 'listbox', 'aria-label': t('nav.songs') });
    const daily = player.getDailyChallenge();
    const dailySong = app.catalog.song(daily.songId);
    if (dailySong) {
      const outcome = player.dailyChallengeResult(daily.date);
      const state = outcome ? (outcome.success ? 'success' : 'fail') : 'none';
      const stateIcon = state === 'success' ? 'check' : state === 'fail' ? 'close' : 'play';
      const goalLabel = t(`challenge.goal.${daily.goal}`);
      const now = player.now();
      const historyDots: HTMLElement[] = [];
      for (let offset = 6; offset >= 0; offset--) {
        const key = localDateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset));
        const entry = player.data.dailyChallengeHistory.find((h) => h.date === key);
        const dayState = entry ? (entry.success ? 'success' : 'fail') : 'empty';
        historyDots.push(el('span', {
          class: `dc-dot ${dayState} ${offset === 0 ? 'today' : ''}`,
          title: key,
        }));
      }
      list.appendChild(
        el('button', {
          class: `daily-challenge-card glass state-${state}`,
          type: 'button',
          dataset: { dailyChallenge: daily.date, goal: daily.goal, state },
          'aria-label': t('challenge.playLabel', { goal: goalLabel, song: dailySong.title, diff: t(`diff.${daily.difficulty}`) }),
          onClick: async () => {
            this.stopPreview();
            app.sfx.play('confirm');
            try {
              await app.audio.ensureContext();
            } catch {
              /* gameplay screen will show the tap-to-start fallback */
            }
            void app.navigate('game', { songId: daily.songId, difficulty: daily.difficulty });
          },
        }, [
          el('span', { class: 'dc-head' }, [
            el('span', { class: 'dc-kicker' }, [icon('bolt', 'dc-kicker-icon', ''), t('challenge.kicker')]),
            el('span', { class: `dc-state ${state}` }, [icon(stateIcon, 'dc-state-icon', ''), t(`challenge.state.${state}`)]),
          ]),
          el('span', { class: 'dc-goal' }, goalLabel),
          el('span', { class: 'dc-song' }, `${dailySong.title} · ${t(`diff.${daily.difficulty}`)}`),
          el('span', { class: 'dc-history', 'aria-label': t('challenge.historyLabel') }, historyDots),
        ]),
      );
    }
    for (const s of app.catalog.songs) {
      const best = this.bestAcross(s);
      const active = s.id === song.id;
      list.appendChild(
        el(
          'button',
          {
            class: `song-card glass ${active ? 'selected' : ''}`,
            type: 'button', role: 'option', 'aria-selected': active ? 'true' : 'false',
            dataset: { song: s.id },
            onClick: () => {
              app.sfx.play('ui');
              this.selectSong(s.id, true);
            },
          },
          [
            el('span', { class: 'song-card-cover', style: { backgroundImage: `url("${s.background}")` } }),
            el('span', { class: 'song-card-text' }, [
              el('span', { class: 'song-card-title' }, s.title),
              el('span', { class: 'song-card-sub' }, `${s.environmentName} · ${s.bpm} BPM`),
            ]),
            el('span', { class: 'song-card-side' }, [
              best ? el('span', { class: `rank-chip rank-${best.bestRank}` }, best.bestRank) : el('span', { class: 'new-dot' }, t('common.new')),
              el('span', { class: 'song-card-len' }, formatTime(s.duration)),
            ]),
          ],
        ),
      );
    }

    /* Detail left */
    const metaChip = (label: string, value: string) =>
      el('div', { class: 'meta-chip glass' }, [el('span', { class: 'meta-label' }, label), el('span', { class: 'meta-value' }, value)]);

    const info = el('div', { class: 'song-info glass' }, [
      el('div', { class: 'song-hero', style: { backgroundImage: `url("${song.background}")` } }, [
        el('div', { class: 'song-hero-shade' }),
        el('div', { class: 'song-hero-content' }, [
          el('span', { class: 'env-tag' }, [icon('star', 'env-tag-icon', ''), song.environmentName]),
          el('h2', { class: 'song-title' }, song.title),
          el('div', { class: 'song-artist' }, `${song.artist} · ${t('songs.chartBy')}`),
        ]),
      ]),
      el('div', { class: 'song-body' }, [
        el('p', { class: 'song-tagline' }, loc(song.tagline)),
        el('p', { class: 'song-desc' }, loc(song.description)),
        el('div', { class: 'song-meta' }, [
          metaChip(t('songs.bpm'), String(song.bpm)),
          metaChip(t('songs.key'), song.key),
          metaChip(t('songs.duration'), formatTime(song.duration)),
          metaChip(t('songs.env'), song.environmentName),
        ]),
      ]),
    ]);

    /* Detail right: difficulties, record, play */
    const diffBtns = DIFFS.map((d) => {
      const ref = song.charts[d];
      const r = player.getRecord(song.id, d);
      return el(
        'button',
        {
          class: `diff-btn glass ${d === this.selectedDiff ? 'selected' : ''} diff-${d}`,
          type: 'button', dataset: { diff: d },
          onClick: () => {
            app.sfx.play('ui');
            this.selectedDiff = d;
            this.render();
          },
        },
        [
          el('img', { class: 'diff-img', src: UI_IMAGES.difficulty[d], alt: t(`diff.${d}`) }),
          el('span', { class: 'diff-meta' }, [
            el('span', { class: 'diff-level' }, t('songs.level', { level: ref.level })),
            el('span', { class: 'diff-notes' }, t('songs.notes', { n: ref.noteCount })),
          ]),
          r ? el('span', { class: `diff-rank rank-${r.bestRank}` }, r.bestRank) : null,
        ],
      );
    });

    const recordBox = el('div', { class: 'record-box' }, [
      el('div', { class: 'record-head' }, [
        el('span', { class: 'record-label' }, t('songs.best')),
        rec
          ? el('span', { class: `record-rank rank-${rec.bestRank}` }, rec.bestRank)
          : el('span', { class: 'record-none' }, t('songs.notPlayed')),
      ]),
      rec
        ? el('div', { class: 'record-grid' }, [
            el('div', { class: 'record-cell' }, [el('span', { class: 'record-cell-label' }, t('common.score')), el('strong', {}, formatInt(rec.bestScore))]),
            el('div', { class: 'record-cell' }, [el('span', { class: 'record-cell-label' }, t('songs.accuracy')), el('strong', {}, formatPercent(rec.bestAccuracy, 2))]),
            el('div', { class: 'record-cell' }, [el('span', { class: 'record-cell-label' }, t('songs.combo')), el('strong', {}, formatInt(rec.bestCombo))]),
            el('div', { class: 'record-cell' }, [el('span', { class: 'record-cell-label' }, t('songs.clears')), el('strong', {}, String(rec.clears))]),
            rec.fullCombo ? el('span', { class: 'tag tag-fc' }, t('result.fullComboTag')) : null,
            rec.allPerfect ? el('span', { class: 'tag tag-ap' }, t('result.allPerfectTag')) : null,
          ])
        : el('div', { class: 'record-empty' }, t('songs.noRecord')),
    ]);

    const playBtn = el(
      'button',
      {
        class: 'btn btn-primary play-btn', type: 'button',
        onClick: async () => {
          this.stopPreview();
          app.sfx.play('confirm');
          try {
            await app.audio.ensureContext();
          } catch {
            /* gameplay screen will show the tap-to-start fallback */
          }
          void app.navigate('game', { songId: song.id, difficulty: this.selectedDiff });
        },
      },
      [
        icon('play', 'btn-icon', ''),
        el('span', { class: 'btn-label' }, t('songs.play')),
        el('span', { class: 'play-diff-tag' }, [el('img', { src: UI_IMAGES.difficulty[this.selectedDiff], alt: '' }), t('common.level', { level: chartRef.level })]),
      ],
    );

    const previewBtn = el(
      'button',
      {
        class: 'btn btn-secondary preview-btn', type: 'button',
        onClick: () => void this.togglePreview(false),
      },
      [icon('music', 'btn-icon', ''), el('span', { class: 'btn-label' }, t('songs.preview'))],
    );

    const legend = el('div', { class: 'play-legend' }, [
      el('div', { class: 'legend-title' }, t('songs.legendTitle')),
      el('div', { class: 'legend-row' }, [icon('star', 'legend-icon', ''), el('span', {}, t('songs.legend1'))]),
      el('div', { class: 'legend-row' }, [icon('bolt', 'legend-icon', ''), el('span', {}, t('songs.legend2'))]),
      el('div', { class: 'legend-row' }, [icon('heart', 'legend-icon', ''), el('span', {}, t('songs.legend3'))]),
    ]);

    const playPanel = el('div', { class: 'song-play glass' }, [
      el('div', { class: 'play-panel-head' }, [
        el('div', { class: 'section-title' }, t('songs.difficulty')),
        el('div', { class: 'section-sub' }, t('songs.level', { level: chartRef.level })),
      ]),
      el('div', { class: 'diff-grid' }, diffBtns),
      recordBox,
      legend,
      el('div', { class: 'play-actions' }, [playBtn, previewBtn]),
    ]);

    const main = el('main', { class: 'songs-layout' }, [list, info, playPanel]);
    root.append(bg, topbar, main);
    this.updatePreviewButton();
  }

  private bestAcross(song: SongDef): SongRecord | undefined {
    let best: SongRecord | undefined;
    for (const d of DIFFS) {
      const r = this.app.player.getRecord(song.id, d);
      if (r && (!best || r.bestScore > best.bestScore)) best = r;
    }
    return best;
  }
}
