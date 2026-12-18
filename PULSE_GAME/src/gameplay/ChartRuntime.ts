import type { ChartFile, RuntimeNote, SourceNoteType, TutorialStep } from '../core/types';

export const PAD_COUNT = 4;

export interface ParsedChart {
  source: ChartFile;
  notes: RuntimeNote[];
  totalNotes: number;
  specialNotes: number;
  counts: Record<SourceNoteType, number>;
  tutorialSteps: TutorialStep[];
}

export function countJudgedNotes(chart: Pick<ChartFile, 'notes'>): number {
  let n = 0;
  for (const note of chart.notes) n += note.type === 'double' ? 2 : 1;
  return n;
}

/**
 * Validate a chart and expand source notes into runtime notes.
 * A `double` source note becomes two linked tap notes (one per pad).
 */
export function parseChart(raw: ChartFile): ParsedChart {
  if (!raw || !Array.isArray(raw.notes)) throw new Error('Chart invalide');
  const notes: RuntimeNote[] = [];
  const counts: Record<SourceNoteType, number> = { tap: 0, hold: 0, slide: 0, double: 0, special: 0 };
  let specialNotes = 0;
  for (const src of raw.notes) {
    if (!(src.type in counts)) throw new Error(`Type de note inconnu: ${String(src.type)}`);
    counts[src.type]++;
    if (src.type === 'double') {
      const pads = src.pads;
      if (!pads || pads.length !== 2 || pads[0] === pads[1]) throw new Error(`Double invalide: ${src.id}`);
      for (const part of [0, 1] as const) {
        notes.push({
          id: `${src.id}${part === 0 ? 'a' : 'b'}`,
          sourceId: src.id,
          type: 'tap',
          time: src.time,
          pad: pads[part],
          linkedId: src.id,
          part,
          state: 'pending',
          heldBy: null,
        });
      }
    } else {
      if (typeof src.pad !== 'number' || src.pad < 0 || src.pad >= PAD_COUNT) {
        throw new Error(`Pad invalide: ${src.id}`);
      }
      if (src.type === 'special') specialNotes++;
      notes.push({
        id: src.id,
        sourceId: src.id,
        type: src.type,
        time: src.time,
        end: src.end,
        pad: src.pad,
        to: src.to,
        state: 'pending',
        heldBy: null,
      });
    }
  }
  notes.sort((a, b) => (a.time !== b.time ? a.time - b.time : a.pad - b.pad || a.id.localeCompare(b.id)));
  return {
    source: raw,
    notes,
    totalNotes: notes.length,
    specialNotes,
    counts,
    tutorialSteps: Array.isArray(raw.tutorialSteps) ? raw.tutorialSteps : [],
  };
}
