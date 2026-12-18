import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { ChartFile, SourceNote } from '../src/core/types';
import { countJudgedNotes, parseChart, type ParsedChart } from '../src/gameplay/ChartRuntime';
import {
  GameplayEngine,
  TIMING,
  judgeDelta,
} from '../src/gameplay/GameplayEngine';
import {
  BASE_SCORE,
  ScoreSystem,
  SPECIAL_BONUS,
  computeMaxScore,
  multiplierForCombo,
  rankAtLeast,
  rankForAccuracy,
} from '../src/gameplay/ScoreSystem';

function makeChart(notes: SourceNote[], extra: Partial<ChartFile> = {}): ParsedChart {
  return parseChart({
    version: 1,
    songId: 'test',
    difficulty: 'normal',
    level: 1,
    bpm: 120,
    duration: 30,
    offset: 0,
    approachTime: 2.3,
    sections: [],
    noteCount: countJudgedNotes({ notes }),
    counts: { tap: 0, hold: 0, slide: 0, double: 0, special: 0 },
    notes,
    ...extra,
  });
}

describe('ScoreSystem', () => {
  it('uses documented combo multipliers', () => {
    expect(multiplierForCombo(0)).toBe(1);
    expect(multiplierForCombo(9)).toBe(1);
    expect(multiplierForCombo(10)).toBe(2);
    expect(multiplierForCombo(24)).toBe(2);
    expect(multiplierForCombo(25)).toBe(3);
    expect(multiplierForCombo(49)).toBe(3);
    expect(multiplierForCombo(50)).toBe(4);
    expect(multiplierForCombo(99)).toBe(4);
    expect(multiplierForCombo(100)).toBe(5);
    expect(multiplierForCombo(500)).toBe(5);
  });

  it('maps accuracy to ranks from C to SSS', () => {
    expect(rankForAccuracy(0)).toBe('C');
    expect(rankForAccuracy(71.99)).toBe('C');
    expect(rankForAccuracy(72)).toBe('B');
    expect(rankForAccuracy(82)).toBe('A');
    expect(rankForAccuracy(90)).toBe('S');
    expect(rankForAccuracy(95)).toBe('SS');
    expect(rankForAccuracy(98)).toBe('SSS');
    expect(rankForAccuracy(100)).toBe('SSS');
    expect(rankAtLeast('SSS', 'S')).toBe(true);
    expect(rankAtLeast('A', 'S')).toBe(false);
  });

  it('computes the deterministic maximum score with multipliers and special bonus', () => {
    const max = computeMaxScore(12, 1);
    // 9 notes at x1, 3 notes at x2 (combo 10..12), plus one special bonus.
    expect(max).toBe(9 * 1000 + 3 * 2000 + SPECIAL_BONUS);
    expect(computeMaxScore(0, 0)).toBe(0);
  });

  it('scores a PERFECT sequence to exactly the maximum', () => {
    const sys = new ScoreSystem(12, 1);
    for (let i = 0; i < 12; i++) sys.register('perfect', i === 5);
    const snap = sys.snapshot();
    expect(snap.score).toBe(sys.maxScore);
    expect(snap.combo).toBe(12);
    expect(snap.maxCombo).toBe(12);
    expect(snap.maxMultiplier).toBe(2);
    expect(snap.accuracyFinal).toBe(100);
    expect(snap.rank).toBe('SSS');
    expect(snap.fullCombo).toBe(true);
    expect(snap.allPerfect).toBe(true);
    expect(sys.specialHits).toBe(1);
  });

  it('breaks combo on MISS and uses weighted accuracy', () => {
    const sys = new ScoreSystem(4, 0);
    expect(sys.register('perfect')).toBe(BASE_SCORE.perfect);
    expect(sys.register('great')).toBe(BASE_SCORE.great);
    sys.register('miss');
    expect(sys.combo).toBe(0);
    expect(sys.maxCombo).toBe(2);
    sys.register('good');
    const snap = sys.snapshot();
    expect(snap.counts).toEqual({ perfect: 1, great: 1, good: 1, miss: 1 });
    // (1 + 0.8 + 0.5 + 0) / 4 = 57.5%
    expect(snap.accuracyFinal).toBeCloseTo(57.5, 6);
    expect(snap.accuracyLive).toBeCloseTo(57.5, 6);
    expect(snap.rank).toBe('C');
    expect(snap.fullCombo).toBe(false);
    expect(snap.allPerfect).toBe(false);
    expect(snap.judgedCount).toBe(4);
    expect(snap.progress).toBe(1);
  });

  it('is deterministic: same inputs give the same snapshot', () => {
    const run = () => {
      const sys = new ScoreSystem(30, 2);
      const seq: ('perfect' | 'great' | 'good' | 'miss')[] = ['perfect', 'perfect', 'great', 'good', 'perfect', 'miss', 'perfect', 'perfect'];
      seq.forEach((j, i) => sys.register(j, i % 4 === 0));
      return sys.snapshot();
    };
    expect(run()).toEqual(run());
  });
});

describe('judgeDelta timing windows', () => {
  it('respects PERFECT / GREAT / GOOD / MISS boundaries', () => {
    expect(judgeDelta(0)).toBe('perfect');
    expect(judgeDelta(TIMING.perfect)).toBe('perfect');
    expect(judgeDelta(-TIMING.perfect)).toBe('perfect');
    expect(judgeDelta(TIMING.perfect + 0.001)).toBe('great');
    expect(judgeDelta(TIMING.great)).toBe('great');
    expect(judgeDelta(TIMING.great + 0.001)).toBe('good');
    expect(judgeDelta(TIMING.good)).toBe('good');
    expect(judgeDelta(TIMING.good + 0.001)).toBe('miss');
    expect(judgeDelta(-0.5)).toBe('miss');
  });
});

describe('ChartRuntime', () => {
  it('expands DOUBLE notes into two linked runtime taps and sorts notes', () => {
    const parsed = makeChart([
      { id: 'b', type: 'double', time: 2, pads: [3, 0] },
      { id: 'a', type: 'tap', time: 1, pad: 1 },
      { id: 'c', type: 'special', time: 3, pad: 2 },
    ]);
    expect(parsed.totalNotes).toBe(4);
    expect(parsed.specialNotes).toBe(1);
    expect(parsed.counts).toEqual({ tap: 1, hold: 0, slide: 0, double: 1, special: 1 });
    const order = parsed.notes.map((n) => [n.id, n.time, n.pad]);
    // Same-time notes are ordered by pad, then id.
    expect(order).toEqual([
      ['a', 1, 1],
      ['bb', 2, 0],
      ['ba', 2, 3],
      ['c', 3, 2],
    ]);
    expect(parsed.notes[1].linkedId).toBe('b');
    expect(parsed.notes[2].linkedId).toBe('b');
    expect(parsed.notes[1].part).toBe(1);
    expect(parsed.notes[2].part).toBe(0);
  });

  it('rejects invalid charts', () => {
    expect(() => makeChart([{ id: 'x', type: 'tap', time: 1, pad: 5 }])).toThrow();
    expect(() => makeChart([{ id: 'x', type: 'double', time: 1, pads: [1, 1] }])).toThrow();
    expect(() => makeChart([{ id: 'x', type: 'bogus' as unknown as 'tap', time: 1, pad: 1 }])).toThrow();
  });
});

describe('GameplayEngine', () => {
  it('judges a TAP with its timing delta and ignores empty presses', () => {
    const engine = new GameplayEngine(makeChart([{ id: 't1', type: 'tap', time: 1, pad: 0 }]));
    const early = engine.pressPad(0, 0.5, 1);
    expect(early.hit).toBe(false);
    expect(engine.snapshot().judgedCount).toBe(0);
    const res = engine.pressPad(0, 1.02, 1);
    expect(res.hit).toBe(true);
    expect(res.kind).toBe('hit');
    expect(res.note?.judgment).toBe('perfect');
    expect(res.note?.delta).toBeCloseTo(0.02, 6);
    const snap = engine.snapshot();
    expect(snap.score).toBe(1000);
    expect(snap.combo).toBe(1);
    expect(snap.judgedCount).toBe(1);
  });

  it('auto-misses notes that pass the GOOD window', () => {
    const engine = new GameplayEngine(makeChart([{ id: 't1', type: 'tap', time: 1, pad: 2 }]));
    engine.update(1);
    expect(engine.snapshot().judgedCount).toBe(0);
    engine.update(1 + TIMING.good + 0.001);
    const snap = engine.snapshot();
    expect(snap.counts.miss).toBe(1);
    expect(snap.combo).toBe(0);
    expect(snap.accuracyFinal).toBe(0);
    expect(engine.allJudged).toBe(true);
    // Late press after the miss must not score.
    expect(engine.pressPad(2, 1.15, 1).hit).toBe(false);
    expect(snap.score).toBe(0);
  });

  it('completes a HOLD when the finger stays until the end', () => {
    const engine = new GameplayEngine(makeChart([{ id: 'h1', type: 'hold', time: 2, end: 3, pad: 1 }]));
    const start = engine.pressPad(1, 2.01, 7);
    expect(start.kind).toBe('start');
    expect(engine.notes[0].state).toBe('holding');
    expect(engine.snapshot().judgedCount).toBe(0);
    engine.update(2.5);
    expect(engine.activeNotes()).toHaveLength(1);
    engine.update(3);
    expect(engine.notes[0].judgment).toBe('perfect');
    expect(engine.snapshot().combo).toBe(1);
    // Releasing afterwards must not double-judge or break the combo.
    engine.releasePad(1, 3.05, 7);
    expect(engine.snapshot().judgedCount).toBe(1);
    expect(engine.snapshot().counts.perfect).toBe(1);
  });

  it('fails a HOLD released early, but accepts the release grace window', () => {
    const early = new GameplayEngine(makeChart([{ id: 'h1', type: 'hold', time: 2, end: 3, pad: 1 }]));
    early.pressPad(1, 2, 1);
    const res = early.releasePad(1, 2.5, 1);
    expect(res.kind).toBe('miss');
    expect(early.snapshot().counts.miss).toBe(1);

    const grace = new GameplayEngine(makeChart([{ id: 'h1', type: 'hold', time: 2, end: 3, pad: 1 }]));
    grace.pressPad(1, 2.02, 1);
    grace.releasePad(1, 3 - TIMING.holdReleaseGrace + 0.01, 1);
    expect(grace.notes[0].judgment).toBe('perfect');
    expect(grace.snapshot().combo).toBe(1);
  });

  it('fails a HOLD if the finger slides to another pad', () => {
    const engine = new GameplayEngine(makeChart([{ id: 'h1', type: 'hold', time: 2, end: 3, pad: 1 }]));
    engine.pressPad(1, 2, 1);
    const res = engine.movePointer(1, 2, 2.4);
    expect(res.kind).toBe('miss');
    expect(engine.snapshot().counts.miss).toBe(1);
  });

  it('completes a SLIDE by dragging the same finger to the target pad', () => {
    const engine = new GameplayEngine(makeChart([{ id: 's1', type: 'slide', time: 4, end: 4.4, pad: 0, to: 2 }]));
    expect(engine.pressPad(0, 4.02, 8).kind).toBe('start');
    expect(engine.notes[0].state).toBe('sliding');
    expect(engine.movePointer(8, 1, 4.1).hit).toBe(true);
    expect(engine.notes[0].state).toBe('sliding');
    const done = engine.movePointer(8, 2, 4.2);
    expect(done.kind).toBe('slideComplete');
    // Judgment is based on the slide start timing.
    expect(engine.notes[0].judgment).toBe('perfect');
    engine.update(5);
    expect(engine.snapshot().judgedCount).toBe(1);
    expect(engine.snapshot().counts.perfect).toBe(1);
  });

  it('completes a SLIDE when another finger lands on the target pad (keyboard flow)', () => {
    const engine = new GameplayEngine(makeChart([{ id: 's1', type: 'slide', time: 4, end: 4.4, pad: 3, to: 1 }]));
    engine.pressPad(3, 4.0, 8);
    const done = engine.pressPad(1, 4.25, 9);
    expect(done.kind).toBe('slideComplete');
    expect(engine.snapshot().combo).toBe(1);
    expect(engine.snapshot().score).toBe(1000);
  });

  it('misses a SLIDE that never reaches its target or is lifted early', () => {
    const timeout = new GameplayEngine(makeChart([{ id: 's1', type: 'slide', time: 4, end: 4.4, pad: 0, to: 2 }]));
    timeout.pressPad(0, 4, 1);
    timeout.update(4.4 + TIMING.slideGrace);
    expect(timeout.snapshot().counts.miss).toBe(0);
    timeout.update(4.4 + TIMING.slideGrace + 0.001);
    expect(timeout.snapshot().counts.miss).toBe(1);

    const lifted = new GameplayEngine(makeChart([{ id: 's1', type: 'slide', time: 4, end: 4.4, pad: 0, to: 2 }]));
    lifted.pressPad(0, 4, 1);
    expect(lifted.releasePad(0, 4.1, 1).kind).toBe('miss');
    expect(lifted.snapshot().counts.miss).toBe(1);
  });

  it('handles a DOUBLE with two simultaneous fingers', () => {
    const engine = new GameplayEngine(makeChart([{ id: 'd1', type: 'double', time: 5, pads: [0, 2] }]));
    expect(engine.totalNotes).toBe(2);
    const a = engine.pressPad(0, 5.01, 11);
    const b = engine.pressPad(2, 5.02, 12);
    expect(a.hit && b.hit).toBe(true);
    const snap = engine.snapshot();
    expect(snap.judgedCount).toBe(2);
    expect(snap.combo).toBe(2);
    expect(snap.counts.perfect).toBe(2);
    expect(snap.score).toBe(2000);
    expect(snap.allPerfect).toBe(true);
  });

  it('awards the SPECIAL bonus and counts special hits', () => {
    const engine = new GameplayEngine(makeChart([{ id: 'sp', type: 'special', time: 6, pad: 1 }]));
    const res = engine.pressPad(1, 6.01, 3);
    expect(res.note?.type).toBe('special');
    expect(res.note?.scoreAwarded).toBe(BASE_SCORE.perfect + SPECIAL_BONUS);
    expect(engine.score.specialHits).toBe(1);
    expect(engine.snapshot().score).toBe(engine.score.maxScore);
  });

  it('turns a HOLD released during pause into a MISS (no auto-complete exploit)', () => {
    const engine = new GameplayEngine(makeChart([{ id: 'h1', type: 'hold', time: 2, end: 3.2, pad: 1 }]));
    engine.update(2.01);
    expect(engine.pressPad(1, 2.01, 7).kind).toBe('start');
    engine.update(2.2);
    // What the game does when pausing: InputManager.releaseAll() releases every held pointer.
    engine.releasePad(1, 2.2, 7);
    expect(engine.notes[0].judgment).toBe('miss');
    // Even once the original hold end time has passed, nothing turns it back into a success.
    engine.update(3.3);
    const snap = engine.snapshot();
    expect(snap.counts.perfect).toBe(0);
    expect(snap.counts.miss).toBe(1);
    expect(snap.score).toBe(0);
    expect(snap.combo).toBe(0);
  });

  it('notifies combo breaks and judge events', () => {
    const combos: number[] = [];
    const judged: string[] = [];
    const engine = new GameplayEngine(makeChart([
      { id: 't1', type: 'tap', time: 1, pad: 0 },
      { id: 't2', type: 'tap', time: 2, pad: 1 },
    ]), {
      onComboBreak: (c) => combos.push(c),
      onJudge: (e) => judged.push(`${e.judgment}:${e.combo}`),
    });
    engine.pressPad(0, 1, 1);
    engine.update(2.2);
    expect(judged).toEqual(['perfect:1', 'miss:0']);
    expect(combos).toEqual([1]);
  });

  it('plays every shipped chart perfectly with the deterministic autoplayer', () => {
    const contentDir = path.resolve(process.cwd(), 'public/content');
    const catalog = JSON.parse(fs.readFileSync(path.join(contentDir, 'songs.json'), 'utf8')) as {
      songs: { charts: Record<string, { file: string }> }[];
      tutorial: { chart: string };
    };
    const files = [catalog.tutorial.chart, ...catalog.songs.flatMap((s) => Object.values(s.charts).map((c) => c.file))];
    expect(files.length).toBe(25);
    for (const rel of files) {
      const chart = JSON.parse(fs.readFileSync(path.join(contentDir, rel), 'utf8')) as ChartFile;
      const parsed = parseChart(chart);
      const engine = new GameplayEngine(parsed);
      const events: { t: number; kind: 'press' | 'move'; pad: number; pid: number }[] = [];
      let pid = 500;
      for (const n of parsed.notes) {
        const myPid = pid++;
        events.push({ t: n.time, kind: 'press', pad: n.pad, pid: myPid });
        if (n.type === 'slide' && n.to !== undefined) {
          events.push({ t: n.time + 0.15, kind: 'move', pad: n.to, pid: myPid });
        }
      }
      events.sort((a, b) => a.t - b.t);
      for (const ev of events) {
        engine.update(ev.t);
        if (ev.kind === 'press') engine.pressPad(ev.pad, ev.t, ev.pid);
        else engine.movePointer(ev.pid, ev.pad, ev.t);
      }
      engine.update(parsed.source.duration + 1);
      const snap = engine.snapshot();
      expect(snap.judgedCount, `${rel} judged`).toBe(parsed.totalNotes);
      expect(snap.counts.perfect, `${rel} perfect`).toBe(parsed.totalNotes);
      expect(snap.score, `${rel} max score`).toBe(engine.score.maxScore);
      expect(snap.accuracyFinal, `${rel} accuracy`).toBe(100);
      expect(snap.rank, `${rel} rank`).toBe('SSS');
      expect(snap.fullCombo && snap.allPerfect, `${rel} fc/ap`).toBe(true);
    }
  });
});
