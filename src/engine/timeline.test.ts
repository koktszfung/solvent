import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { CORNER_INK_ORDER, INK_CORNER, InkId } from './types';
import {
  addDrop,
  addWash,
  changeDropInk,
  computeSingleDirectionPreview,
  createInitialProgram,
  deleteDrop,
  deleteWash,
  deriveBoardAtTurn,
  deriveBoardBeforeTurnDrops,
  getDropsAtCell,
  getDropsContributingToCell,
  getProgramMoveCount,
  getTurnCount,
  isProgramSolved,
  isSingleDirectionPreviewLevel,
  moveDropCell,
  moveDropTurn,
  reorderWash,
  shiftWashGate,
  swapWashes,
  traceDropThroughProgram,
  updateWash,
} from './timeline';
import {
  BASE_WASH_TOTAL_MS,
  FINISH_FINAL_WASH_SPEED_SCALE,
  RecordedWashStep,
  buildFinishReplaySteps,
  buildForwardTransitionSteps,
  buildFullProgramPlaybackSteps,
  buildReverseTransitionSteps,
  computeCanonicalProgress,
  computeRewindSpeedScale,
  evaluateWashFrame,
  getStepDurationMs,
} from './animation';
import {
  NEUTRAL_TARGET_BRACKET_COLOR,
  getHoldPickerQuadrantSign,
  getRestingCornerOffset,
  getTargetBracketColors,
  resolveHoldPickerCorner,
} from '../ui/renderer';

describe('Opus Magnum programme timeline engine (one-moment model, swappable bars, scoped preview, quicker rewind)', () => {
  const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
  const lvl12 = CAMPAIGN_LEVELS.find((l) => l.id === '1-2')!;
  const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
  const lvl21 = CAMPAIGN_LEVELS.find((l) => l.id === '2-1')!; // Double Dose: Grn(2,4) + Prp(2,4) + W→
  const lvl31 = CAMPAIGN_LEVELS.find((l) => l.id === '3-1')!; // Second Drop: Blk(1,2) · W→ · Blk(6,2) · W↓
  const lvl34 = CAMPAIGN_LEVELS.find((l) => l.id === '3-4')!; // Still Life: Blk(1,1) · W→ · W↓ · Prp(4,2)
  const lvl42 = CAMPAIGN_LEVELS.find((l) => l.id === '4-2')!; // Bent Triangle: Blk(2,2) · W→ · E↓
  const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!; // The Dam: Blk(2,4) · W→ (wax 5,4)
  const lvl64 = CAMPAIGN_LEVELS.find((l) => l.id === '6-4')!; // Distillation (Finale)

  it('bans same-ink-same-cell across all turns while allowing stacked different inks in fixed corner order', () => {
    let prog = createInitialProgram();
    const d1 = addDrop(prog, 'V', 2, 4);
    expect(d1.drop).not.toBeNull();
    prog = d1.next;

    const dupSameTurn = addDrop(prog, 'V', 2, 4);
    expect(dupSameTurn.drop).toBeNull();
    expect(dupSameTurn.rejectedReason).toBe('same-ink-same-cell');

    const d2 = addDrop(prog, 'G', 2, 4);
    expect(d2.drop).not.toBeNull();
    prog = d2.next;

    const stacked = getDropsAtCell(prog, 2, 4);
    expect(stacked.map((d) => d.ink)).toEqual(['G', 'V']);

    prog = addWash(prog, 'water', 'E').next;
    expect(getTurnCount(prog)).toBe(2);
    const dupLaterTurn = addDrop(prog, 'G', 2, 4, 1);
    expect(dupLaterTurn.drop).toBeNull();
    expect(dupLaterTurn.rejectedReason).toBe('same-ink-same-cell');

    expect(getProgramMoveCount(prog)).toBe(3);
    expect(isProgramSolved(lvl21, prog)).toBe(true);
  });

  it('shifts drops horizontally across wash boundaries and inserts washes cleanly at playhead turn', () => {
    let prog = createInitialProgram();
    const b1 = addDrop(prog, 'K', 1, 2, 0);
    prog = b1.next;
    const b2 = addDrop(prog, 'K', 6, 2, 0);
    prog = b2.next;
    prog = addWash(prog, 'water', 'E').next;
    prog = addWash(prog, 'water', 'S').next;

    expect(getProgramMoveCount(prog)).toBe(4);
    expect(isProgramSolved(lvl31, prog)).toBe(false);

    const shifted = moveDropTurn(prog, b2.drop!.id, 1);
    expect(shifted.changed).toBe(true);
    prog = shifted.next;
    expect(isProgramSolved(lvl31, prog)).toBe(true);

    // Inserting a wash at playhead turn 0 splits programme at T0 (shifts T1 drops right to T2!)
    const inserted = addWash(prog, 'water', 'N', 0);
    expect(inserted.insertedIndex).toBe(0);
    expect(inserted.next.washes.map((w) => w.dir)).toEqual(['N', 'E', 'S']);
    expect(inserted.next.drops.find((d) => d.id === b1.drop!.id)?.turn).toBe(0);
    expect(inserted.next.drops.find((d) => d.id === b2.drop!.id)?.turn).toBe(2);

    // At playhead T0: only b1 is solid; future drop b2 is NOT present as pigment yet
    const boardAtT0 = deriveBoardAtTurn(lvl31, prog, 0);
    expect(boardAtT0.cells[2 * 9 + 1]).toEqual({ B: 1, P: 1, Y: 1 });
    expect(boardAtT0.cells[2 * 9 + 6]).toEqual({ B: 0, P: 0, Y: 0 });
    expect(isProgramSolved(lvl31, prog, 0)).toBe(false);

    // deriveBoardBeforeTurnDrops at T1 has b1's separated pigments but NOT b2 yet
    const beforeT1Drops = deriveBoardBeforeTurnDrops(lvl31, prog, 1);
    expect(beforeT1Drops.cells[2 * 9 + 4]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(beforeT1Drops.cells[2 * 9 + 6]).toEqual({ B: 0, P: 0, Y: 0 });
  });

  it('finds contributing drops for separated pigments on the board so board selection reveals timeline rows', () => {
    let prog = createInitialProgram();
    const g = addDrop(prog, 'G', 1, 4, 0);
    prog = g.next;
    const v = addDrop(prog, 'V', 2, 4, 0);
    prog = v.next;
    prog = addWash(prog, 'water', 'E').next;

    const at44 = getDropsContributingToCell(lvl21, prog, 4, 4, 1);
    expect(at44.map((d) => d.id)).toEqual([g.drop!.id, v.drop!.id]);

    const at34 = getDropsContributingToCell(lvl21, prog, 3, 4, 1);
    expect(at34.map((d) => d.id)).toEqual([v.drop!.id]);

    expect(getDropsContributingToCell(lvl21, prog, 1, 4, 1)).toEqual([]);
  });

  it('swaps adjacent wash bars via reorderWash while every drop keeps its exact turn and board re-simulates', () => {
    // |a| W→ |b| E↓ |c| dragged past neighbour becomes |a| E↓ |b| W→ |c|
    let prog = createInitialProgram();
    const a = addDrop(prog, 'K', 2, 2, 0);
    prog = a.next;
    const w0 = addWash(prog, 'water', 'E');
    prog = w0.next;
    const b = addDrop(prog, 'G', 4, 2, 1);
    prog = b.next;
    const w1 = addWash(prog, 'ethanol', 'S');
    prog = w1.next;
    const c = addDrop(prog, 'V', 6, 6, 2);
    prog = c.next;

    const boardBefore = deriveBoardAtTurn(lvl42, prog, 2);
    const swapped = reorderWash(prog, 0, 1);
    expect(swapped.changed).toBe(true);
    expect(swapped.next.washes.map((w) => `${w.solvent}:${w.dir}`)).toEqual([
      'ethanol:S',
      'water:E',
    ]);
    // Every single drop keeps its exact turn!
    expect(swapped.next.drops.find((d) => d.id === a.drop!.id)?.turn).toBe(0);
    expect(swapped.next.drops.find((d) => d.id === b.drop!.id)?.turn).toBe(1);
    expect(swapped.next.drops.find((d) => d.id === c.drop!.id)?.turn).toBe(2);

    // Re-simulated board differs because b (at T2) now receives W→ instead of E↓
    const boardAfter = deriveBoardAtTurn(lvl42, swapped.next, 2);
    expect(boardAfter.cells).not.toEqual(boardBefore.cells);

    // Swapping back restores exact order & board
    const restored = reorderWash(swapped.next, 1, 0);
    expect(restored.next.washes.map((w) => w.id)).toEqual([w0.wash.id, w1.wash.id]);
    expect(deriveBoardAtTurn(lvl42, restored.next, 2).cells).toEqual(boardBefore.cells);

    // Also supports dragging across 2+ neighbours
    const withThird = addWash(prog, 'water', 'W').next;
    const draggedFar = reorderWash(withThird, 0, 2);
    expect(draggedFar.changed).toBe(true);
    expect(draggedFar.next.washes.map((w) => `${w.solvent}:${w.dir}`)).toEqual([
      'ethanol:S',
      'water:W',
      'water:E',
    ]);
    expect(draggedFar.next.drops.map((d) => d.turn)).toEqual([0, 1, 2]);
  });

  it('regroups turns when dragging a wash bar across an adjacent turn column (including 3-4 Still Life)', () => {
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

    const dragRight = shiftWashGate(prog, 0, 1);
    expect(dragRight.changed).toBe(true);
    expect(dragRight.movedDropIds.sort()).toEqual([c.id, d.id].sort());
    expect(dragRight.next.drops.every((drop) => drop.turn === 0)).toBe(true);
    expect(shiftWashGate(dragRight.next, 0, 1).changed).toBe(false);

    const dragLeft = shiftWashGate(dragRight.next, 0, -1);
    expect(dragLeft.changed).toBe(true);
    expect(dragLeft.movedDropIds.sort()).toEqual([a.id, b.id, c.id, d.id].sort());
    expect(dragLeft.next.drops.every((drop) => drop.turn === 1)).toBe(true);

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
    expect(shiftedBar.next.washes.map((w) => w.id)).toEqual([w0.wash.id, w1.wash.id]);
    expect(shiftedBar.next.drops.find((x) => x.ink === 'K')?.turn).toBe(0);
    expect(shiftedBar.next.drops.find((x) => x.ink === 'V')?.turn).toBe(2);
    expect(isProgramSolved(lvl34, shiftedBar.next)).toBe(true);
    expect(getProgramMoveCount(shiftedBar.next)).toBe(4);
  });

  it('enables landing preview ONLY on single-direction opening levels (1-1 & 1-2) and returns null from 1-3 onward', () => {
    expect(isSingleDirectionPreviewLevel(lvl11)).toBe(true);
    expect(isSingleDirectionPreviewLevel(lvl12)).toBe(true);
    expect(isSingleDirectionPreviewLevel(lvl13)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      expect(isSingleDirectionPreviewLevel(lvl)).toBe(lvl.directions.length === 1);
      if (lvl.id !== '1-1' && lvl.id !== '1-2') {
        expect(isSingleDirectionPreviewLevel(lvl)).toBe(false);
      }
    }

    // Touch-visible after placing ink on 1-1: live board drop produces exact 1·2·3 landings
    let p11 = createInitialProgram();
    p11 = addDrop(p11, 'K', 2, 4, 0).next;
    const b11 = deriveBoardAtTurn(lvl11, p11, 0);
    const preview11 = computeSingleDirectionPreview(lvl11, b11, 'water');
    expect(preview11).not.toBeNull();
    expect(preview11!.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(preview11!.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(preview11!.nextBoard.cells[4 * 9 + 5]).toEqual({ B: 0, P: 0, Y: 1 });

    // Multi-direction 1-3 onward: strictly null even with ink placed on board
    let p13 = createInitialProgram();
    p13 = addDrop(p13, 'G', 3, 6, 0).next;
    const b13 = deriveBoardAtTurn(lvl13, p13, 0);
    expect(computeSingleDirectionPreview(lvl13, b13, 'water')).toBeNull();
  });

  it('moves drops on the board, edits/swaps/deletes washes, and solves 6-4 Distillation at par 5', () => {
    let prog = createInitialProgram();
    const k = addDrop(prog, 'K', 2, 2, 0);
    prog = k.next;
    const w0 = addWash(prog, 'water', 'E');
    prog = w0.next;
    const v = addDrop(prog, 'V', 4, 2, 1);
    prog = v.next;
    const w1 = addWash(prog, 'ethanol', 'S');
    prog = w1.next;
    const w2 = addWash(prog, 'water', 'N');
    prog = w2.next;

    expect(isProgramSolved(lvl64, prog)).toBe(false);

    const moved = moveDropCell(prog, k.drop!.id, 3, 2);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w2.wash.id, { dir: 'W' }).next;
    expect(isProgramSolved(lvl64, prog)).toBe(true);
    expect(getProgramMoveCount(prog)).toBe(5);

    const trace = traceDropThroughProgram(lvl64, prog, v.drop!.id);
    expect(trace).not.toBeNull();
    expect(trace!.segments.length).toBe(4);

    expect(changeDropInk(prog, v.drop!.id, 'G').changed).toBe(true);

    const delW = deleteWash(prog, w0.wash.id);
    expect(delW.removed).toBe(true);
    expect(delW.next.washes.length).toBe(2);
    expect(delW.next.drops.find((d) => d.id === v.drop!.id)?.turn).toBe(0);

    const swapped = swapWashes(prog, 0, 1);
    expect(swapped.changed).toBe(true);
    expect(swapped.next.washes[0].id).toBe(w1.wash.id);

    const delD = deleteDrop(prog, v.drop!.id);
    expect(delD.removed).toBe(true);
    expect(delD.next.drops.length).toBe(1);
  });

  it('runs quicker single- and multi-wash rewinds (~1.75x+) as exact frame-for-frame temporal inverses (including Yellow & wax)', () => {
    // 5-1 The Dam: Blk(2,4) · W→ with wax at (5,4) so Yellow stops dead at (4,4)
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 2, 4, 0).next;
    prog = addWash(prog, 'water', 'E').next;

    const fwdSteps = buildForwardTransitionSteps(lvl51, prog, 0, 1);
    const revSteps = buildReverseTransitionSteps(lvl51, prog, 1, 0);
    expect(fwdSteps.length).toBe(1);
    expect(revSteps.length).toBe(1);

    const fwd = fwdSteps[0] as RecordedWashStep;
    const rev = revSteps[0] as RecordedWashStep;

    const fwdTotal = getStepDurationMs(fwd);
    const revTotal = getStepDurationMs(rev);

    // Single-wash rewind runs ~1.5-2x faster than forward (1.75x), never teleports
    expect(fwdTotal).toBe(BASE_WASH_TOTAL_MS);
    expect(computeRewindSpeedScale(1)).toBeGreaterThanOrEqual(1.5);
    expect(computeRewindSpeedScale(1)).toBeLessThanOrEqual(2.0);
    expect(fwdTotal / revTotal).toBeGreaterThanOrEqual(1.5);
    expect(fwdTotal / revTotal).toBeLessThanOrEqual(2.0);
    expect(revTotal).toBeGreaterThan(250);

    // Reverse uses exact forward motions (NEVER opposite-direction simulation!)
    expect(rev.run.dir).toBe('E');
    expect(rev.motions).toEqual(fwd.motions);

    // Frame-for-frame exact temporal inverse across normalized timestamps
    for (const frac of [0, 0.1, 0.25, 0.45, 0.65, 0.75, 0.9, 1]) {
      const fwdU = computeCanonicalProgress(frac * fwdTotal, fwdTotal, 'forward');
      const revU = computeCanonicalProgress((1 - frac) * revTotal, revTotal, 'reverse');
      expect(revU).toBeCloseTo(fwdU, 10);

      const fwdFrame = evaluateWashFrame(fwd, fwdU);
      const revFrame = evaluateWashFrame(rev, revU);
      expect(revFrame.sweepT).toBeCloseTo(fwdFrame.sweepT, 2);
      expect(revFrame.fadeT).toBeCloseTo(fwdFrame.fadeT, 2);
      expect(revFrame.frontEase).toBeCloseTo(fwdFrame.frontEase, 2);
      expect(revFrame.trailAlpha).toBeCloseTo(fwdFrame.trailAlpha, 2);
      expect(revFrame.motionSamples.length).toBe(fwdFrame.motionSamples.length);

      for (let i = 0; i < fwdFrame.motionSamples.length; i++) {
        expect(revFrame.motionSamples[i].gridX).toBeCloseTo(fwdFrame.motionSamples[i].gridX, 2);
        expect(revFrame.motionSamples[i].gridY).toBeCloseTo(fwdFrame.motionSamples[i].gridY, 2);
        expect(revFrame.motionSamples[i].localP).toBeCloseTo(fwdFrame.motionSamples[i].localP, 2);
      }
    }

    // Verify Yellow retracts monotonically back to x=2 during reverse (never moves east or west past 2)
    const yEarly = evaluateWashFrame(
      rev,
      computeCanonicalProgress(0.45 * revTotal, revTotal, 'reverse')
    ).motionSamples.find((s) => s.motion.pigment === 'Y')!;
    const yLate = evaluateWashFrame(
      rev,
      computeCanonicalProgress(0.85 * revTotal, revTotal, 'reverse')
    ).motionSamples.find((s) => s.motion.pigment === 'Y')!;
    expect(yEarly.gridX).toBeGreaterThan(yLate.gridX);
    expect(yEarly.gridX).toBeLessThanOrEqual(4); // wax-clamped destination
    expect(yLate.gridX).toBeGreaterThanOrEqual(2); // original drop x
  });

  it('slows final wash (~0.6x) during Finish Replay, speeds up multi-wash rewinds further, and plays Still Life final drop last', () => {
    // 3-4 Still Life: Blk(1,1) · W→ · W↓ · Prp(4,2)
    let sl = createInitialProgram();
    sl = addDrop(sl, 'K', 1, 1, 0).next;
    sl = addWash(sl, 'water', 'E').next;
    sl = addWash(sl, 'water', 'S').next;
    sl = addDrop(sl, 'V', 4, 2, 2).next;

    // Standard manual full programme playback
    const full = buildFullProgramPlaybackSteps(lvl34, sl, 1);
    expect(full.map((s) => (s.kind === 'wash' ? `W${s.washIndex}:${s.run.dir}` : `D:T${s.turnIndex}`))).toEqual([
      'D:T0',
      'W0:E',
      'W1:S',
      'D:T2',
    ]);

    // Finish Replay performance: earlier wash at 1.0x, final wash slowed to ~0.6x, Still Life Purple drop last!
    const finishPerf = buildFinishReplaySteps(lvl34, sl);
    expect(finishPerf.map((s) => (s.kind === 'wash' ? `W${s.washIndex}:${s.run.dir}` : `D:T${s.turnIndex}`))).toEqual([
      'D:T0',
      'W0:E',
      'W1:S',
      'D:T2',
    ]);
    const w0Step = finishPerf[1] as RecordedWashStep;
    const w1Step = finishPerf[2] as RecordedWashStep;
    expect(getStepDurationMs(w0Step)).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(w1Step)).toBeCloseTo(
      BASE_WASH_TOTAL_MS / FINISH_FINAL_WASH_SPEED_SCALE,
      -1
    );
    expect(getStepDurationMs(w1Step)).toBeGreaterThan(getStepDurationMs(w0Step) * 1.5);

    // Multi-wash rewind from T2 down to T0: un-land T2 Prp -> reverse W1(S) -> reverse W0(E)
    const revAll = buildReverseTransitionSteps(lvl34, sl, 2, 0);
    expect(
      revAll.map((s) => (s.kind === 'wash' ? `rev-W${s.washIndex}:${s.run.dir}` : `unland:T${s.turnIndex}`))
    ).toEqual(['unland:T2', 'rev-W1:S', 'rev-W0:E']);

    // Speed scales monotonically faster per extra wash, never teleporting
    expect(computeRewindSpeedScale(1)).toBe(1.75);
    expect(computeRewindSpeedScale(2)).toBeGreaterThan(computeRewindSpeedScale(1));
    expect(computeRewindSpeedScale(3)).toBeGreaterThan(computeRewindSpeedScale(2));
    expect(computeRewindSpeedScale(6)).toBeLessThanOrEqual(3.2);
    expect(getStepDurationMs(revAll[1])).toBeGreaterThan(200);
    expect(getStepDurationMs(revAll[1])).toBeLessThan(BASE_WASH_TOTAL_MS / 1.8);
  });
});

describe('Corner regression test & count-neutral target brackets (§8, §9)', () => {
  it('agrees across INK_CORNER, resting markers, tap-cycle order, and hold-expand quadrants for all four inks', () => {
    // Canonical mapping: Green TL, Purple TR, Orange BL, Black BR
    const expected: Record<InkId, { corner: 'TL' | 'TR' | 'BL' | 'BR'; dx: -1 | 1; dy: -1 | 1 }> = {
      G: { corner: 'TL', dx: -1, dy: -1 },
      V: { corner: 'TR', dx: 1, dy: -1 },
      O: { corner: 'BL', dx: -1, dy: 1 },
      K: { corner: 'BR', dx: 1, dy: 1 },
    };

    expect(CORNER_INK_ORDER).toEqual(['G', 'V', 'O', 'K']);

    // Build a 4-ink stacked cell inserted in deliberately scrambled order (K, O, V, G)
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 4, 4, 0).next;
    prog = addDrop(prog, 'O', 4, 4, 0).next;
    prog = addDrop(prog, 'V', 4, 4, 0).next;
    prog = addDrop(prog, 'G', 4, 4, 0).next;
    const stackedDrops = getDropsAtCell(prog, 4, 4);

    // 1. Tap-cycle order strictly matches CORNER_INK_ORDER (TL -> TR -> BL -> BR)
    expect(stackedDrops.map((d) => d.ink)).toEqual(['G', 'V', 'O', 'K']);

    const cellSize = 40;
    const reach = cellSize * 0.9;

    for (const ink of CORNER_INK_ORDER) {
      const exp = expected[ink];

      // 2. INK_CORNER metadata matches
      expect(INK_CORNER[ink].corner).toBe(exp.corner);
      expect(INK_CORNER[ink].dx).toBe(exp.dx);
      expect(INK_CORNER[ink].dy).toBe(exp.dy);

      // 3. Resting cell corner marker offset matches INK_CORNER quadrant
      const resting = getRestingCornerOffset(ink, cellSize);
      expect(Math.sign(resting.dx)).toBe(exp.dx);
      expect(Math.sign(resting.dy)).toBe(exp.dy);

      // 4. Hold-expand quadrant sign & pointer hit-test match INK_CORNER
      const qSign = getHoldPickerQuadrantSign(ink);
      expect(qSign).toEqual({ dx: exp.dx, dy: exp.dy });

      const hit = resolveHoldPickerCorner(exp.dx * reach, exp.dy * reach, cellSize, stackedDrops);
      expect(hit.hoveringCancel).toBe(false);
      expect(hit.hoveredInk).toBe(ink);
    }

    // Centre hub cancels when all 4 corners filled
    const centerCancel = resolveHoldPickerCorner(4, -3, cellSize, stackedDrops);
    expect(centerCancel.hoveredInk).toBeNull();
    expect(centerCancel.hoveringCancel).toBe(true);

    // Empty corner cancels cleanly when only 2 inks are stacked (G TL + K BR -> TR is empty)
    const twoDrops = stackedDrops.filter((d) => d.ink === 'G' || d.ink === 'K');
    const emptyTrCancel = resolveHoldPickerCorner(reach, -reach, cellSize, twoDrops);
    expect(emptyTrCancel.hoveredInk).toBeNull();
    expect(emptyTrCancel.hoveringCancel).toBe(true);
  });

  it('uses a single count-neutral bracket colour for all unmatched targets', () => {
    const unmatched = getTargetBracketColors(false);
    expect(unmatched).toEqual([
      NEUTRAL_TARGET_BRACKET_COLOR,
      NEUTRAL_TARGET_BRACKET_COLOR,
      NEUTRAL_TARGET_BRACKET_COLOR,
      NEUTRAL_TARGET_BRACKET_COLOR,
    ]);
    expect(new Set(unmatched).size).toBe(1);

    const matched = getTargetBracketColors(true);
    expect(new Set(matched).size).toBe(1);
    expect(matched[0]).not.toBe(unmatched[0]);
  });
});
