import type {
  AchievementDef,
  AchievementMetric,
  DailyChallengeDef,
  DailyChallengeDifficulty,
  DailyChallengeGoal,
  DailyMetric,
  DailyObjectiveDef,
  DailyProgress,
  PlayResult,
  PlayerSave,
  Rank,
} from '../core/types';
import { hashString, seededRandom } from '../core/utils';
import { rankAtLeast } from '../gameplay/ScoreSystem';
import { unlockedCount } from './cosmetics';

export const ACHIEVEMENTS: AchievementDef[] = [
  {
    id: 'tutorial_done', metric: 'tutorialDone', target: 1, reward: 150,
    title: { fr: 'Premier élan', en: 'First Pulse' },
    desc: { fr: 'Termine le tutoriel interactif.', en: 'Complete the interactive tutorial.' },
  },
  {
    id: 'first_clear', metric: 'clears', target: 1, reward: 200, badge: 'badge_01_rookie',
    title: { fr: 'Première scène', en: 'First Stage' },
    desc: { fr: 'Termine un morceau en entier.', en: 'Finish a full song.' },
  },
  {
    id: 'combo_100', metric: 'bestCombo', target: 100, reward: 200, badge: 'badge_02_rising',
    title: { fr: 'Enchaînement', en: 'On a Roll' },
    desc: { fr: 'Atteins un combo de 100.', en: 'Reach a 100 combo.' },
  },
  {
    id: 'combo_250', metric: 'bestCombo', target: 250, reward: 350,
    title: { fr: 'Flux continu', en: 'Unbroken Flow' },
    desc: { fr: 'Atteins un combo de 250.', en: 'Reach a 250 combo.' },
  },
  {
    id: 'perfect_100', metric: 'perfectTotal', target: 100, reward: 200,
    title: { fr: 'Précision 100', en: 'Perfect 100' },
    desc: { fr: 'Réussis 100 PERFECT au total.', en: 'Hit 100 PERFECT notes in total.' },
  },
  {
    id: 'perfect_1000', metric: 'perfectTotal', target: 1000, reward: 500,
    title: { fr: 'Précision 1000', en: 'Perfect 1000' },
    desc: { fr: 'Réussis 1 000 PERFECT au total.', en: 'Hit 1,000 PERFECT notes in total.' },
  },
  {
    id: 'perfect_3000', metric: 'perfectTotal', target: 3000, reward: 800,
    title: { fr: 'Horloger', en: 'Clockworker' },
    desc: { fr: 'Réussis 3 000 PERFECT au total.', en: 'Hit 3,000 PERFECT notes in total.' },
  },
  {
    id: 'fc', metric: 'fullComboCount', target: 1, reward: 400, unlocks: ['theme_03_crystal_frost'],
    title: { fr: 'Sans faute', en: 'Full Combo' },
    desc: { fr: 'Termine un morceau sans aucun MISS.', en: 'Finish a song with no MISS.' },
  },
  {
    id: 'rank_s', metric: 'rankSongs', target: 1, reward: 350, badge: 'badge_03_pro', rankAtLeast: 'S',
    unlocks: ['theme_02_neon_galaxy'],
    title: { fr: 'Niveau S', en: 'S Rank' },
    desc: { fr: 'Obtiens un rang S ou mieux sur un chart.', en: 'Earn an S rank or better on a chart.' },
  },
  {
    id: 'hard_clear_3', metric: 'hardClears', target: 3, reward: 500, badge: 'badge_04_elite',
    difficultyFilter: 'hard',
    title: { fr: 'Élite', en: 'Elite' },
    desc: { fr: 'Termine 3 charts en Hard.', en: 'Clear 3 charts on Hard.' },
  },
  {
    id: 'rank_s_4', metric: 'rankS4', target: 4, reward: 600, rankAtLeast: 'S',
    title: { fr: 'Virtuose', en: 'Virtuoso' },
    desc: { fr: 'Obtiens un rang S ou mieux sur 4 charts.', en: 'Earn an S rank or better on 4 charts.' },
  },
  {
    id: 'expert_clear', metric: 'expertClears', target: 1, reward: 600, badge: 'badge_05_master',
    difficultyFilter: 'expert', unlocks: ['theme_04_cyber_pulse'],
    title: { fr: 'Maître', en: 'Master' },
    desc: { fr: 'Termine un chart en Expert.', en: 'Clear a chart on Expert.' },
  },
  {
    id: 'sss', metric: 'sssCount', target: 1, reward: 1000, badge: 'badge_06_legend',
    title: { fr: 'Légende', en: 'Legend' },
    desc: { fr: 'Obtiens un rang SSS sur un chart.', en: 'Earn an SSS rank on a chart.' },
  },
  {
    id: 'all_env', metric: 'environmentsPlayed', target: 6, reward: 500,
    title: { fr: 'Grand voyage', en: 'Grand Tour' },
    desc: { fr: 'Joue un morceau dans les 6 environnements.', en: 'Play a song in all 6 environments.' },
  },
  {
    id: 'discover_5', metric: 'ownedCosmetics', target: 5, reward: 250,
    title: { fr: 'Collectionneur', en: 'Collector' },
    desc: { fr: 'Débloque 5 cosmétiques.', en: 'Unlock 5 cosmetics.' },
  },
  {
    id: 'collector_20', metric: 'ownedCosmetics', target: 20, reward: 600,
    title: { fr: 'Galerie personnelle', en: 'Personal Gallery' },
    desc: { fr: 'Débloque 20 cosmétiques.', en: 'Unlock 20 cosmetics.' },
  },
];

export const ACHIEVEMENT_MAP = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));

export function achievementValue(def: AchievementDef, save: PlayerSave): number {
  const records = Object.values(save.records);
  const metric: AchievementMetric = def.metric;
  switch (metric) {
    case 'clears':
      return records.reduce((sum, r) => sum + r.clears, 0);
    case 'tutorialDone':
      return save.tutorialDone ? 1 : 0;
    case 'bestCombo':
      return save.bestCombo;
    case 'fullComboCount':
      return records.filter((r) => r.fullCombo).length;
    case 'perfectTotal':
      return save.totalPerfect;
    case 'rankSongs': {
      const min: Rank = def.rankAtLeast ?? 'S';
      return records.filter((r) => rankAtLeast(r.bestRank, min)).length;
    }
    case 'rankS4': {
      const min: Rank = def.rankAtLeast ?? 'S';
      return records.filter((r) => rankAtLeast(r.bestRank, min)).length;
    }
    case 'hardClears':
      return records.filter((r) => r.difficulty === 'hard' && r.clears > 0).length;
    case 'sssCount':
      return records.filter((r) => r.bestRank === 'SSS').length;
    case 'environmentsPlayed':
      return save.environmentsPlayed.length;
    case 'ownedCosmetics':
      return unlockedCount(save.owned);
    case 'expertClears':
      return records.filter((r) => r.difficulty === 'expert' && r.clears > 0).length;
    default:
      return 0;
  }
}

/* ---------------------------- Daily objectives ---------------------------- */

export const DAILY_POOL: DailyObjectiveDef[] = [
  {
    id: 'd_plays_2', metric: 'plays', target: 2, reward: 150,
    title: { fr: 'Échauffement', en: 'Warm Up' },
    desc: { fr: 'Joue 2 morceaux.', en: 'Play 2 songs.' },
  },
  {
    id: 'd_plays_3', metric: 'plays', target: 3, reward: 220,
    title: { fr: 'Session complète', en: 'Full Session' },
    desc: { fr: 'Joue 3 morceaux.', en: 'Play 3 songs.' },
  },
  {
    id: 'd_normal_2', metric: 'normalPlusPlays', target: 2, reward: 200,
    title: { fr: 'Sans facilité', en: 'Step It Up' },
    desc: { fr: 'Joue 2 morceaux en Normal ou plus.', en: 'Play 2 songs on Normal or higher.' },
  },
  {
    id: 'd_perfect_60', metric: 'perfects', target: 60, reward: 160,
    title: { fr: 'Précision', en: 'Sharp Focus' },
    desc: { fr: 'Réussis 60 PERFECT.', en: 'Hit 60 PERFECT notes.' },
  },
  {
    id: 'd_perfect_120', metric: 'perfects', target: 120, reward: 220,
    title: { fr: 'Précision extrême', en: 'Razor Sharp' },
    desc: { fr: 'Réussis 120 PERFECT.', en: 'Hit 120 PERFECT notes.' },
  },
  {
    id: 'd_special_12', metric: 'specialHits', target: 12, reward: 160,
    title: { fr: 'Étincelles', en: 'Sparkles' },
    desc: { fr: 'Réussis 12 notes spéciales.', en: 'Hit 12 special notes.' },
  },
  {
    id: 'd_combo_60', metric: 'comboOne', target: 60, reward: 160,
    title: { fr: 'Série', en: 'Streak' },
    desc: { fr: 'Atteins un combo de 60 dans un morceau.', en: 'Reach a 60 combo in one song.' },
  },
  {
    id: 'd_combo_120', metric: 'comboOne', target: 120, reward: 240,
    title: { fr: 'Longue série', en: 'Long Streak' },
    desc: { fr: 'Atteins un combo de 120 dans un morceau.', en: 'Reach a 120 combo in one song.' },
  },
  {
    id: 'd_score_40000', metric: 'scoreOne', target: 40000, reward: 180,
    title: { fr: 'Beau score', en: 'High Score' },
    desc: { fr: 'Marque 40 000 points dans un morceau.', en: 'Score 40,000 points in one song.' },
  },
  {
    id: 'd_score_100000', metric: 'scoreOne', target: 100000, reward: 280,
    title: { fr: 'Score éclatant', en: 'Brilliant Score' },
    desc: { fr: 'Marque 100 000 points dans un morceau.', en: 'Score 100,000 points in one song.' },
  },
  {
    id: 'd_nomiss', metric: 'noMiss', target: 1, reward: 300,
    title: { fr: 'Sans faute', en: 'Flawless' },
    desc: { fr: 'Termine un morceau sans MISS.', en: 'Finish a song without a MISS.' },
  },
  {
    id: 'd_acc_85', metric: 'accuracyOne', target: 85, reward: 200,
    title: { fr: 'Précision 85 %', en: '85% Accuracy' },
    desc: { fr: 'Atteins 85 % de précision sur un morceau.', en: 'Reach 85% accuracy on a song.' },
  },
];

const DAILY_GROUPS: string[][] = [
  ['d_plays_2', 'd_plays_3', 'd_normal_2'],
  ['d_perfect_60', 'd_perfect_120', 'd_special_12', 'd_combo_60', 'd_combo_120'],
  ['d_score_40000', 'd_score_100000', 'd_nomiss', 'd_acc_85'],
];
const DAILY_MAP = new Map(DAILY_POOL.map((d) => [d.id, d]));

export function dailyDef(id: string): DailyObjectiveDef | undefined {
  return DAILY_MAP.get(id);
}

/** Three deterministic objectives per local date (same for all players). */
export function dailyDefsForDate(date: string): DailyObjectiveDef[] {
  const rng = seededRandom(hashString(`pulse-daily:${date}`));
  return DAILY_GROUPS.map((group) => {
    const defId = group[Math.floor(rng() * group.length) % group.length];
    return DAILY_MAP.get(defId)!;
  });
}

export function freshDaily(date: string): { date: string; items: DailyProgress[] } {
  return {
    date,
    items: dailyDefsForDate(date).map((d) => ({ defId: d.id, progress: 0, claimed: false })),
  };
}

export function applyDailyMetric(items: DailyProgress[], metric: DailyMetric, value: number, mode: 'add' | 'max' = 'add'): void {
  for (const item of items) {
    const def = DAILY_MAP.get(item.defId);
    if (!def || def.metric !== metric) continue;
    if (mode === 'max') item.progress = Math.max(item.progress, value);
    else item.progress += value;
    item.progress = Math.min(item.progress, def.target);
  }
}

/* ------------------------------ Daily challenge ----------------------------- */

/** Catalog order; the daily challenge uses songs only, never the tutorial. */
export const DAILY_CHALLENGE_SONGS = [
  'aurora_drift', 'neon_orbit', 'crystal_echo', 'tidal_pulse', 'sugar_rush', 'cyber_bloom',
] as const;
const DAILY_CHALLENGE_DIFFS: DailyChallengeDifficulty[] = ['easy', 'normal', 'normal', 'hard'];
const DAILY_CHALLENGE_GOALS: DailyChallengeGoal[] = ['noMiss', 'accuracy', 'rank', 'score'];
export const DAILY_CHALLENGE_HISTORY_DAYS = 7;

/** One deterministic challenge per local date: same song, difficulty and goal for everyone. */
export function dailyChallengeForDate(date: string): DailyChallengeDef {
  const rng = seededRandom(hashString(`pulse-daily-challenge:${date}`));
  const songId = DAILY_CHALLENGE_SONGS[Math.floor(rng() * DAILY_CHALLENGE_SONGS.length) % DAILY_CHALLENGE_SONGS.length];
  const difficulty = DAILY_CHALLENGE_DIFFS[Math.floor(rng() * DAILY_CHALLENGE_DIFFS.length) % DAILY_CHALLENGE_DIFFS.length];
  const goal = DAILY_CHALLENGE_GOALS[Math.floor(rng() * DAILY_CHALLENGE_GOALS.length) % DAILY_CHALLENGE_GOALS.length];
  return { date, songId, difficulty, goal };
}

/** True when this finished result clears the daily challenge goal on its exact chart. */
export function dailyChallengeSuccess(def: DailyChallengeDef, result: PlayResult): boolean {
  if (!result.finished || result.isTutorial) return false;
  if (result.songId !== def.songId || result.difficulty !== def.difficulty) return false;
  switch (def.goal) {
    case 'noMiss':
      return result.counts.miss === 0;
    case 'accuracy':
      return result.accuracy >= 90;
    case 'rank':
      return rankAtLeast(result.rank, 'A');
    case 'score':
      return result.score >= Math.round(result.maxScore * 0.8);
    default:
      return false;
  }
}
