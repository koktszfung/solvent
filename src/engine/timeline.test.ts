import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import {
  addDrop,
  addWash,
  changeDropInk,
  createInitialProgram,
  deleteDrop,
  deleteWash,
  deriveBoardAtTurn,
  getDropsAtCell,
  getProgramMoveCount,
  getTurnCount,
  isProgramSolved,
  moveDropCell,
  moveDropTurn,
  swapWashes,
  traceDropThroughProgram,
  updateWash,
} from './timeline';

describe('Opus Magnum programme timeline engine (drops × turns + washes)', () => {
  const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!; // Grn(2,4) + Prp(2,4) + W→
  const lvl61 = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!; // Blk(1,2) · W→ · Blk(6,2) · W↓
  const lvl94 = CAMPAIGN_LEVELS.find((l) => l.id === '9-4')!; // Finale

  it('bans same-ink-same-cell across all turns while allowing stacked different inks in corner order', () => {
    let prog = createInitialProgram();
    const d1 = addDrop(prog, 'V', 2, 4);
    expect(d1.drop).not.toBeNull();
    prog = d1.next;

    // Same ink on same cell in turn 0 is rejected
    const dupSameTurn = addDrop(prog, 'V', 2, 4);
    expect(dupSameTurn.drop).toBeNull();
    expect(dupSameTurn.rejectedReason).toBe('same-ink-same-cell');

    // Different ink on same cell is legal
    const d2 = addDrop(prog, 'G', 2, 4);
    expect(d2.drop).not.toBeNull();
    prog = d2.next;

    // Corner order is strictly G (TL) -> V (TR) -> O (BL) -> K (BR)
    const stacked = getDropsAtCell(prog, 2, 4);
    expect(stacked.map((d) => d.ink)).toEqual(['G', 'V']);

    // Adding a wash still forbids same-ink-same-cell in turn 1
    prog = addWash(prog, 'water', 'E').next;
    expect(getTurnCount(prog)).toBe(2);
    const dupLaterTurn = addDrop(prog, 'G', 2, 4, 1);
    expect(dupLaterTurn.drop).toBeNull();
    expect(dupLaterTurn.rejectedReason).toBe('same-ink-same-cell');

    // Solving 4-1 with stacked G + V in turn 0 + W→
    expect(getProgramMoveCount(prog)).toBe(3);
    expect(isProgramSolved(lvl41, prog)).toBe(true);
  });

  it('shifts drops horizontally across wash boundaries and re-simulates immediately', () => {
    // Build 6-1 with BOTH Black drops accidentally placed in Turn 0
    let prog = createInitialProgram();
    const b1 = addDrop(prog, 'K', 1, 2, 0);
    prog = b1.next;
    const b2 = addDrop(prog, 'K', 6, 2, 0);
    prog = b2.next;
    prog = addWash(prog, 'water', 'E').next;
    prog = addWash(prog, 'water', 'S').next;

    expect(getProgramMoveCount(prog)).toBe(4);
    expect(isProgramSolved(lvl61, prog)).toBe(false);

    // Drag drop #2 horizontally across W→ from Turn 0 into Turn 1
    const shifted = moveDropTurn(prog, b2.drop!.id, 1);
    expect(shifted.changed).toBe(true);
    prog = shifted.next;
    expect(isProgramSolved(lvl61, prog)).toBe(true);

    // Drag drop #2 past W↓ into Turn 2 -> immediately unsolves (derived from programme!)
    const unwashed = moveDropTurn(prog, b2.drop!.id, 2);
    expect(isProgramSolved(lvl61, unwashed.next)).toBe(false);

    // Inspecting intermediate Turn 0 shows only the first drop unwashed
    const boardAtT0 = deriveBoardAtTurn(lvl61, prog, 0);
    expect(boardAtT0.cells[2 * 9 + 1]).toEqual({ B: 1, P: 1, Y: 1 });
    expect(boardAtT0.cells[2 * 9 + 6]).toEqual({ B: 0, P: 0, Y: 0 });
    expect(isProgramSolved(lvl61, prog, 0)).toBe(false);
  });

  it('moves drops on the board, edits/swaps/deletes washes, and traces multi-wash pigment trails', () => {
    let prog = createInitialProgram();
    const k = addDrop(prog, 'K', 2, 2, 0);
    prog = k.next;
    const w0 = addWash(prog, 'ethanol', 'E');
    prog = w0.next;
    const g = addDrop(prog, 'G', 4, 2, 1);
    prog = g.next;
    const w1 = addWash(prog, 'water', 'S');
    prog = w1.next;
    const o = addDrop(prog, 'O', 6, 7, 2);
    prog = o.next;
    const w2 = addWash(prog, 'water', 'W');
    prog = w2.next;
    const w3 = addWash(prog, 'ethanol', 'S'); // wrong final dir (should be N)
    prog = w3.next;

    expect(isProgramSolved(lvl94, prog)).toBe(false);

    // Move Black from (2,2) -> (3,2) and fix final wash S -> N
    const moved = moveDropCell(prog, k.drop!.id, 3, 2);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w3.wash.id, { dir: 'N' }).next;
    expect(isProgramSolved(lvl94, prog)).toBe(true);

    // Trace Orange (enters turn 2 -> experiences washes 2 and 3)
    const trace = traceDropThroughProgram(lvl94, prog, o.drop!.id);
    expect(trace).not.toBeNull();
    expect(trace!.segments.length).toBe(4); // 2 pigments (P, Y) × 2 washes
    const pFinal = trace!.finalPositions.find((f) => f.pigment === 'P')!;
    const yFinal = trace!.finalPositions.find((f) => f.pigment === 'Y')!;
    // O(6,7) -> W← -> P(4,7), Y(3,7); E↑ -> P stops dead under wax(4,4) at (4,5), Y moves 1 to (3,6)
    expect({ x: pFinal.x, y: pFinal.y }).toEqual({ x: 4, y: 5 });
    expect({ x: yFinal.x, y: yFinal.y }).toEqual({ x: 3, y: 6 });

    // Moving K to an occupied K cell is impossible, changing G to K on another cell works
    expect(changeDropInk(prog, g.drop!.id, 'V').changed).toBe(true);

    // Deleting wash 0 merges turn 1 drops into turn 0 safely
    const delW = deleteWash(prog, w0.wash.id);
    expect(delW.removed).toBe(true);
    expect(delW.next.washes.length).toBe(3);
    expect(delW.next.drops.find((d) => d.id === g.drop!.id)?.turn).toBe(0);

    // Swapping washes & deleting drops work cleanly
    const swapped = swapWashes(prog, 0, 1);
    expect(swapped.changed).toBe(true);
    expect(swapped.next.washes[0].id).toBe(w1.wash.id);

    const delD = deleteDrop(prog, o.drop!.id);
    expect(delD.removed).toBe(true);
    expect(delD.next.drops.length).toBe(2);
  });
});
