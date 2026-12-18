import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { PlayResult, SongCatalogFile } from '../src/core/types';
import { JsonStore, type StorageLike } from '../src/core/Storage';
import { recordDeltaDisplay } from '../src/core/utils';
import {
  PlayerState,
  SAVE_KEY,
  levelInfo,
  xpForLevel,
} from '../src/progression/PlayerState';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_MAP,
  DAILY_CHALLENGE_SONGS,
  DAILY_POOL,
  dailyChallengeForDate,
  dailyChallengeSuccess,
  dailyDef,
  dailyDefsForDate,
  freshDaily,
} from '../src/progression/challenges';
import {
  BADGE_ACHIEVEMENT,
  COSMETICS,
  CATEGORY_ORDER,
  cosmeticName,
  defaultEquipped,
  defaultOwnedIds,
  getItem,
  itemsByCategory,
  themeDef,
  unlockedCount,
} from '../src/progression/cosmetics';
import { settingsStore } from '../src/settings/Settings';

class MemStorage implements StorageLike {
  map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, value);
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
}

const catalog = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'public/content/songs.json'), 'utf8')) as SongCatalogFile;
const SONG = catalog.songs[0];

function freshPlayer(): { player: PlayerState; mem: MemStorage } {
  const mem = new MemStorage();
  return { player: new PlayerState(new JsonStore(mem)), mem };
}

function makeResult(over: Partial<PlayResult> = {}): PlayResult {
  return {
    songId: SONG.id,
    difficulty: 'easy',
    level: 2,
    score: 100000,
    maxScore: 123456,
    accuracy: 100,
    maxCombo: 100,
    counts: { perfect: 100, great: 0, good: 0, miss: 0 },
    totalNotes: 100,
    rank: 'SSS',
    fullCombo: true,
    allPerfect: true,
    specialHits: 2,
    isTutorial: false,
    finished: true,
    ...over,
  };
}

describe('PlayerState — fresh save', () => {
  it('starts with clean statistics, default cosmetics and 3 daily objectives', () => {
    const { player } = freshPlayer();
    const d = player.data;
    expect(d.version).toBe(1);
    expect(d.coins).toBe(0);
    expect(d.xp).toBe(0);
    expect(d.tutorialDone).toBe(false);
    expect(d.totalPlays).toBe(0);
    expect(d.records).toEqual({});
    expect(d.owned.sort()).toEqual(defaultOwnedIds().sort());
    expect(d.equipped).toEqual(defaultEquipped());
    expect(d.daily.items).toHaveLength(3);
    expect(d.dailyChallengeHistory).toEqual([]);
    expect(player.level.level).toBe(1);
    expect(player.data.achievements.tutorial_done.progress).toBe(0);
  });
});

describe('Level curve', () => {
  it('computes levels and progress deterministically', () => {
    expect(xpForLevel(1)).toBe(400);
    expect(xpForLevel(2)).toBe(540);
    expect(levelInfo(0)).toMatchObject({ level: 1, currentXp: 0, needed: 400, progress: 0 });
    expect(levelInfo(399).level).toBe(1);
    expect(levelInfo(400)).toMatchObject({ level: 2, currentXp: 0, needed: 540, progress: 0 });
    expect(levelInfo(738).level).toBe(2);
    expect(levelInfo(738).progress).toBeCloseTo(338 / 540, 6);
    expect(levelInfo(400 + 540).level).toBe(3);
    expect(levelInfo(999999).level).toBeLessThanOrEqual(99);
  });
});

describe('Tutorial completion', () => {
  it('rewards once, completes the first achievement and can be claimed', () => {
    const { player } = freshPlayer();
    const first = player.completeTutorial();
    expect(first.firstTime).toBe(true);
    expect(first.coins).toBe(150);
    expect(first.xp).toBe(80);
    expect(first.newlyCompleted).toContain('tutorial_done');
    expect(player.data.tutorialDone).toBe(true);
    expect(player.data.coins).toBe(150);
    expect(player.data.xp).toBe(80);

    const again = player.completeTutorial();
    expect(again).toMatchObject({ coins: 0, xp: 0, firstTime: false });
    expect(player.data.coins).toBe(150);

    expect(player.claimAchievement('tutorial_done')).toBe(150);
    expect(player.data.coins).toBe(300);
    expect(player.claimAchievement('tutorial_done')).toBe(0);
    expect(player.claimAchievement('unknown')).toBe(0);
  });
});

describe('recordPlay — records, rewards and achievements', () => {
  it('grants deterministic rewards for a first All Perfect clear', () => {
    const { player } = freshPlayer();
    const res = makeResult();
    const reward = player.recordPlay(res, SONG, 98.5);
    const base = Math.round(100000 / 4000 + 100 * 1.5 + 2 * 4);
    expect(reward.baseCoins).toBe(base);
    expect(reward.firstClearBonus).toBe(120);
    expect(reward.fullComboBonus).toBe(80);
    expect(reward.allPerfectBonus).toBe(120);
    expect(reward.recordBonus).toBe(50);
    expect(reward.newRecord).toBe(true);
    expect(reward.firstClear).toBe(true);
    expect(reward.totalCoins).toBe(base + 120 + 80 + 120 + 50);
    expect(reward.xpGained).toBe(Math.round(100000 / 2500 + 100 * 3 + 2 * 8 + 60 + 100 + 40));
    expect(reward.levelBefore).toBe(1);
    expect(reward.levelAfter).toBe(2);
    expect(reward.completedAchievements).toEqual(expect.arrayContaining(['first_clear', 'combo_100', 'perfect_100', 'fc', 'rank_s', 'sss']));
    expect(reward.unlocked).toEqual(expect.arrayContaining(['badge_01_rookie', 'badge_02_rising', 'badge_03_pro', 'badge_06_legend', 'theme_02_neon_galaxy', 'theme_03_crystal_frost']));

    expect(player.data.coins).toBe(reward.totalCoins);
    expect(player.data.coinsEarned).toBe(reward.totalCoins);
    expect(player.data.xp).toBe(reward.xpGained);
    expect(player.level.level).toBe(2);
    expect(player.owns('theme_02_neon_galaxy')).toBe(true);
    expect(player.owns('theme_03_crystal_frost')).toBe(true);
    expect(player.owns('badge_01_rookie')).toBe(true);
    expect(player.badgeEarned('badge_01_rookie')).toBe(true);
    expect(player.badgeEarned('badge_05_master')).toBe(false);

    const rec = player.getRecord(SONG.id, 'easy');
    expect(rec).toMatchObject({
      songId: SONG.id,
      difficulty: 'easy',
      bestScore: 100000,
      bestAccuracy: 100,
      bestCombo: 100,
      bestRank: 'SSS',
      clears: 1,
      fullCombo: true,
      allPerfect: true,
    });
    expect(player.data.totalPlays).toBe(1);
    expect(player.data.totalTimeSec).toBe(98.5);
    expect(player.data.totalScore).toBe(100000);
    expect(player.data.totalNotes).toBe(100);
    expect(player.data.totalPerfect).toBe(100);
    expect(player.data.bestCombo).toBe(100);
    expect(player.data.environmentsPlayed).toEqual([SONG.environment]);
    expect(player.data.lastSongId).toBe(SONG.id);
    expect(player.data.lastDifficulty).toBe('easy');

    // Daily objectives registered the play.
    const playsDaily = player.data.daily.items.find((i) => dailyDef(i.defId)?.metric === 'plays');
    if (playsDaily) expect(playsDaily.progress).toBeGreaterThanOrEqual(1);
  });

  it('keeps best records and removes bonuses on a weaker replay', () => {
    const { player } = freshPlayer();
    const first = player.recordPlay(makeResult(), SONG, 98.5);
    const coinsAfterFirst = player.data.coins;
    const xpAfterFirst = player.data.xp;
    const weak = makeResult({
      score: 40000,
      accuracy: 60,
      maxCombo: 10,
      counts: { perfect: 10, great: 20, good: 20, miss: 50 },
      totalNotes: 100,
      rank: 'C',
      fullCombo: false,
      allPerfect: false,
    });
    const second = player.recordPlay(weak, SONG, 98.5);
    expect(second.firstClear).toBe(false);
    expect(second.newRecord).toBe(false);
    expect(second.firstClearBonus).toBe(0);
    expect(second.fullComboBonus).toBe(0);
    expect(second.allPerfectBonus).toBe(0);
    expect(second.recordBonus).toBe(0);
    expect(second.totalCoins).toBeGreaterThan(0);
    expect(second.totalCoins).toBeLessThan(first.totalCoins);
    expect(player.data.coins).toBe(coinsAfterFirst + second.totalCoins);
    expect(player.data.xp).toBe(xpAfterFirst + second.xpGained);

    const rec = player.getRecord(SONG.id, 'easy')!;
    expect(rec.bestScore).toBe(100000);
    expect(rec.bestRank).toBe('SSS');
    expect(rec.bestCombo).toBe(100);
    expect(rec.clears).toBe(2);
    expect(rec.allPerfect).toBe(true);

    // A better score on a different difficulty creates a separate record.
    const hard = player.recordPlay(makeResult({ difficulty: 'hard', score: 120000 }), SONG, 98.5);
    expect(hard.firstClear).toBe(true);
    expect(player.getRecord(SONG.id, 'hard')?.bestScore).toBe(120000);
    expect(player.getRecord(SONG.id, 'easy')?.bestScore).toBe(100000);
  });

  it('ignores unfinished or tutorial results', () => {
    const { player } = freshPlayer();
    const before = JSON.stringify(player.data);
    const r1 = player.recordPlay(makeResult({ finished: false }), SONG, 10);
    const r2 = player.recordPlay(makeResult({ isTutorial: true }), SONG, 10);
    expect(r1.totalCoins).toBe(0);
    expect(r2.xpGained).toBe(0);
    expect(JSON.stringify(player.data)).toBe(before);
  });

  it('tracks Hard and Expert clears for dedicated achievements', () => {
    const { player } = freshPlayer();
    // The achievement counts distinct charts cleared on Hard (3 different songs).
    for (const song of catalog.songs.slice(0, 3)) {
      player.recordPlay(makeResult({ songId: song.id, difficulty: 'hard', score: 50000, accuracy: 70, maxCombo: 20, counts: { perfect: 20, great: 0, good: 0, miss: 80 }, rank: 'C', fullCombo: false, allPerfect: false }), song, 60);
    }
    expect(player.data.achievements.hard_clear_3.progress).toBe(3);
    expect(player.owns('badge_04_elite')).toBe(true);
    player.recordPlay(makeResult({ difficulty: 'expert', score: 50000, accuracy: 70, maxCombo: 10, counts: { perfect: 10, great: 0, good: 0, miss: 90 }, rank: 'C', fullCombo: false, allPerfect: false }), SONG, 60);
    expect(player.owns('badge_05_master')).toBe(true);
    expect(player.owns('theme_04_cyber_pulse')).toBe(true);
  });
});

describe('Shop, inventory and equipment', () => {
  it('validates purchases, enforces coin balance and equips owned cosmetics', () => {
    const { player } = freshPlayer();
    const item = getItem('skin_02_liquid_mercury')!;
    expect(item.unlock).toEqual({ type: 'coins', price: 280 });

    expect(player.buyItem('does_not_exist')).toEqual({ ok: false, reason: 'unknown' });
    expect(player.buyItem('skin_02_liquid_mercury')).toEqual({ ok: false, reason: 'coins' });
    expect(player.buyItem('skin_01_holo_dream')).toEqual({ ok: false, reason: 'owned' });

    player.data.coins = 1000;
    const bought = player.buyItem('skin_02_liquid_mercury');
    expect(bought.ok).toBe(true);
    expect(player.data.coins).toBe(720);
    expect(player.owns('skin_02_liquid_mercury')).toBe(true);
    expect(player.buyItem('skin_02_liquid_mercury')).toEqual({ ok: false, reason: 'owned' });

    expect(player.buyItem('theme_02_neon_galaxy')).toEqual({ ok: false, reason: 'not_buyable' });
    expect(player.buyItem('badge_01_rookie')).toEqual({ ok: false, reason: 'not_buyable' });

    expect(player.equipItem('skin_02_liquid_mercury')).toBe(true);
    expect(player.isEquipped('skin_02_liquid_mercury')).toBe(true);
    expect(player.data.equipped.skin).toBe('skin_02_liquid_mercury');
    expect(player.equipItem('skin_03_holo_sunset')).toBe(false);
    expect(player.equipItem('badge_06_legend')).toBe(false);
    expect(player.data.equipped.skin).toBe('skin_02_liquid_mercury');
  });

  it('unlocks cosmetics through achievements and lets the player equip them', () => {
    const { player } = freshPlayer();
    player.recordPlay(makeResult(), SONG, 90);
    expect(player.equipItem('theme_02_neon_galaxy')).toBe(true);
    expect(player.theme().id).toBe('theme_02_neon_galaxy');
    expect(player.theme().accent).toBe('#FF4FA8');
    expect(player.theme().bg).toContain('bg_02_neon_galaxy');
    expect(player.equipItem('theme_03_crystal_frost')).toBe(true);
    expect(player.theme().id).toBe('theme_03_crystal_frost');
    // Badges are earned (shown on the profile) and cannot be bought or equipped.
    expect(player.owns('badge_06_legend')).toBe(true);
    expect(player.badgeEarned('badge_06_legend')).toBe(true);
    expect(player.equipItem('badge_06_legend')).toBe(false);
    expect(player.isEquipped('badge_06_legend')).toBe(false);
  });

  it('uses the song environment background unless a background cosmetic is equipped', () => {
    const { player } = freshPlayer();
    const songBg = 'assets/pulse/Backgrounds/bg_03_crystal_world.webp';
    expect(player.data.equipped.background).toBe('auto');
    expect(player.backgroundForSong(songBg)).toBe(songBg);

    player.data.coins = 600;
    expect(player.buyItem('bg_02_neon_galaxy').ok).toBe(true);
    expect(player.equipItem('bg_02_neon_galaxy')).toBe(true);
    expect(player.backgroundForSong(songBg)).toBe('assets/pulse/Backgrounds/bg_02_neon_galaxy.webp');
    player.setAutoBackground();
    expect(player.backgroundForSong(songBg)).toBe(songBg);
  });

  it('renames the player with trimming and a 16-character limit', () => {
    const { player } = freshPlayer();
    player.setName('  Nova  ');
    expect(player.data.name).toBe('Nova');
    player.setName('   ');
    expect(player.data.name).toBe('Nova');
    player.setName('ABCDEFGHIJKLMNOPQRSTUV');
    expect(player.data.name).toBe('ABCDEFGHIJKLMNOP');
  });
});

describe('Daily objectives', () => {
  it('picks 3 deterministic objectives per date, one per group', () => {
    const a = dailyDefsForDate('2026-12-17').map((d) => d.id);
    const b = dailyDefsForDate('2026-12-17').map((d) => d.id);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
    expect(new Set(a).size).toBe(3);
    const fresh = freshDaily('2026-12-17');
    expect(fresh).toEqual({ date: '2026-12-17', items: a.map((id) => ({ defId: id, progress: 0, claimed: false })) });
    expect(DAILY_POOL.length).toBeGreaterThanOrEqual(12);
  });

  it('persists refreshed daily objectives through ensureDaily()', () => {
    const mem = new MemStorage();
    const player = new PlayerState(new JsonStore(mem));
    player.now = () => new Date(2001, 1, 3, 9, 0, 0);
    expect(player.ensureDaily()).toBe(true);
    expect(player.data.daily.date).toBe('2001-02-03');
    const raw = JSON.parse(mem.getItem(SAVE_KEY) ?? '{}');
    expect(raw.daily.date).toBe('2001-02-03');
    expect(raw.daily.items).toHaveLength(3);
    expect(player.ensureDaily()).toBe(false);
  });

  it('tracks progress, pays rewards once and refreshes on a new day', () => {
    const { player } = freshPlayer();
    let current = new Date(2026, 0, 15, 12, 0, 0);
    player.now = () => current;
    expect(player.refreshDaily()).toBe(true);
    expect(player.data.daily.date).toBe('2026-01-15');
    expect(player.refreshDaily()).toBe(false);

    const [first, second] = player.data.daily.items;
    const def = dailyDef(first.defId)!;
    first.progress = def.target;
    const coinsBefore = player.data.coins;
    expect(player.claimDaily(first.defId)).toBe(def.reward);
    expect(player.data.coins).toBe(coinsBefore + def.reward);
    expect(player.claimDaily(first.defId)).toBe(0);
    expect(player.claimDaily(second.defId)).toBe(0);
    expect(player.claimDaily('nope')).toBe(0);

    current = new Date(2026, 0, 16, 9, 0, 0);
    player.recordPlay(makeResult({ difficulty: 'easy' }), SONG, 60);
    expect(player.data.daily.date).toBe('2026-01-16');
    expect(player.data.daily.items.every((i) => !i.claimed)).toBe(true);
  });
});

describe('Daily challenge', () => {
  it('picks one deterministic chart and goal per local date, same for everyone', () => {
    const a = dailyChallengeForDate('2026-12-18');
    const b = dailyChallengeForDate('2026-12-18');
    expect(a).toEqual(b);
    expect(a.date).toBe('2026-12-18');
    expect(DAILY_CHALLENGE_SONGS).toEqual(catalog.songs.map((s) => s.id));
    const songs = new Set<string>();
    const goals = new Set<string>();
    for (let day = 1; day <= 30; day++) {
      const date = `2026-12-${String(day).padStart(2, '0')}`;
      const def = dailyChallengeForDate(date);
      expect(def.date).toBe(date);
      expect(DAILY_CHALLENGE_SONGS).toContain(def.songId);
      expect(['easy', 'normal', 'hard']).toContain(def.difficulty);
      expect(['noMiss', 'accuracy', 'rank', 'score']).toContain(def.goal);
      const song = catalog.songs.find((s) => s.id === def.songId)!;
      expect(song.charts[def.difficulty], `${date} ${def.songId}/${def.difficulty}`).toBeTruthy();
      expect(dailyChallengeForDate(date)).toEqual(def);
      songs.add(def.songId);
      goals.add(def.goal);
    }
    // The deterministic rotation really varies across days.
    expect(songs.size).toBeGreaterThan(1);
    expect(goals.size).toBeGreaterThan(1);
  });

  it('marks success only on the exact chart when the goal is met', () => {
    const def = (goal: 'noMiss' | 'accuracy' | 'rank' | 'score') =>
      ({ date: '2026-12-18', songId: SONG.id, difficulty: 'easy' as const, goal });
    const onChart = (goal: 'noMiss' | 'accuracy' | 'rank' | 'score', over: Partial<PlayResult> = {}) =>
      dailyChallengeSuccess(def(goal), makeResult({ songId: SONG.id, difficulty: 'easy', ...over }));
    expect(onChart('noMiss', { counts: { perfect: 90, great: 10, good: 0, miss: 0 } })).toBe(true);
    expect(onChart('noMiss', { counts: { perfect: 90, great: 9, good: 0, miss: 1 } })).toBe(false);
    expect(onChart('accuracy', { accuracy: 90 })).toBe(true);
    expect(onChart('accuracy', { accuracy: 89.99 })).toBe(false);
    expect(onChart('rank', { rank: 'A' })).toBe(true);
    expect(onChart('rank', { rank: 'B' })).toBe(false);
    expect(onChart('score', { score: 80000, maxScore: 100000 })).toBe(true);
    expect(onChart('score', { score: 79999, maxScore: 100000 })).toBe(false);
    expect(dailyChallengeSuccess(def('noMiss'), makeResult({ songId: 'other_song', difficulty: 'easy' }))).toBe(false);
    expect(dailyChallengeSuccess(def('noMiss'), makeResult({ songId: SONG.id, difficulty: 'hard' }))).toBe(false);
    expect(dailyChallengeSuccess(def('noMiss'), makeResult({ songId: SONG.id, difficulty: 'easy', isTutorial: true }))).toBe(false);
    expect(dailyChallengeSuccess(def('noMiss'), makeResult({ songId: SONG.id, difficulty: 'easy', finished: false }))).toBe(false);
  });

  it('records success or fail once per day, keeps success and keeps a 7-day history', () => {
    const { player } = freshPlayer();
    player.now = () => new Date(2026, 11, 18, 12, 0, 0);
    const def = player.getDailyChallenge();
    expect(def).toEqual(dailyChallengeForDate('2026-12-18'));
    const song = catalog.songs.find((s) => s.id === def.songId)!;
    const otherSong = catalog.songs.find((s) => s.id !== def.songId)!;

    // Another chart does not count.
    player.recordPlay(makeResult({ songId: otherSong.id, difficulty: def.difficulty }), otherSong, 60);
    expect(player.data.dailyChallengeHistory).toEqual([]);

    const fail = () => makeResult({
      songId: def.songId, difficulty: def.difficulty, score: 0, accuracy: 0, maxCombo: 0,
      counts: { perfect: 0, great: 0, good: 0, miss: 10 }, totalNotes: 10, rank: 'C',
      fullCombo: false, allPerfect: false, specialHits: 0,
    });
    const win = () => makeResult({
      songId: def.songId, difficulty: def.difficulty, score: 100000, maxScore: 123456, accuracy: 100,
      maxCombo: 100, counts: { perfect: 100, great: 0, good: 0, miss: 0 }, totalNotes: 100,
      rank: 'SSS', fullCombo: true, allPerfect: true, specialHits: 2,
    });

    player.recordPlay(fail(), song, 60);
    expect(player.dailyChallengeResult('2026-12-18')).toEqual({ date: '2026-12-18', success: false });
    player.recordPlay(win(), song, 60);
    expect(player.dailyChallengeResult('2026-12-18')).toEqual({ date: '2026-12-18', success: true });
    player.recordPlay(fail(), song, 60);
    expect(player.dailyChallengeResult('2026-12-18')?.success).toBe(true);
    expect(player.data.dailyChallengeHistory).toHaveLength(1);

    // A new local day creates a new entry; only the last 7 days are kept.
    for (let day = 10; day <= 17; day++) {
      player.now = () => new Date(2026, 11, day, 12, 0, 0);
      const d = player.getDailyChallenge();
      const s = catalog.songs.find((x) => x.id === d.songId)!;
      player.recordPlay(makeResult({ songId: d.songId, difficulty: d.difficulty }), s, 60);
    }
    expect(player.data.dailyChallengeHistory).toHaveLength(7);
    expect(player.data.dailyChallengeHistory.map((e) => e.date)).toEqual([
      '2026-12-12', '2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18',
    ]);
    expect(player.data.dailyChallengeHistory.at(-1)).toEqual({ date: '2026-12-18', success: true });
  });

  it('sanitizes the daily challenge history on load and clears it on reset', () => {
    const mem = new MemStorage();
    const first = new PlayerState(new JsonStore(mem));
    const raw = first.data as unknown as Record<string, unknown>;
    raw.dailyChallengeHistory = [
      { date: '2026-12-16', success: false },
      { date: '2026-12-16', success: true },
      { date: 'bad-date', success: true },
      { date: '2026-12-15', success: 'yes' },
      null,
      ...Array.from({ length: 8 }, (_, i) => ({ date: `2026-12-0${i + 1}`, success: i % 2 === 0 })),
    ];
    mem.setItem(SAVE_KEY, JSON.stringify(raw));
    const player = new PlayerState(new JsonStore(mem));
    const history = player.data.dailyChallengeHistory;
    expect(history).toHaveLength(7);
    expect(history.every((e) => /^\d{4}-\d{2}-\d{2}$/.test(e.date) && typeof e.success === 'boolean')).toBe(true);
    expect(history.map((e) => e.date)).toEqual([...history.map((e) => e.date)].sort());
    expect(history.at(-1)!.date).toBe('2026-12-16');
    expect(history.find((e) => e.date === '2026-12-16')?.success).toBe(true);

    player.resetProgress();
    expect(player.data.dailyChallengeHistory).toEqual([]);
  });
});

describe('Persistence and robustness', () => {
  it('round-trips the full save through storage', () => {
    const mem = new MemStorage();
    const p1 = new PlayerState(new JsonStore(mem));
    p1.completeTutorial();
    p1.claimAchievement('tutorial_done');
    p1.data.coins += 500;
    p1.buyItem('skin_02_liquid_mercury');
    p1.equipItem('skin_02_liquid_mercury');
    p1.setName('Nova');
    p1.recordPlay(makeResult(), SONG, 98.5);

    const raw = mem.getItem(SAVE_KEY);
    expect(raw).toBeTruthy();

    const p2 = new PlayerState(new JsonStore(mem));
    expect(p2.data.name).toBe('Nova');
    expect(p2.data.tutorialDone).toBe(true);
    expect(p2.owns('skin_02_liquid_mercury')).toBe(true);
    expect(p2.data.equipped.skin).toBe('skin_02_liquid_mercury');
    expect(p2.getRecord(SONG.id, 'easy')?.bestScore).toBe(100000);
    expect(p2.data.achievements.tutorial_done.claimed).toBe(true);
    expect(p2.data.coins).toBe(p1.data.coins);
    expect(p2.data.xp).toBe(p1.data.xp);
    expect(p2.data.achievements.sss.progress).toBe(1);
  });

  it('falls back to a fresh save when stored data is corrupted or foreign', () => {
    const mem = new MemStorage();
    mem.setItem(SAVE_KEY, '{not valid json');
    const p1 = new PlayerState(new JsonStore(mem));
    expect(p1.data.coins).toBe(0);
    expect(p1.data.owned.sort()).toEqual(defaultOwnedIds().sort());

    mem.setItem(SAVE_KEY, JSON.stringify({
      name: 'Hacker',
      coins: -999,
      xp: 'lots',
      owned: ['skin_02_liquid_mercury', 'unknown_item', 42],
      equipped: { skin: 'skin_03_holo_sunset', theme: 'bad_theme', background: 'bg_02_neon_galaxy' },
      records: { bad: { songId: 3 }, 'aurora_drift:easy': { songId: 'aurora_drift', difficulty: 'easy', bestScore: 1234, bestRank: 'ZZ' } },
      achievements: { unknown: { progress: 5, claimed: true } },
      daily: { date: '1999-01-01', items: [] },
    }));
    const p2 = new PlayerState(new JsonStore(mem));
    expect(p2.data.name).toBe('Hacker');
    expect(p2.data.coins).toBe(0);
    expect(p2.data.xp).toBe(0);
    // Only valid extra item kept, alongside the defaults.
    expect(p2.owns('skin_02_liquid_mercury')).toBe(true);
    expect(p2.owns('unknown_item')).toBe(false);
    // Unowned / invalid equipment falls back to defaults.
    expect(p2.data.equipped.skin).toBe('skin_01_holo_dream');
    expect(p2.data.equipped.theme).toBe('theme_01_aurora_dream');
    expect(p2.data.equipped.background).toBe('auto');
    expect(p2.getRecord('aurora_drift', 'easy')?.bestScore).toBe(1234);
    expect(p2.getRecord('aurora_drift', 'easy')?.bestRank).toBe('C');
    expect(p2.data.records.bad).toBeUndefined();
    expect(p2.data.achievements.unknown).toBeUndefined();
    expect(p2.data.daily.items).toHaveLength(3);
  });

  it('keeps working in memory when storage throws (quota / private mode)', () => {
    const throwing: StorageLike = {
      getItem() { throw new Error('denied'); },
      setItem() { throw new Error('quota'); },
      removeItem() { throw new Error('denied'); },
    };
    const store = new JsonStore(throwing);
    const p = new PlayerState(store);
    expect(p.completeTutorial().coins).toBe(150);
    expect(p.data.coins).toBe(150);
  });

  it('resets progression while keeping the player name and settings', () => {
    const { player } = freshPlayer();
    player.setName('Nova');
    player.completeTutorial();
    player.recordPlay(makeResult(), SONG, 90);
    expect(player.data.coins).toBeGreaterThan(0);
    player.resetProgress();
    expect(player.data.name).toBe('Nova');
    expect(player.data.coins).toBe(0);
    expect(player.data.xp).toBe(0);
    expect(player.data.tutorialDone).toBe(false);
    expect(player.data.records).toEqual({});
    expect(player.data.totalPlays).toBe(0);
    expect(player.data.owned.sort()).toEqual(defaultOwnedIds().sort());
    expect(player.data.equipped).toEqual(defaultEquipped());
    expect(player.data.daily.items).toHaveLength(3);
  });
});

describe('Cosmetics catalog', () => {
  it('ships the required collection sizes', () => {
    const counts = Object.fromEntries(CATEGORY_ORDER.map((c) => [c, itemsByCategory(c).length]));
    expect(counts).toEqual({
      skin: 20,
      trail: 10,
      ring: 10,
      impact: 10,
      particle: 10,
      theme: 4,
      background: 6,
      badge: 6,
    });
    expect(COSMETICS.length).toBe(76);
    expect(new Set(COSMETICS.map((c) => c.id)).size).toBe(76);
  });

  it('gives every item a name, localized description, rarity and unlock rule', () => {
    for (const item of COSMETICS) {
      expect(item.name.length, item.id).toBeGreaterThan(0);
      expect(item.desc.fr.length, item.id).toBeGreaterThan(0);
      expect(item.desc.en.length, item.id).toBeGreaterThan(0);
      expect(['common', 'rare', 'epic', 'legendary']).toContain(item.rarity);
      expect(['default', 'coins', 'achievement', 'badge']).toContain(item.unlock.type);
      if (item.unlock.type === 'coins') {
        expect(item.unlock.price).toBeGreaterThan(0);
        expect(item.price).toBe(item.unlock.price);
      }
      if (item.unlock.type === 'achievement') {
        expect(ACHIEVEMENTS.some((a) => a.id === (item.unlock as { achievementId: string }).achievementId), item.id).toBe(true);
      }
      // Cosmetics are purely visual: no gameplay-affecting properties.
      const allowed = ['id', 'category', 'name', 'nameEn', 'desc', 'rarity', 'asset', 'assets', 'colors', 'unlock', 'price'];
      expect(Object.keys(item).every((k) => allowed.includes(k)), item.id).toBe(true);
    }
  });

  it('has an existing asset file for every cosmetic item', () => {
    for (const item of COSMETICS) {
      if (!item.asset) continue;
      const file = path.resolve(process.cwd(), 'public', item.asset);
      expect(fs.existsSync(file), `${item.id} -> ${item.asset}`).toBe(true);
      expect(fs.statSync(file).size, item.id).toBeGreaterThan(200);
    }
  });

  it('maps each badge to a real achievement and provides localized impact names', () => {
    for (const badge of itemsByCategory('badge')) {
      const ach = ACHIEVEMENT_MAP.get(BADGE_ACHIEVEMENT[badge.id] ?? '');
      expect(ach, badge.id).toBeTruthy();
      expect(ach?.badge).toBe(badge.id);
    }
    settingsStore.update({ language: 'fr' });
    expect(cosmeticName(getItem('vfx_static_02_circular_wave')!)).toBe('Onde circulaire');
    settingsStore.update({ language: 'en' });
    expect(cosmeticName(getItem('vfx_static_02_circular_wave')!)).toBe('Circular Wave');
    expect(cosmeticName(getItem('skin_02_liquid_mercury')!)).toBe('Liquid Mercury');
    settingsStore.update({ language: 'fr' });
  });

  it('counts only owned non-default, non-badge cosmetics as discovered', () => {
    const defaults = defaultOwnedIds();
    expect(defaults).toHaveLength(7);
    expect(unlockedCount(defaults)).toBe(0);
    expect(unlockedCount([...defaults, 'skin_02_liquid_mercury', 'badge_01_rookie'])).toBe(1);
  });

  it('hides the live record delta when there is no usable record', () => {
    expect(recordDeltaDisplay(1250, undefined)).toBeNull();
    expect(recordDeltaDisplay(1250, 0)).toBeNull();
    expect(recordDeltaDisplay(1250, -10)).toBeNull();
  });

  it('formats a positive live gap against the record', () => {
    expect(recordDeltaDisplay(2, 1)).toEqual({ delta: 1, text: '+1', state: 'ahead' });
    expect(recordDeltaDisplay(4250, 3000)).toEqual({ delta: 1250, text: '+1,250', state: 'ahead' });
    expect(recordDeltaDisplay(1250000, 1230000)).toEqual({ delta: 20000, text: '+20,000', state: 'ahead' });
  });

  it('formats a discreet negative gap and the tie state', () => {
    expect(recordDeltaDisplay(700, 1000)).toEqual({ delta: -300, text: '-300', state: 'behind' });
    expect(recordDeltaDisplay(1000, 1000)).toEqual({ delta: 0, text: '0', state: 'even' });
  });

  it('stores the best score per song and difficulty, and only that pair feeds the live delta', () => {
    const { player } = freshPlayer();
    const easy = makeResult({ songId: SONG.id, difficulty: 'easy', score: 4200 });
    player.recordPlay(easy, SONG, 100);
    expect(player.getRecord(SONG.id, 'easy')?.bestScore).toBe(4200);
    expect(player.getRecord(SONG.id, 'normal')).toBeUndefined();
    expect(recordDeltaDisplay(5000, player.getRecord(SONG.id, 'easy')?.bestScore)).toEqual({ delta: 800, text: '+800', state: 'ahead' });
    // A lower replay keeps the record; a different difficulty has no record to compare with.
    const lower = player.recordPlay(makeResult({ songId: SONG.id, difficulty: 'easy', score: 3000 }), SONG, 100);
    expect(lower.newRecord).toBe(false);
    expect(player.getRecord(SONG.id, 'easy')?.bestScore).toBe(4200);
    expect(recordDeltaDisplay(5000, player.getRecord(SONG.id, 'normal')?.bestScore)).toBeNull();
  });

  it('exposes 4 themes with valid backgrounds and palettes', () => {
    expect(themeDef('theme_01_aurora_dream').palette).toHaveLength(6);
    expect(themeDef('theme_02_neon_galaxy').unlock).toBe('rank_s');
    expect(themeDef('theme_03_crystal_frost').unlock).toBe('fc');
    expect(themeDef('theme_04_cyber_pulse').unlock).toBe('expert_clear');
    expect(themeDef('missing').id).toBe('theme_01_aurora_dream');
    for (const id of ['theme_01_aurora_dream', 'theme_02_neon_galaxy', 'theme_03_crystal_frost', 'theme_04_cyber_pulse']) {
      const t = themeDef(id);
      expect(fs.existsSync(path.resolve(process.cwd(), 'public', t.bg)), t.bg).toBe(true);
    }
  });
});
