export type Language = 'fr' | 'en';
export type DifficultyKey = 'easy' | 'normal' | 'hard' | 'expert' | 'tutorial';
export type SourceNoteType = 'tap' | 'hold' | 'slide' | 'double' | 'special';
export type RuntimeNoteType = 'tap' | 'hold' | 'slide' | 'special';
export type Judgment = 'perfect' | 'great' | 'good' | 'miss';
export type Rank = 'C' | 'B' | 'A' | 'S' | 'SS' | 'SSS';

export interface LocalizedText {
  fr: string;
  en: string;
}

export interface ChartRef {
  file: string;
  level: number;
  noteCount: number;
  approachTime: number;
}

export interface SongDef {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  key: string;
  duration: number;
  offset: number;
  previewStart: number;
  music: string;
  background: string;
  environment: string;
  environmentName: string;
  themeId: string;
  accent: string;
  accent2: string;
  tagline: LocalizedText;
  description: LocalizedText;
  charts: Record<string, ChartRef>;
}

export interface TutorialDef {
  id: string;
  title: string;
  music: string;
  chart: string;
  background: string;
  accent: string;
  accent2: string;
}

export interface SongCatalogFile {
  version: number;
  songs: SongDef[];
  tutorial: TutorialDef;
}

export interface SourceNote {
  id: string;
  type: SourceNoteType;
  time: number;
  pad?: number;
  end?: number;
  to?: number;
  pads?: [number, number];
}

export interface TutorialStep {
  at: number;
  noteType: SourceNoteType;
  fr: string;
  en: string;
}

export interface ChartSection {
  id: string;
  name: LocalizedText;
  startBar: number;
  endBar: number;
  /** Section bounds in seconds from the start of the audio file. */
  start: number;
  end: number;
}

export interface ChartFile {
  version: number;
  songId: string;
  difficulty: DifficultyKey;
  level: number;
  bpm: number;
  duration: number;
  /** Initial chart offset in seconds (positive values delay the notes). */
  offset: number;
  approachTime: number;
  noteCount: number;
  counts: Record<SourceNoteType, number>;
  /** Musical structure of the song, used for progression and future events. */
  sections: ChartSection[];
  tutorialSteps?: TutorialStep[];
  notes: SourceNote[];
}

export interface RuntimeNote {
  id: string;
  sourceId: string;
  type: RuntimeNoteType;
  time: number;
  end?: number;
  pad: number;
  to?: number;
  linkedId?: string;
  part?: 0 | 1;
  state: 'pending' | 'holding' | 'sliding' | 'done';
  judgment?: Judgment;
  delta?: number;
  startDelta?: number;
  hitTime?: number;
  heldBy?: number | null;
  arrivedAt?: number;
  scoreAwarded?: number;
}

/* ----- Cosmetics & progression ----- */

export type CosmeticCategory = 'skin' | 'trail' | 'ring' | 'impact' | 'particle' | 'theme' | 'background' | 'badge';
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary';

export type UnlockRule =
  | { type: 'default' }
  | { type: 'coins'; price: number }
  | { type: 'achievement'; achievementId: string }
  | { type: 'badge' };

export interface CosmeticItem {
  id: string;
  category: CosmeticCategory;
  name: string;
  /** Optional English display name when it differs from the French one. */
  nameEn?: string;
  desc: LocalizedText;
  rarity: Rarity;
  asset?: string;
  assets?: string[];
  colors?: string[];
  unlock: UnlockRule;
  price?: number;
}

export interface EquippedCosmetics {
  skin: string;
  trail: string;
  ring: string;
  impact: string;
  particle: string;
  theme: string;
  /** 'auto' = use the song environment; otherwise a background cosmetic id. */
  background: string;
}

export interface Settings {
  musicVolume: number;
  sfxVolume: number;
  offsetMs: number;
  visualIntensity: 'full' | 'balanced' | 'low';
  quality: 'high' | 'medium' | 'low';
  language: Language;
  largeTargets: boolean;
  reduceMotion: boolean;
}

export interface SongRecord {
  songId: string;
  difficulty: string;
  bestScore: number;
  maxScore: number;
  bestAccuracy: number;
  bestCombo: number;
  bestRank: Rank;
  clears: number;
  fullCombo: boolean;
  allPerfect: boolean;
  lastPlayedAt: number;
}

export type DailyMetric =
  | 'plays'
  | 'perfects'
  | 'scoreOne'
  | 'comboOne'
  | 'noMiss'
  | 'normalPlusPlays'
  | 'specialHits'
  | 'accuracyOne';

export interface DailyObjectiveDef {
  id: string;
  metric: DailyMetric;
  target: number;
  reward: number;
  title: LocalizedText;
  desc: LocalizedText;
}

export interface DailyProgress {
  defId: string;
  progress: number;
  claimed: boolean;
}

export interface DailyState {
  date: string;
  items: DailyProgress[];
}

export type DailyChallengeGoal = 'noMiss' | 'accuracy' | 'rank' | 'score';
export type DailyChallengeDifficulty = 'easy' | 'normal' | 'hard';

export interface DailyChallengeDef {
  date: string;
  songId: string;
  difficulty: DailyChallengeDifficulty;
  goal: DailyChallengeGoal;
}

export interface DailyChallengeEntry {
  date: string;
  success: boolean;
}

export type AchievementMetric =
  | 'clears'
  | 'tutorialDone'
  | 'bestCombo'
  | 'fullComboCount'
  | 'perfectTotal'
  | 'rankSongs'
  | 'hardClears'
  | 'rankS4'
  | 'sssCount'
  | 'environmentsPlayed'
  | 'ownedCosmetics'
  | 'expertClears';

export interface AchievementDef {
  id: string;
  metric: AchievementMetric;
  target: number;
  reward: number;
  title: LocalizedText;
  desc: LocalizedText;
  badge?: string;
  unlocks?: string[];
  rankAtLeast?: Rank;
  difficultyFilter?: string;
}

export interface AchievementProgress {
  progress: number;
  claimed: boolean;
}

export interface PlayerSave {
  version: number;
  name: string;
  xp: number;
  coins: number;
  tutorialDone: boolean;
  totalPlays: number;
  totalTimeSec: number;
  totalScore: number;
  totalNotes: number;
  totalPerfect: number;
  totalGreat: number;
  totalGood: number;
  totalMiss: number;
  bestCombo: number;
  coinsEarned: number;
  owned: string[];
  equipped: EquippedCosmetics;
  records: Record<string, SongRecord>;
  environmentsPlayed: string[];
  achievements: Record<string, AchievementProgress>;
  daily: DailyState;
  dailyChallengeHistory: DailyChallengeEntry[];
  lastSongId?: string;
  lastDifficulty?: string;
  createdAt: number;
  updatedAt: number;
}

export interface JudgmentCounts {
  perfect: number;
  great: number;
  good: number;
  miss: number;
}

export interface PlayResult {
  songId: string;
  difficulty: string;
  level: number;
  score: number;
  maxScore: number;
  accuracy: number;
  maxCombo: number;
  counts: JudgmentCounts;
  totalNotes: number;
  rank: Rank;
  fullCombo: boolean;
  allPerfect: boolean;
  specialHits: number;
  isTutorial: boolean;
  finished: boolean;
}

export interface RewardSummary {
  baseCoins: number;
  firstClearBonus: number;
  fullComboBonus: number;
  allPerfectBonus: number;
  recordBonus: number;
  totalCoins: number;
  xpGained: number;
  levelBefore: number;
  levelAfter: number;
  xpBefore: number;
  xpAfter: number;
  newRecord: boolean;
  firstClear: boolean;
  unlocked: string[];
  completedAchievements: string[];
}

export type ScreenName =
  | 'loading'
  | 'home'
  | 'songs'
  | 'game'
  | 'result'
  | 'collection'
  | 'challenges'
  | 'profile'
  | 'settings';
