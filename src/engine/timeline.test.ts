import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import {
  addDrop,
  addWash,
  changeDropInk,
  computeOneStepPreview,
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
  shiftWashGate,
  swapWashes,
  traceDropThroughProgram,
  updateWash,
} from './timeline';

describe('Opus Magnum programme timeline engine (one-moment model, 1-step preview, draggable bar)', () => {
  const lvl21 = CAMPAIGN_LEVELS.find((l) => l.id === '2-1')!; // Double Dose: Grn(2,4) + Prp(2,4) + W→
  const lvl31 = CAMPAIGN_LEVELS.find((l) => l.id === '3-1')!; // Second Drop: Blk(1,2) · W→ · Blk(6,2) · W↓
  const lvl34 = CAMPAIGN_LEVELS.find((l) => l.id === '3-4')!; // Still Life: Blk(1,1) · W→ · W↓ · Prp(4,2)
  const lvl64 = CAMPAIGN_LEVELS.find((l) => l.id === '6-4')!; // Distillation (Finale)

  it('bans same-ink-same-cell across all turns while allowing stacked different inks in fixed corner order', () => {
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

    // Solving 2-1 with stacked G + V in turn 0 + W→
    expect(getProgramMoveCount(prog)).toBe(3);
    expect(isProgramSolved(lvl21, prog)).toBe(true);
  });

  it('shifts drops horizontally across wash boundaries and derives board strictly per playhead turn', () => {
    // Build 3-1 with BOTH Black drops placed in Turn 0
    let prog = createInitialProgram();
    const b1 = addDrop(prog, 'K', 1, 2, 0);
    prog = b1.next;
    const b2 = addDrop(prog, 'K', 6, 2, 0);
    prog = b2.next;
    prog = addWash(prog, 'water', 'E').next;
    prog = addWash(prog, 'water', 'S').next;

    expect(getProgramMoveCount(prog)).toBe(4);
    expect(isProgramSolved(lvl31, prog)).toBe(false);

    // Drag drop #2 horizontally across W→ from Turn 0 into Turn 1
    const shifted = moveDropTurn(prog, b2.drop!.id, 1);
    expect(shifted.changed).toBe(true);
    prog = shifted.next;
    expect(isProgramSolved(lvl31, prog)).toBe(true);

    // Drag drop #2 past W↓ into Turn 2 -> unsolves (derived strictly from programme)
    const unwashed = moveDropTurn(prog, b2.drop!.id, 2);
    expect(isProgramSolved(lvl31, unwashed.next)).toBe(false);

    // At playhead T0: only b1 is solid on the board; future drop b2 is NOT present as pigment yet
    const boardAtT0 = deriveBoardAtTurn(lvl31, prog, 0);
    expect(boardAtT0.cells[2 * 9 + 1]).toEqual({ B: 1, P: 1, Y: 1 });
    expect(boardAtT0.cells[2 * 9 + 6]).toEqual({ B: 0, P: 0, Y: 0 });
    expect(isProgramSolved(lvl31, prog, 0)).toBe(false);

    // At playhead T1: b1's pigments moved East (B→2,2; P→3,2; Y→4,2), b1 origin (1,2) is empty,
    // and b2 is now solid at (6,2)
    const boardAtT1 = deriveBoardAtTurn(lvl31, prog, 1);
    expect(boardAtT1.cells[2 * 9 + 1]).toEqual({ B: 0, P: 0, Y: 0 });
    expect(boardAtT1.cells[2 * 9 + 2]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(boardAtT1.cells[2 * 9 + 3]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(boardAtT1.cells[2 * 9 + 4]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(boardAtT1.cells[2 * 9 + 6]).toEqual({ B: 1, P: 1, Y: 1 });
    expect(isProgramSolved(lvl31, prog, 1)).toBe(false);
  });

  it('computes one-step preview strictly from the playhead moment with zero future/past leakage', () => {
    // 3-1 solved programme: T0=K(1,2), W0=W→, T1=K(6,2), W1=W↓
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 1, 2, 0).next;
    prog = addWash(prog, 'water', 'E').next;
    prog = addDrop(prog, 'K', 6, 2, 1).next;
    prog = addWash(prog, 'water', 'S').next;

    // Playhead at T0: preview runs ONLY W0 (W→) on T0's board — future K(6,2) gets NO preview!
    const prevT0 = computeOneStepPreview(lvl31, prog, 0, { type: 'run', solvent: 'water', dir: 'N' });
    expect(prevT0.run).toEqual({ type: 'run', solvent: 'water', dir: 'E' });
    expect(prevT0.result).not.toBeNull();
    // Only 3 movements (B, P, Y from K(1,2)), none from future K(6,2)
    expect(prevT0.result!.motions.length).toBe(3);
    expect(prevT0.result!.motions.every((m) => m.fromX === 1 && m.fromY === 2)).toBe(true);
    // Landing is after W0 only (y=2), NOT final state after W1 (y=3/4/5)
    expect(prevT0.result!.motions.every((m) => m.toY === 2)).toBe(true);

    // Playhead at T1: preview runs ONLY W1 (W↓) on T1's solid spots (separated b1 + new b2)
    // Past origin (1,2) has NO spots and gets NO preview!
    const prevT1 = computeOneStepPreview(lvl31, prog, 1, null);
    expect(prevT1.run).toEqual({ type: 'run', solvent: 'water', dir: 'S' });
    expect(prevT1.result).not.toBeNull();
    expect(prevT1.result!.motions.length).toBe(6);
    expect(prevT1.result!.motions.some((m) => m.fromX === 1 && m.fromY === 2)).toBe(false);
    // K(6,2) previews South one wash: B→(6,3), P→(6,4), Y→(6,5)
    const from62 = prevT1.result!.motions.filter((m) => m.fromX === 6 && m.fromY === 2);
    expect(from62.length).toBe(3);
    expect(from62.find((m) => m.pigment === 'B')?.toY).toBe(3);
    expect(from62.find((m) => m.pigment === 'P')?.toY).toBe(4);
    expect(from62.find((m) => m.pigment === 'Y')?.toY).toBe(5);

    // Playhead at T2 (end of programme): uses fallback aimed wash, or null if preview/aim absent
    const prevT2None = computeOneStepPreview(lvl31, prog, 2, null);
    expect(prevT2None.run).toBeNull();
    expect(prevT2None.result).toBeNull();

    const prevT2Aimed = computeOneStepPreview(lvl31, prog, 2, {
      type: 'run',
      solvent: 'water',
      dir: 'W',
    });
    expect(prevT2Aimed.run).toEqual({ type: 'run', solvent: 'water', dir: 'W' });
    expect(prevT2Aimed.result).not.toBeNull();
  });

  it('drags solvent wash bars horizontally to regroup turns without reordering bars (including 3-4 Still Life)', () => {
    // Pattern: | a b | c d | -> drag bar right -> | a b c d |   | -> drag bar left -> |   | a b c d |
    let prog = createInitialProgram();
    const a = addDrop(prog, 'G', 1, 1, 0).drop!;
    prog = addDrop(prog, 'G', 1, 1, 0).next;
    const b = addDrop(prog, 'V', 1, 2, 0).drop!;
    prog = addDrop(prog, 'V', 1, 2, 0).next;
    prog = addWash(prog, 'water', 'E').next;
    const c = addDrop(prog, 'O', 2, 1, 1).drop!;
    prog = addDrop(prog, 'O', 2, 1, 1).next;
    const d = addDrop(prog, 'K', 2, 2, 1).drop!;
    prog = addDrop(prog, 'K', 2, 2, 1).next;

    // Drag W0 right (+1): moves c, d from T1 into T0 -> | a b c d |   |
    const dragRight = shiftWashGate(prog, 0, 1);
    expect(dragRight.changed).toBe(true);
    expect(dragRight.movedDropIds.sort()).toEqual([c.id, d.id].sort());
    expect(dragRight.next.drops.every((drop) => drop.turn === 0)).toBe(true);
    // Drops kept their exact board coordinates
    expect(dragRight.next.drops.find((x) => x.id === c.id)).toMatchObject({ x: 2, y: 1, turn: 0 });

    // Dragging W0 right again when T1 is empty is a clean no-op
    expect(shiftWashGate(dragRight.next, 0, 1).changed).toBe(false);

    // Drag W0 left (-1): moves all four drops a, b, c, d from T0 into T1 -> |   | a b c d |
    const dragLeft = shiftWashGate(dragRight.next, 0, -1);
    expect(dragLeft.changed).toBe(true);
    expect(dragLeft.movedDropIds.sort()).toEqual([a.id, b.id, c.id, d.id].sort());
    expect(dragLeft.next.drops.every((drop) => drop.turn === 1)).toBe(true);

    // 3-4 Still Life: start with | K(1,1) | V(4,2) |   | (W0=W→, W1=W↓)
    // Dragging W1 left (-1) moves V(4,2) into trailing turn T2 and leaves T1 empty (consecutive washes!)
    let sl = createInitialProgram();
    sl = addDrop(sl, 'K', 1, 1, 0).next;
    const w0 = addWash(sl, 'water', 'E');
    sl = w0.next;
    sl = addDrop(sl, 'V', 4, 2, 1).next;
    const w1 = addWash(sl, 'water', 'S');
    sl = w1.next;

    expect(isProgramSolved(lvl34, sl)).toBe(false);
    const shiftedBar = shiftWashGate(sl, 1, -1);
    expect(shiftedBar.changed).toBe(true);
    // Order of washes is strictly preserved (never crosses or swaps!)
    expect(shiftedBar.next.washes.map((w) => w.id)).toEqual([w0.wash.id, w1.wash.id]);
    expect(shiftedBar.next.drops.find((x) => x.ink === 'K')?.turn).toBe(0);
    expect(shiftedBar.next.drops.find((x) => x.ink === 'V')?.turn).toBe(2);
    expect(isProgramSolved(lvl34, shiftedBar.next)).toBe(true);
    expect(getProgramMoveCount(shiftedBar.next)).toBe(4);
  });

  it('moves drops on the board, edits/swaps/deletes washes, and solves 6-4 Distillation at par 5', () => {
    // 6-4 Distillation canonical: K(3,2) · W→ · V(4,2) · E↓ · W←
    let prog = createInitialProgram();
    const k = addDrop(prog, 'K', 2, 2, 0); // 1 cell off initially
    prog = k.next;
    const w0 = addWash(prog, 'water', 'E');
    prog = w0.next;
    const v = addDrop(prog, 'V', 4, 2, 1);
    prog = v.next;
    const w1 = addWash(prog, 'ethanol', 'S');
    prog = w1.next;
    const w2 = addWash(prog, 'water', 'N'); // wrong dir initially (should be W)
    prog = w2.next;

    expect(isProgramSolved(lvl64, prog)).toBe(false);

    // Move Black from (2,2) -> (3,2) and fix final wash N -> W
    const moved = moveDropCell(prog, k.drop!.id, 3, 2);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w2.wash.id, { dir: 'W' }).next;
    expect(isProgramSolved(lvl64, prog)).toBe(true);
    expect(getProgramMoveCount(prog)).toBe(5);

    // Trace Purple (enters turn 1 -> experiences E↓ and W←)
    const trace = traceDropThroughProgram(lvl64, prog, v.drop!.id);
    expect(trace).not.toBeNull();
    expect(trace!.segments.length).toBe(4); // 2 pigments (B, P) × 2 washes

    // Changing V -> G works on an open cell
    expect(changeDropInk(prog, v.drop!.id, 'G').changed).toBe(true);

    // Deleting wash 0 merges turn 1 drops into turn 0 safely
    const delW = deleteWash(prog, w0.wash.id);
    expect(delW.removed).toBe(true);
    expect(delW.next.washes.length).toBe(2);
    expect(delW.next.drops.find((d) => d.id === v.drop!.id)?.turn).toBe(0);

    // Swapping washes & deleting drops work cleanly
    const swapped = swapWashes(prog, 0, 1);
    expect(swapped.changed).toBe(true);
    expect(swapped.next.washes[0].id).toBe(w1.wash.id);

    const delD = deleteDrop(prog, v.drop!.id);
    expect(delD.removed).toBe(true);
    expect(delD.next.drops.length).toBe(1);
  });
});
