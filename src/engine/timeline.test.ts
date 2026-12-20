import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import {
  annotateTimelineNode,
  createInitialTimeline,
  deleteTimelineNode,
  deriveBoardAt,
  insertActionAtPlayhead,
  isTimelineSolved,
  scrubPlayhead,
  updateDotNode,
  updateRunNode,
} from './timeline';

describe('Editable timeline state engine', () => {
  const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!; // Diagonal: Blk(2,2) · W→ · W↓

  it('rewinds paper cleanly when scrubbing playhead back and forth', () => {
    let tl = createInitialTimeline();
    tl = insertActionAtPlayhead(tl, { type: 'dot', ink: 'K', x: 2, y: 2 }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'E' }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'S' }).next;

    expect(tl.nodes.length).toBe(3);
    expect(tl.playhead).toBe(3);
    expect(isTimelineSolved(lvl51, tl)).toBe(true);

    // Scrub back 2 steps -> spots un-separate back to the single unwashed Black dot at (2,2)
    const rewound = scrubPlayhead(tl, 1);
    expect(rewound.playhead).toBe(1);
    const b1 = deriveBoardAt(lvl51, rewound.nodes, rewound.playhead);
    expect(b1.cells[2 * 9 + 2]).toEqual({ B: 1, P: 1, Y: 1 });
    expect(b1.cells[3 * 9 + 3]).toEqual({ B: 0, P: 0, Y: 0 });

    // Scrub to 0 -> blank sheet
    const blank = scrubPlayhead(tl, 0);
    const b0 = deriveBoardAt(lvl51, blank.nodes, blank.playhead);
    expect(b0.cells[2 * 9 + 2]).toEqual({ B: 0, P: 0, Y: 0 });
  });

  it('re-simulates all later washes when editing an earlier drop cell or ink', () => {
    // Start with a wrong drop at (1,2) followed by two washes W→, W↓
    let tl = createInitialTimeline();
    tl = insertActionAtPlayhead(tl, { type: 'dot', ink: 'G', x: 1, y: 2 }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'E' }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'S' }).next;
    expect(isTimelineSolved(lvl51, tl)).toBe(false);

    // Jump back two moves and change step #1's cell to (2,2) and ink to Black
    const moved = updateDotNode(tl, 0, { x: 2, y: 2 }, true);
    expect(moved.reSimulatedCount).toBe(2);
    expect(moved.next.playhead).toBe(3);
    expect(isTimelineSolved(lvl51, moved.next)).toBe(false); // still Green

    const swapped = updateDotNode(moved.next, 0, { ink: 'K' }, true);
    expect(swapped.reSimulatedCount).toBe(2);
    expect(isTimelineSolved(lvl51, swapped.next)).toBe(true);
    const finalBoard = deriveBoardAt(lvl51, swapped.next.nodes, swapped.next.playhead);
    expect(finalBoard.cells[3 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(finalBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(finalBoard.cells[5 * 9 + 5]).toEqual({ B: 0, P: 0, Y: 1 });
  });

  it('supports editing washes, mid-program insertion, deletion, and non-gameplay annotations', () => {
    const lvl61 = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!; // Blk(1,2) · W→ · Blk(6,2) · W↓
    let tl = createInitialTimeline();
    tl = insertActionAtPlayhead(tl, { type: 'dot', ink: 'K', x: 1, y: 2 }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'E' }).next;
    tl = insertActionAtPlayhead(tl, { type: 'run', solvent: 'water', dir: 'N' }).next; // wrong dir & missing late dot

    // Scrub between W→ and W↑ and insert late Black at (6,2)
    tl = scrubPlayhead(tl, 2);
    const ins = insertActionAtPlayhead(tl, { type: 'dot', ink: 'K', x: 6, y: 2 }, true);
    expect(ins.insertedIndex).toBe(2);
    expect(ins.reSimulatedCount).toBe(1);
    tl = ins.next;

    // Fix the final wash direction from N to S in-place
    const fixed = updateRunNode(tl, 3, { dir: 'S' }, true);
    tl = fixed.next;
    expect(isTimelineSolved(lvl61, tl)).toBe(true);

    // Annotate node #3 without affecting solve or move count
    tl = annotateTimelineNode(tl, 2, 'Late drop after right wash');
    expect(tl.nodes[2].note).toBe('Late drop after right wash');
    expect(tl.nodes.length).toBe(4);
    expect(isTimelineSolved(lvl61, tl)).toBe(true);

    // Delete node #3 -> no longer solved, remaining wash still re-simulates cleanly
    const del = deleteTimelineNode(tl, 2);
    expect(del.next.nodes.length).toBe(3);
    expect(isTimelineSolved(lvl61, del.next)).toBe(false);
  });
});
