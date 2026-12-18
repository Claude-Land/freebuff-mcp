import type { Judgment, JudgmentCounts, Rank } from '../core/types';

export const BASE_SCORE: Record<Judgment, number> = {
  perfect: 1000,
  great: 700,
  good: 400,
  miss: 0,
};

export const ACC_WEIGHT: Record<Judgment, number> = {
  perfect: 1,
  great: 0.8,
  good: 0.5,
  miss: 0,
};

export const SPECIAL_BONUS = 500;

/** Multiplier applied to the score of a successful note, based on the combo AFTER the hit. */
export function multiplierForCombo(combo: number): number {
  if (combo >= 100) return 5;
  if (combo >= 50) return 4;
  if (combo >= 25) return 3;
  if (combo >= 10) return 2;
  return 1;
}

export const RANK_ORDER: Rank[] = ['C', 'B', 'A', 'S', 'SS', 'SSS'];

export const RANK_THRESHOLDS: { rank: Rank; min: number }[] = [
  { rank: 'SSS', min: 98 },
  { rank: 'SS', min: 95 },
  { rank: 'S', min: 90 },
  { rank: 'A', min: 82 },
  { rank: 'B', min: 72 },
  { rank: 'C', min: 0 },
];

export function rankIndex(rank: Rank): number {
  return RANK_ORDER.indexOf(rank);
}

export function rankForAccuracy(accuracy: number): Rank {
  for (const t of RANK_THRESHOLDS) {
    if (accuracy >= t.min) return t.rank;
  }
  return 'C';
}

export function rankAtLeast(rank: Rank, minimum: Rank): boolean {
  return rankIndex(rank) >= rankIndex(minimum);
}

/** Deterministic maximum score for a chart (every note PERFECT). */
export function computeMaxScore(totalNotes: number, specialNotes: number): number {
  let score = 0;
  for (let i = 1; i <= totalNotes; i++) {
    score += Math.round(BASE_SCORE.perfect * multiplierForCombo(i));
  }
  return score + specialNotes * SPECIAL_BONUS;
}

export interface ScoreSnapshot {
  score: number;
  combo: number;
  maxCombo: number;
  counts: JudgmentCounts;
  judgedCount: number;
  totalNotes: number;
  accuracyLive: number;
  accuracyFinal: number;
  rank: Rank;
  fullCombo: boolean;
  allPerfect: boolean;
  maxMultiplier: number;
  progress: number;
}

/**
 * Deterministic scoring. It does not know about time, animation or rendering:
 * only the sequence of judgments (and whether a note is special) matters.
 */
export class ScoreSystem {
  readonly totalNotes: number;
  readonly specialNotes: number;
  readonly maxScore: number;
  score = 0;
  combo = 0;
  maxCombo = 0;
  specialHits = 0;
  readonly counts: JudgmentCounts = { perfect: 0, great: 0, good: 0, miss: 0 };
  judgedCount = 0;
  private accSum = 0;

  constructor(totalNotes: number, specialNotes: number) {
    this.totalNotes = Math.max(0, totalNotes);
    this.specialNotes = Math.max(0, specialNotes);
    this.maxScore = computeMaxScore(this.totalNotes, this.specialNotes);
  }

  /** Register one judged note. Returns the score gained. */
  register(judgment: Judgment, isSpecial = false): number {
    this.judgedCount++;
    this.counts[judgment]++;
    if (judgment === 'miss') {
      this.combo = 0;
      return 0;
    }
    this.accSum += ACC_WEIGHT[judgment];
    this.combo++;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    let gain = Math.round(BASE_SCORE[judgment] * multiplierForCombo(this.combo));
    if (isSpecial) {
      gain += SPECIAL_BONUS;
      this.specialHits++;
    }
    this.score += gain;
    return gain;
  }

  get accuracyLive(): number {
    if (this.judgedCount === 0) return 100;
    return (this.accSum / this.judgedCount) * 100;
  }

  get accuracyFinal(): number {
    if (this.totalNotes === 0) return 100;
    return (this.accSum / this.totalNotes) * 100;
  }

  get rank(): Rank {
    return rankForAccuracy(this.accuracyFinal);
  }

  get fullCombo(): boolean {
    return this.judgedCount > 0 && this.counts.miss === 0;
  }

  get allPerfect(): boolean {
    return this.judgedCount > 0 && this.counts.perfect === this.totalNotes;
  }

  get maxMultiplier(): number {
    return multiplierForCombo(this.maxCombo);
  }

  snapshot(): ScoreSnapshot {
    return {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      counts: { ...this.counts },
      judgedCount: this.judgedCount,
      totalNotes: this.totalNotes,
      accuracyLive: this.accuracyLive,
      accuracyFinal: this.accuracyFinal,
      rank: this.rank,
      fullCombo: this.fullCombo,
      allPerfect: this.allPerfect,
      maxMultiplier: this.maxMultiplier,
      progress: this.totalNotes ? this.judgedCount / this.totalNotes : 0,
    };
  }
}
