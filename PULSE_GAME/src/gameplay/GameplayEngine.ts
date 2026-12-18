import type { Judgment, RuntimeNote } from '../core/types';
import type { ParsedChart } from './ChartRuntime';
import { ScoreSystem, type ScoreSnapshot } from './ScoreSystem';

/** Timing windows in seconds. Deterministic and shared by input + UI hints. */
export const TIMING = {
  perfect: 0.048,
  great: 0.095,
  good: 0.14,
  /** Extra grace to reach the target pad of a slide after its end time. */
  slideGrace: 0.24,
  /** A hold released this early still counts as completed. */
  holdReleaseGrace: 0.14,
} as const;

export function judgeDelta(delta: number): Judgment {
  const a = Math.abs(delta);
  if (a <= TIMING.perfect) return 'perfect';
  if (a <= TIMING.great) return 'great';
  if (a <= TIMING.good) return 'good';
  return 'miss';
}

export interface JudgeEvent {
  note: RuntimeNote;
  judgment: Judgment;
  delta: number | null;
  gain: number;
  combo: number;
  maxCombo: number;
}

export interface GameplayCallbacks {
  onJudge?: (e: JudgeEvent) => void;
  onHoldStart?: (note: RuntimeNote, time: number) => void;
  onSlideStart?: (note: RuntimeNote, time: number) => void;
  onEmptyPress?: (pad: number, time: number) => void;
  onComboBreak?: (comboBefore: number) => void;
}

export interface PressResult {
  hit: boolean;
  kind?: 'hit' | 'start' | 'slideComplete' | 'miss';
  note?: RuntimeNote;
}

/**
 * Pure gameplay state machine. It is driven by an external clock (audio time)
 * and by pointer/pad events, with no dependency on DOM, audio or rendering.
 */
export class GameplayEngine {
  readonly notes: RuntimeNote[];
  readonly score: ScoreSystem;
  readonly tutorialSteps: ParsedChart['tutorialSteps'];
  readonly totalNotes: number;
  currentTime = -Infinity;
  private cb: GameplayCallbacks;

  constructor(parsed: ParsedChart, callbacks: GameplayCallbacks = {}) {
    this.notes = parsed.notes;
    this.score = new ScoreSystem(parsed.totalNotes, parsed.specialNotes);
    this.tutorialSteps = parsed.tutorialSteps;
    this.totalNotes = parsed.totalNotes;
    this.cb = callbacks;
  }

  private finalize(note: RuntimeNote, judgment: Judgment, time: number, delta: number | null): number {
    if (note.state === 'done') return 0;
    const wasCombo = this.score.combo;
    note.state = 'done';
    note.judgment = judgment;
    note.delta = delta ?? undefined;
    note.hitTime = time;
    const gain = this.score.register(judgment, note.type === 'special');
    note.scoreAwarded = gain;
    if (judgment === 'miss' && wasCombo > 0) this.cb.onComboBreak?.(wasCombo);
    this.cb.onJudge?.({
      note,
      judgment,
      delta,
      gain,
      combo: this.score.combo,
      maxCombo: this.score.maxCombo,
    });
    return gain;
  }

  private findCandidate(pad: number, time: number): RuntimeNote | null {
    let best: RuntimeNote | null = null;
    let bestAbs = Infinity;
    for (const n of this.notes) {
      if (n.state !== 'pending' || n.pad !== pad) continue;
      const d = Math.abs(time - n.time);
      if (d > TIMING.good) continue;
      if (d < bestAbs - 1e-9 || (Math.abs(d - bestAbs) <= 1e-9 && best && n.time < best.time)) {
        best = n;
        bestAbs = d;
      }
    }
    return best;
  }

  /** Complete an active slide whose target is this pad (used by keyboard input). */
  private completeSlideAtPad(pad: number, time: number, pointerId: number): RuntimeNote | null {
    for (const n of this.notes) {
      if (n.state !== 'sliding' || n.to !== pad) continue;
      if (time > (n.end ?? 0) + TIMING.slideGrace) return null;
      n.arrivedAt = time;
      n.heldBy = pointerId;
      const d = n.startDelta ?? 0;
      this.finalize(n, judgeDelta(d), time, d);
      return n;
    }
    return null;
  }

  /** A finger/key lands on a pad. pointerId identifies the touch or key. */
  pressPad(pad: number, time: number, pointerId: number): PressResult {
    if (pad < 0 || pad > 3) return { hit: false };
    // Reaching the target pad of an active slide also completes it.
    const arrived = this.completeSlideAtPad(pad, time, pointerId);
    if (arrived) return { hit: true, kind: 'slideComplete', note: arrived };
    const note = this.findCandidate(pad, time);
    if (!note) {
      // A tap on a still-held pad is harmless; an early tap is ignored.
      this.cb.onEmptyPress?.(pad, time);
      return { hit: false };
    }
    const delta = time - note.time;
    const judgment = judgeDelta(delta);
    if (note.type === 'hold') {
      note.state = 'holding';
      note.heldBy = pointerId;
      note.startDelta = delta;
      note.hitTime = time;
      this.cb.onHoldStart?.(note, time);
      return { hit: true, kind: 'start', note };
    }
    if (note.type === 'slide') {
      note.state = 'sliding';
      note.heldBy = pointerId;
      note.startDelta = delta;
      note.hitTime = time;
      this.cb.onSlideStart?.(note, time);
      return { hit: true, kind: 'start', note };
    }
    this.finalize(note, judgment, time, delta);
    return { hit: true, kind: 'hit', note };
  }

  /** A finger/key leaves the pad it was pressing. */
  releasePad(_pad: number, time: number, pointerId: number): PressResult {
    for (const n of this.notes) {
      if (n.heldBy !== pointerId) continue;
      if (n.state === 'holding') {
        const d = n.startDelta ?? 0;
        if (time >= (n.end ?? 0) - TIMING.holdReleaseGrace) {
          this.finalize(n, judgeDelta(d), time, d);
          return { hit: true, kind: 'hit', note: n };
        }
        this.finalize(n, 'miss', time, null);
        return { hit: false, kind: 'miss', note: n };
      }
      if (n.state === 'sliding') {
        // Lifting before reaching the target breaks the slide (arrival finalizes it as done).
        this.finalize(n, 'miss', time, null);
        return { hit: false, kind: 'miss', note: n };
      }
    }
    return { hit: false };
  }

  /**
   * The pointer that owns a hold/slide moved to another pad (touch drag).
   * Intermediate pads during a slide are accepted; reaching `to` completes it.
   */
  movePointer(pointerId: number, newPad: number, time: number): PressResult {
    for (const n of this.notes) {
      if (n.heldBy !== pointerId) continue;
      if (n.state === 'holding') {
        if (newPad !== n.pad) {
          this.finalize(n, 'miss', time, null);
          return { hit: false, kind: 'miss', note: n };
        }
        return { hit: true, kind: 'start', note: n };
      }
      if (n.state === 'sliding') {
        if (newPad === n.to) {
          if (time > (n.end ?? 0) + TIMING.slideGrace) {
            this.finalize(n, 'miss', time, null);
            return { hit: false, kind: 'miss', note: n };
          }
          n.arrivedAt = time;
          const d = n.startDelta ?? 0;
          this.finalize(n, judgeDelta(d), time, d);
          return { hit: true, kind: 'slideComplete', note: n };
        }
        // Still on the way: no failure while the slide is active.
        return { hit: true, kind: 'start', note: n };
      }
    }
    return { hit: false };
  }

  /** Advance the state machine to the given chart time (seconds). */
  update(time: number): void {
    this.currentTime = time;
    for (const n of this.notes) {
      if (n.state === 'pending') {
        if (time > n.time + TIMING.good) {
          this.finalize(n, 'miss', time, null);
        }
      } else if (n.state === 'holding') {
        if (time >= (n.end ?? 0)) {
          const d = n.startDelta ?? 0;
          this.finalize(n, judgeDelta(d), time, d);
        }
      } else if (n.state === 'sliding') {
        if (time > (n.end ?? 0) + TIMING.slideGrace) {
          this.finalize(n, 'miss', time, null);
        }
      }
    }
  }

  /** Currently active holds/slides (useful for rendering and tests). */
  activeNotes(): RuntimeNote[] {
    return this.notes.filter((n) => n.state === 'holding' || n.state === 'sliding');
  }

  get allJudged(): boolean {
    return this.score.judgedCount >= this.totalNotes;
  }

  snapshot(): ScoreSnapshot {
    return this.score.snapshot();
  }
}

export function noteJudgedCount(notes: RuntimeNote[]): number {
  return notes.filter((n) => n.state === 'done').length;
}
