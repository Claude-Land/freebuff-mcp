import type {
  AchievementProgress,
  DailyChallengeDef,
  DailyChallengeEntry,
  PlayerSave,
  PlayResult,
  RewardSummary,
  SongDef,
  SongRecord,
} from '../core/types';
import { JsonStore, storage } from '../core/Storage';
import { localDateKey } from '../core/utils';
import { rankIndex } from '../gameplay/ScoreSystem';
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_MAP,
  achievementValue,
  applyDailyMetric,
  DAILY_CHALLENGE_HISTORY_DAYS,
  dailyChallengeForDate,
  dailyChallengeSuccess,
  dailyDef,
  freshDaily,
} from './challenges';
import {
  BADGE_ACHIEVEMENT,
  CATEGORY_SLOT,
  COSMETICS,
  defaultEquipped,
  defaultOwnedIds,
  getItem,
  themeDef,
  type ThemeDef,
} from './cosmetics';

export const SAVE_KEY = 'pulse.save.v1';
export const SAVE_VERSION = 1;

export interface LevelInfo {
  level: number;
  currentXp: number;
  needed: number;
  progress: number;
  totalXp: number;
}

export function xpForLevel(level: number): number {
  return 400 + (Math.max(1, level) - 1) * 140;
}

export function levelInfo(totalXp: number): LevelInfo {
  let level = 1;
  let rem = Math.max(0, Math.floor(totalXp));
  let need = xpForLevel(level);
  while (rem >= need && level < 99) {
    rem -= need;
    level++;
    need = xpForLevel(level);
  }
  return { level, currentXp: rem, needed: need, progress: Math.min(1, rem / need), totalXp };
}

export function freshSave(name = 'Player'): PlayerSave {
  const now = Date.now();
  return {
    version: SAVE_VERSION,
    name,
    xp: 0,
    coins: 0,
    tutorialDone: false,
    totalPlays: 0,
    totalTimeSec: 0,
    totalScore: 0,
    totalNotes: 0,
    totalPerfect: 0,
    totalGreat: 0,
    totalGood: 0,
    totalMiss: 0,
    bestCombo: 0,
    coinsEarned: 0,
    owned: defaultOwnedIds(),
    equipped: defaultEquipped(),
    records: {},
    environmentsPlayed: [],
    achievements: {},
    daily: freshDaily(localDateKey(new Date(now))),
    dailyChallengeHistory: [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface BuyResult {
  ok: boolean;
  reason?: 'unknown' | 'owned' | 'not_buyable' | 'coins';
  newlyCompleted?: string[];
  newlyUnlocked?: string[];
}

export interface ActionReward {
  coins: number;
  xp: number;
  firstTime?: boolean;
  newlyCompleted?: string[];
  newlyUnlocked?: string[];
}

export class PlayerState {
  data: PlayerSave;
  private store: JsonStore;
  private listeners = new Set<(save: PlayerSave) => void>();
  now: () => Date = () => new Date();

  constructor(store: JsonStore = storage) {
    this.store = store;
    this.data = this.load();
    this.refreshDaily();
    this.evaluateAchievements();
    this.save(false);
  }

  private load(): PlayerSave {
    const raw = this.store.read<Partial<PlayerSave> | null>(SAVE_KEY, null);
    if (!raw || typeof raw !== 'object') return freshSave();
    const base = freshSave(typeof raw.name === 'string' && raw.name.trim() ? raw.name.slice(0, 16) : 'Player');
    const num = (v: unknown, fb = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fb);
    const save: PlayerSave = {
      ...base,
      xp: Math.max(0, num(raw.xp)),
      coins: Math.max(0, Math.round(num(raw.coins))),
      tutorialDone: Boolean(raw.tutorialDone),
      totalPlays: Math.max(0, Math.round(num(raw.totalPlays))),
      totalTimeSec: Math.max(0, num(raw.totalTimeSec)),
      totalScore: Math.max(0, Math.round(num(raw.totalScore))),
      totalNotes: Math.max(0, Math.round(num(raw.totalNotes))),
      totalPerfect: Math.max(0, Math.round(num(raw.totalPerfect))),
      totalGreat: Math.max(0, Math.round(num(raw.totalGreat))),
      totalGood: Math.max(0, Math.round(num(raw.totalGood))),
      totalMiss: Math.max(0, Math.round(num(raw.totalMiss))),
      bestCombo: Math.max(0, Math.round(num(raw.bestCombo))),
      coinsEarned: Math.max(0, Math.round(num(raw.coinsEarned))),
      createdAt: num(raw.createdAt, Date.now()),
      updatedAt: Date.now(),
      lastSongId: typeof raw.lastSongId === 'string' ? raw.lastSongId : undefined,
      lastDifficulty: typeof raw.lastDifficulty === 'string' ? raw.lastDifficulty : undefined,
    };
    // Owned items: defaults + validated saved ids.
    const owned = new Set(defaultOwnedIds());
    if (Array.isArray(raw.owned)) {
      for (const id of raw.owned) {
        if (typeof id === 'string' && getItem(id)) owned.add(id);
      }
    }
    save.owned = [...owned];
    // Equipped items must be valid and owned; fall back to defaults.
    const def = defaultEquipped();
    const eq = { ...def, ...(raw.equipped ?? {}) } as PlayerSave['equipped'];
    for (const [slot, id] of Object.entries(eq) as [keyof typeof eq, string][]) {
      if (slot === 'background' && id === 'auto') continue;
      const item = getItem(id);
      if (!item || !CATEGORY_SLOT[item.category] || CATEGORY_SLOT[item.category] !== slot || !save.owned.includes(id)) {
        // An equipped item that is no longer owned falls back to default.
        (eq as unknown as Record<string, string>)[slot] = def[slot];
      }
    }
    save.equipped = eq;
    // Records.
    save.records = {};
    if (raw.records && typeof raw.records === 'object') {
      for (const [key, r] of Object.entries(raw.records)) {
        if (!r || typeof r !== 'object') continue;
        const rec = r as Partial<SongRecord>;
        if (typeof rec.songId !== 'string' || typeof rec.difficulty !== 'string') continue;
        save.records[key] = {
          songId: rec.songId,
          difficulty: rec.difficulty,
          bestScore: Math.max(0, Math.round(num(rec.bestScore))),
          maxScore: Math.max(0, Math.round(num(rec.maxScore))),
          bestAccuracy: Math.max(0, num(rec.bestAccuracy)),
          bestCombo: Math.max(0, Math.round(num(rec.bestCombo))),
          bestRank: ['C', 'B', 'A', 'S', 'SS', 'SSS'].includes(rec.bestRank as string) ? (rec.bestRank as SongRecord['bestRank']) : 'C',
          clears: Math.max(0, Math.round(num(rec.clears))),
          fullCombo: Boolean(rec.fullCombo),
          allPerfect: Boolean(rec.allPerfect),
          lastPlayedAt: num(rec.lastPlayedAt),
        };
      }
    }
    save.environmentsPlayed = Array.isArray(raw.environmentsPlayed)
      ? [...new Set(raw.environmentsPlayed.filter((e): e is string => typeof e === 'string'))]
      : [];
    const achievements: Record<string, AchievementProgress> = {};
    if (raw.achievements && typeof raw.achievements === 'object') {
      for (const [id, p] of Object.entries(raw.achievements)) {
        if (!ACHIEVEMENT_MAP.has(id) || !p || typeof p !== 'object') continue;
        achievements[id] = { progress: Math.max(0, num((p as AchievementProgress).progress)), claimed: Boolean((p as AchievementProgress).claimed) };
      }
    }
    save.achievements = achievements;
    const daily = raw.daily;
    if (daily && typeof daily.date === 'string' && Array.isArray(daily.items) && daily.date === localDateKey(this.now())) {
      const items = daily.items
        .filter((it) => it && typeof it.defId === 'string' && dailyDef(it.defId))
        .map((it) => ({ defId: it.defId, progress: Math.max(0, num(it.progress)), claimed: Boolean(it.claimed) }));
      save.daily = items.length === 3 ? { date: daily.date, items } : freshDaily(daily.date);
    }
    // Daily challenge history: minimal, one entry per local date, last 7 kept.
    const history: DailyChallengeEntry[] = [];
    if (Array.isArray(raw.dailyChallengeHistory)) {
      for (const entry of raw.dailyChallengeHistory) {
        if (!entry || typeof entry !== 'object') continue;
        const e = entry as Partial<DailyChallengeEntry>;
        if (typeof e.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(e.date) || typeof e.success !== 'boolean') continue;
        const prev = history.find((h) => h.date === e.date);
        if (prev) prev.success = prev.success || e.success;
        else history.push({ date: e.date, success: e.success });
      }
    }
    history.sort((a, b) => a.date.localeCompare(b.date));
    save.dailyChallengeHistory = history.slice(-DAILY_CHALLENGE_HISTORY_DAYS);
    return save;
  }

  private save(emit = true): void {
    this.data.updatedAt = Date.now();
    this.store.write(SAVE_KEY, this.data);
    if (emit) for (const fn of this.listeners) fn(this.data);
  }

  subscribe(fn: (save: PlayerSave) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  refreshDaily(): boolean {
    const today = localDateKey(this.now());
    if (this.data.daily.date === today && this.data.daily.items.length === 3) return false;
    this.data.daily = freshDaily(today);
    return true;
  }

  /** Today's deterministic daily challenge (local date, no server). */
  getDailyChallenge(): DailyChallengeDef {
    return dailyChallengeForDate(localDateKey(this.now()));
  }

  /** Stored outcome for one local date, if the daily challenge chart was played. */
  dailyChallengeResult(date: string): DailyChallengeEntry | undefined {
    return this.data.dailyChallengeHistory.find((e) => e.date === date);
  }

  /** Record today's daily challenge outcome when the chart and difficulty match. */
  private recordDailyChallenge(result: PlayResult): void {
    const today = localDateKey(this.now());
    const challenge = dailyChallengeForDate(today);
    if (result.songId !== challenge.songId || result.difficulty !== challenge.difficulty) return;
    const success = dailyChallengeSuccess(challenge, result);
    const entries = this.data.dailyChallengeHistory;
    const existing = entries.find((e) => e.date === today);
    if (existing) existing.success = existing.success || success;
    else entries.push({ date: today, success });
    entries.sort((a, b) => a.date.localeCompare(b.date));
    if (entries.length > DAILY_CHALLENGE_HISTORY_DAYS) entries.splice(0, entries.length - DAILY_CHALLENGE_HISTORY_DAYS);
  }

  /** Refresh daily objectives for the current local date (persisting if it changed). */
  ensureDaily(): boolean {
    const changed = this.refreshDaily();
    if (changed) this.save();
    return changed;
  }

  /** Recompute permanent achievements and unlock attached cosmetics. */
  private evaluateAchievements(): { completed: string[]; unlocked: string[] } {
    const completed: string[] = [];
    const unlocked: string[] = [];
    for (let pass = 0; pass < 3; pass++) {
      let changed = false;
      for (const def of ACHIEVEMENTS) {
        const prev = this.data.achievements[def.id] ?? { progress: 0, claimed: false };
        const value = Math.min(def.target, achievementValue(def, this.data));
        const wasDone = prev.progress >= def.target;
        if (value !== prev.progress) {
          this.data.achievements[def.id] = { ...prev, progress: value };
          changed = true;
        } else if (!this.data.achievements[def.id]) {
          this.data.achievements[def.id] = { ...prev };
        }
        if (value >= def.target) {
          if (!wasDone) completed.push(def.id);
          for (const id of def.unlocks ?? []) {
            if (getItem(id) && !this.data.owned.includes(id)) {
              this.data.owned.push(id);
              unlocked.push(id);
              changed = true;
            }
          }
          if (def.badge && !this.data.owned.includes(def.badge)) {
            this.data.owned.push(def.badge);
            unlocked.push(def.badge);
            changed = true;
          }
        }
      }
      if (!changed) break;
    }
    return { completed: [...new Set(completed)], unlocked: [...new Set(unlocked)] };
  }

  get level(): LevelInfo {
    return levelInfo(this.data.xp);
  }

  getRecord(songId: string, difficulty: string): SongRecord | undefined {
    return this.data.records[`${songId}:${difficulty}`];
  }

  owns(id: string): boolean {
    return this.data.owned.includes(id);
  }

  isEquipped(id: string): boolean {
    const item = getItem(id);
    if (!item) return false;
    const slot = CATEGORY_SLOT[item.category];
    if (!slot) return false;
    return this.data.equipped[slot] === id;
  }

  backgroundForSong(songBackground: string): string {
    const bg = this.data.equipped.background;
    if (bg === 'auto') return songBackground;
    return getItem(bg)?.asset ?? songBackground;
  }

  theme(): ThemeDef {
    return themeDef(this.data.equipped.theme);
  }

  /** Record a finished, non-tutorial play and grant rewards. */
  recordPlay(result: PlayResult, song: SongDef, durationSec: number): RewardSummary {
    if (result.isTutorial || !result.finished) {
      return {
        baseCoins: 0, firstClearBonus: 0, fullComboBonus: 0, allPerfectBonus: 0, recordBonus: 0,
        totalCoins: 0, xpGained: 0, levelBefore: this.level.level, levelAfter: this.level.level,
        xpBefore: this.data.xp, xpAfter: this.data.xp, newRecord: false, firstClear: false,
        unlocked: [], completedAchievements: [],
      };
    }
    this.refreshDaily();
    const nowMs = this.now().getTime();
    const d = this.data;
    const key = `${result.songId}:${result.difficulty}`;
    const prev = d.records[key];
    const firstClear = !prev || prev.clears === 0;
    const newRecord = !prev || result.score > prev.bestScore;

    const rec: SongRecord = prev
      ? { ...prev }
      : {
          songId: result.songId, difficulty: result.difficulty, bestScore: 0, maxScore: 0,
          bestAccuracy: 0, bestCombo: 0, bestRank: 'C', clears: 0, fullCombo: false,
          allPerfect: false, lastPlayedAt: nowMs,
        };
    rec.bestScore = Math.max(rec.bestScore, result.score);
    rec.maxScore = Math.max(rec.maxScore, result.maxScore);
    rec.bestAccuracy = Math.max(rec.bestAccuracy, result.accuracy);
    rec.bestCombo = Math.max(rec.bestCombo, result.maxCombo);
    if (rankIndex(result.rank) > rankIndex(rec.bestRank)) rec.bestRank = result.rank;
    rec.clears += 1;
    rec.fullCombo = rec.fullCombo || result.fullCombo;
    rec.allPerfect = rec.allPerfect || result.allPerfect;
    rec.lastPlayedAt = nowMs;
    d.records[key] = rec;

    // Cumulative profile stats.
    d.totalPlays += 1;
    d.totalTimeSec += Math.max(0, durationSec);
    d.totalScore += result.score;
    d.totalNotes += result.totalNotes;
    d.totalPerfect += result.counts.perfect;
    d.totalGreat += result.counts.great;
    d.totalGood += result.counts.good;
    d.totalMiss += result.counts.miss;
    d.bestCombo = Math.max(d.bestCombo, result.maxCombo);
    if (song.environment && !d.environmentsPlayed.includes(song.environment)) d.environmentsPlayed.push(song.environment);
    d.lastSongId = result.songId;
    d.lastDifficulty = result.difficulty;

    // Daily challenge (single chart + goal for the local date).
    this.recordDailyChallenge(result);

    // Daily objectives.
    const isNormalPlus = result.difficulty !== 'easy' && result.difficulty !== 'tutorial';
    applyDailyMetric(d.daily.items, 'plays', 1, 'add');
    applyDailyMetric(d.daily.items, 'perfects', result.counts.perfect, 'add');
    applyDailyMetric(d.daily.items, 'specialHits', result.specialHits, 'add');
    applyDailyMetric(d.daily.items, 'scoreOne', result.score, 'max');
    applyDailyMetric(d.daily.items, 'comboOne', result.maxCombo, 'max');
    applyDailyMetric(d.daily.items, 'accuracyOne', result.accuracy, 'max');
    if (result.counts.miss === 0) applyDailyMetric(d.daily.items, 'noMiss', 1, 'max');
    if (isNormalPlus) applyDailyMetric(d.daily.items, 'normalPlusPlays', 1, 'add');

    // Rewards (deterministic from the play result).
    const baseCoins = Math.round(result.score / 4000 + result.accuracy * 1.5 + result.level * 4);
    const firstClearBonus = firstClear ? 120 : 0;
    const fullComboBonus = result.fullCombo ? 80 : 0;
    const allPerfectBonus = result.allPerfect ? 120 : 0;
    const recordBonus = newRecord ? 50 : 0;
    const totalCoins = baseCoins + firstClearBonus + fullComboBonus + allPerfectBonus + recordBonus;
    const xpGained = Math.round(
      result.score / 2500 + result.accuracy * 3 + result.level * 8 + (result.fullCombo ? 60 : 0) +
        (result.allPerfect ? 100 : 0) + (newRecord ? 40 : 0),
    );
    const levelBefore = levelInfo(d.xp).level;
    d.coins += totalCoins;
    d.coinsEarned += totalCoins;
    d.xp += xpGained;
    const levelAfter = levelInfo(d.xp).level;

    const evaluated = this.evaluateAchievements();
    this.save();
    return {
      baseCoins, firstClearBonus, fullComboBonus, allPerfectBonus, recordBonus, totalCoins,
      xpGained, levelBefore, levelAfter, xpBefore: d.xp - xpGained, xpAfter: d.xp,
      newRecord, firstClear, unlocked: evaluated.unlocked, completedAchievements: evaluated.completed,
    };
  }

  completeTutorial(): ActionReward {
    if (this.data.tutorialDone) return { coins: 0, xp: 0, firstTime: false, newlyCompleted: [], newlyUnlocked: [] };
    this.refreshDaily();
    this.data.tutorialDone = true;
    this.data.coins += 150;
    this.data.coinsEarned += 150;
    this.data.xp += 80;
    const ev = this.evaluateAchievements();
    this.save();
    return { coins: 150, xp: 80, firstTime: true, newlyCompleted: ev.completed, newlyUnlocked: ev.unlocked };
  }

  claimDaily(defId: string): number {
    this.refreshDaily();
    const item = this.data.daily.items.find((i) => i.defId === defId);
    const def = dailyDef(defId);
    if (!item || !def || item.claimed || item.progress < def.target) return 0;
    item.claimed = true;
    this.data.coins += def.reward;
    this.data.coinsEarned += def.reward;
    this.save();
    return def.reward;
  }

  claimAchievement(id: string): number {
    const def = ACHIEVEMENT_MAP.get(id);
    if (!def) return 0;
    const prog = this.data.achievements[id];
    if (!prog || prog.claimed || prog.progress < def.target) return 0;
    prog.claimed = true;
    this.data.coins += def.reward;
    this.data.coinsEarned += def.reward;
    this.save();
    return def.reward;
  }

  buyItem(id: string): BuyResult {
    const item = getItem(id);
    if (!item) return { ok: false, reason: 'unknown' };
    if (this.owns(id)) return { ok: false, reason: 'owned' };
    if (item.unlock.type !== 'coins') return { ok: false, reason: 'not_buyable' };
    const price = item.unlock.price;
    if (this.data.coins < price) return { ok: false, reason: 'coins' };
    this.data.coins -= price;
    this.data.owned.push(id);
    const ev = this.evaluateAchievements();
    this.save();
    return { ok: true, newlyCompleted: ev.completed, newlyUnlocked: ev.unlocked };
  }

  equipItem(id: string): boolean {
    const item = getItem(id);
    if (!item || !this.owns(id)) return false;
    const slot = CATEGORY_SLOT[item.category];
    if (!slot) return false;
    this.data.equipped[slot] = id;
    this.save();
    return true;
  }

  setAutoBackground(): void {
    this.data.equipped.background = 'auto';
    this.save();
  }

  setName(name: string): void {
    const clean = name.trim().slice(0, 16);
    if (!clean) return;
    this.data.name = clean;
    this.save();
  }

  resetProgress(): void {
    const name = this.data.name;
    this.data = freshSave(name);
    this.refreshDaily();
    this.evaluateAchievements();
    this.save();
  }

  /** True when the achievement tied to a badge is completed. */
  badgeEarned(badgeId: string): boolean {
    const achId = BADGE_ACHIEVEMENT[badgeId];
    if (!achId) return false;
    const def = ACHIEVEMENT_MAP.get(achId);
    const prog = this.data.achievements[achId];
    return Boolean(def && prog && prog.progress >= def.target);
  }

  /** Snapshot of equipped item details for rendering. */
  equippedDetails() {
    const skin = getItem(this.data.equipped.skin) ?? COSMETICS[0];
    const trail = getItem(this.data.equipped.trail);
    const ring = getItem(this.data.equipped.ring);
    const impact = getItem(this.data.equipped.impact);
    const particle = getItem(this.data.equipped.particle);
    return { skin, trail, ring, impact, particle, theme: this.theme() };
  }
}

export function rewardSummaryText(r: RewardSummary): string {
  const parts: string[] = [];
  if (r.firstClearBonus) parts.push(`first clear +${r.firstClearBonus}`);
  if (r.fullComboBonus) parts.push(`full combo +${r.fullComboBonus}`);
  if (r.allPerfectBonus) parts.push(`all perfect +${r.allPerfectBonus}`);
  if (r.recordBonus) parts.push(`record +${r.recordBonus}`);
  return parts.join(', ');
}

/** Exposed for tests/debug: ensures every achievement progress key exists. */
export function isAchievementDone(prog: AchievementProgress | undefined, target: number): boolean {
  return Boolean(prog && prog.progress >= target);
}
