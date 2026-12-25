import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { parseCoord } from './types';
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
  TRAVEL_BASE_DURATION_MS,
  TRAVEL_EXTRA_WASH_MS,
  buildFinishReplaySteps,
  buildForwardTransitionSteps,
  buildFullProgramPlaybackSteps,
  buildNavigationTransitionPlan,
  computeCanonicalProgress,
  computeTimelineTravelDurationMs,
  evaluateWashFrame,
  getNavigationPlanTotalMs,
  getStepDurationMs,
  retargetNavigationPlan,
} from './animation';

describe('Merged-duplicate timeline engine (fluid editing, wash-first, trailing drop, constant travel)', () => {
  const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
  const lvl12 = CAMPAIGN_LEVELS.find((l) => l.id === '1-2')!;
  const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
  const lvl24 = CAMPAIGN_LEVELS.find((l) => l.id === '2-4')!; // Slipstream: G B5 | W→ | O B5 | W→
  const lvl25 = CAMPAIGN_LEVELS.find((l) => l.id === '2-5')!; // Still Life (trailing drop)
  const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!; // The Dam (wax F5)
  const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!; // Sandbar (wax merge)
  const lvl61 = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!; // Watermark (wash-first + printed)
  const lvl62 = CAMPAIGN_LEVELS.find((l) => l.id === '6-2')!; // Blotter (drop onto printed)
  const lvl64 = CAMPAIGN_LEVELS.find((l) => l.id === '6-4')!; // Distillation (finale)

  it('allows different bottles in same cell/turn and same bottle in later turns, refusing ONLY wax and exact duplicates', () => {
    const [bx, by] = parseCoord('B5');
    let prog = createInitialProgram();

    // T0: drop G at B5 -> legal
    const g = addDrop(prog, 'G', bx, by, 0, lvl24);
    expect(g.drop).not.toBeNull();
    prog = g.next;

    // T0: exact duplicate G at B5 in T0 -> REFUSED!
    const exactDup = addDrop(prog, 'G', bx, by, 0, lvl24);
    expect(exactDup.drop).toBeNull();
    expect(exactDup.legality?.reason).toBe('duplicate');

    // T0: different bottle O at B5 in SAME turn -> LEGAL (merges to B+P+Y)!
    const diffBottleSameTurn = addDrop(prog, 'O', bx, by, 0, lvl24);
    expect(diffBottleSameTurn.drop).not.toBeNull();
    expect(deriveBoardAtTurn(lvl24, diffBottleSameTurn.next, 0).cells[by * 9 + bx]).toEqual({
      B: true,
      P: true,
      Y: true,
    });

    // Add wash Water E, then drop G AGAIN at B5 in T1 -> LEGAL!
    prog = addWash(prog, 'water', 'E', undefined, lvl24).next;
    expect(getTurnCount(prog)).toBe(2);
    const gLater = addDrop(prog, 'G', bx, by, 1, lvl24);
    expect(gLater.drop).not.toBeNull();

    // Deleting wash 0 when T0 has G B5 and T1 has G B5 would create an exact duplicate -> REFUSED as no-op!
    const delDupBlocked = deleteWash(gLater.next, gLater.next.washes[0].id, lvl24);
    expect(delDupBlocked.removed).toBe(false);
    expect(delDupBlocked.next).toBe(gLater.next);

    // Retiming T1 G B5 into T0 where G B5 already sits -> REFUSED as no-op!
    const retimeDupBlocked = moveDropTurn(gLater.next, gLater.drop!.id, 0, lvl24);
    expect(retimeDupBlocked.changed).toBe(false);

    // By contrast, deleting wash 0 when T0 has G B5 and T1 has O B5 is LEGAL (different bottles merge cleanly!)
    const oLater = addDrop(prog, 'O', bx, by, 1, lvl24);
    expect(oLater.drop).not.toBeNull();
    const delAllowed = deleteWash(oLater.next, oLater.next.washes[0].id, lvl24);
    expect(delAllowed.removed).toBe(true);

    // Complete 2-4 Slipstream solution
    const solved24 = addWash(oLater.next, 'water', 'E', undefined, lvl24).next;
    expect(getProgramMoveCount(solved24)).toBe(4);
    expect(isProgramSolved(lvl24, solved24)).toBe(true);
  });

  it('supports wash-first programmes before any drop (6-1 Watermark) and dropping directly onto printed pigment (6-2 Blotter)', () => {
    // 6-1 Watermark: water E | V E5 | ethanol S (wash before ANY drop!)
    const [e5x, e5y] = parseCoord('E5');
    let p61 = createInitialProgram();
    const w0 = addWash(p61, 'water', 'E', undefined, lvl61);
    expect(w0.wash).not.toBeNull();
    p61 = w0.next;
    expect(p61.drops.length).toBe(0);
    expect(p61.washes.length).toBe(1);
    // After wash 0, printed D5:B has moved to E5:B
    expect(deriveBoardAtTurn(lvl61, p61, 1).cells[e5y * 9 + e5x]).toEqual({
      B: true,
      P: false,
      Y: false,
    });

    // Drop V onto E5:B (merges B!) and wash ethanol S
    const v = addDrop(p61, 'V', e5x, e5y, 1, lvl61);
    expect(v.drop).not.toBeNull();
    p61 = addWash(v.next, 'ethanol', 'S', undefined, lvl61).next;
    expect(getProgramMoveCount(p61)).toBe(3);
    expect(isProgramSolved(lvl61, p61)).toBe(true);

    // Verify full playback & Finish Replay on wash-first 6-1 start with W0 (no T0 drop beat)
    const full61 = buildFullProgramPlaybackSteps(lvl61, p61, 1);
    expect(full61.map((s) => (s.kind === 'wash' ? `W${s.washIndex}` : `D:T${s.turnIndex}`))).toEqual([
      'W0',
      'D:T1',
      'W1',
    ]);
    const finish61 = buildFinishReplaySteps(lvl61, p61);
    expect(finish61.map((s) => (s.kind === 'wash' ? `W${s.washIndex}` : `D:T${s.turnIndex}`))).toEqual([
      'W0',
      'D:T1',
      'W1',
    ]);

    // 6-2 Blotter: V C5 (onto printed C5:B) | water E | V D5 (onto D5:B) | ethanol S
    const [c5x, c5y] = parseCoord('C5');
    const [d5x, d5y] = parseCoord('D5');
    let p62 = createInitialProgram();
    p62 = addDrop(p62, 'V', c5x, c5y, 0, lvl62).next;
    p62 = addWash(p62, 'water', 'E', undefined, lvl62).next;
    p62 = addDrop(p62, 'V', d5x, d5y, 1, lvl62).next;
    p62 = addWash(p62, 'ethanol', 'S', undefined, lvl62).next;
    expect(isProgramSolved(lvl62, p62)).toBe(true);
  });

  it('tracks ALL contributing drops accurately across pigment merges (5-1 Sandbar)', () => {
    const [c5x, c5y] = parseCoord('C5');
    const [d5x, d5y] = parseCoord('D5');
    const [f5x, f5y] = parseCoord('F5');
    let prog = createInitialProgram();
    const g1 = addDrop(prog, 'G', c5x, c5y, 0, lvl51);
    prog = g1.next;
    const g2 = addDrop(prog, 'G', d5x, d5y, 0, lvl51);
    prog = g2.next;
    prog = addWash(prog, 'water', 'E', undefined, lvl51).next;

    expect(isProgramSolved(lvl51, prog)).toBe(true);

    // Both G C5 and G D5 contributed Yellow to merged F5:Y!
    const contributorsF5 = getDropsContributingToCell(lvl51, prog, f5x, f5y).map((d) => d.id);
    expect(contributorsF5).toEqual([g1.drop!.id, g2.drop!.id]);

    const trace1 = traceDropThroughProgram(lvl51, prog, g1.drop!.id);
    const trace2 = traceDropThroughProgram(lvl51, prog, g2.drop!.id);
    expect(trace1).not.toBeNull();
    expect(trace2).not.toBeNull();
    expect(trace1!.segments.some((s) => s.pigment === 'Y' && s.hitMerge)).toBe(true);
    expect(trace2!.segments.some((s) => s.pigment === 'Y' && s.hitMerge && s.hitWax)).toBe(true);
    expect(trace1!.finalPositions.some((p) => p.pigment === 'Y' && p.x === f5x && p.y === f5y)).toBe(
      true
    );
  });

  it('enables landing preview ONLY on 1-1 and 1-2 and returns null from 1-3 onward', () => {
    expect(isSingleDirectionPreviewLevel(lvl11)).toBe(true);
    expect(isSingleDirectionPreviewLevel(lvl12)).toBe(true);
    expect(isSingleDirectionPreviewLevel(lvl13)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      const expected = lvl.id === '1-1' || lvl.id === '1-2';
      expect(isSingleDirectionPreviewLevel(lvl)).toBe(expected);
    }

    const [cx, cy] = parseCoord('C5');
    let p11 = createInitialProgram();
    p11 = addDrop(p11, 'K', cx, cy, 0, lvl11).next;
    const preview11 = computeSingleDirectionPreview(lvl11, deriveBoardAtTurn(lvl11, p11, 0), 'water');
    expect(preview11).not.toBeNull();
    expect(preview11!.nextBoard.cells[4 * 9 + 3]).toEqual({ B: true, P: false, Y: false });

    const [d7x, d7y] = parseCoord('D7');
    let p13 = createInitialProgram();
    p13 = addDrop(p13, 'G', d7x, d7y, 0, lvl13).next;
    expect(computeSingleDirectionPreview(lvl13, deriveBoardAtTurn(lvl13, p13, 0), 'water')).toBeNull();
  });

  it('solves 6-4 Distillation at par 5 and keeps all timeline edits fluid', () => {
    const [d4x, d4y] = parseCoord('D4');
    const [c4x, c4y] = parseCoord('C4');
    const [g5x, g5y] = parseCoord('G5');

    let prog = createInitialProgram();
    const g = addDrop(prog, 'G', c4x, c4y, 0, lvl64);
    prog = g.next;
    prog = addWash(prog, 'water', 'E', undefined, lvl64).next;
    prog = addWash(prog, 'ethanol', 'S', undefined, lvl64).next;
    const o = addDrop(prog, 'O', g5x, g5y, 2, lvl64); // Drops onto G5:Y!
    expect(o.drop).not.toBeNull();
    prog = o.next;
    const w2 = addWash(prog, 'water', 'N', undefined, lvl64);
    prog = w2.next;

    expect(isProgramSolved(lvl64, prog)).toBe(false);

    const moved = moveDropCell(prog, g.drop!.id, d4x, d4y, lvl64);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w2.wash!.id, { dir: 'W' }, lvl64).next;
    expect(isProgramSolved(lvl64, prog)).toBe(true);
    expect(getProgramMoveCount(prog)).toBe(5);

    // Every non-duplicate timeline edit succeeds cleanly
    expect(moveDropTurn(prog, o.drop!.id, 1, lvl64).changed).toBe(true);
    expect(changeDropInk(prog, o.drop!.id, 'K', lvl64).changed).toBe(true);
    expect(shiftWashGate(prog, 1, 1, lvl64).changed).toBe(true);
    expect(swapWashes(prog, 0, 1, lvl64).changed).toBe(true);
    expect(reorderWash(prog, 0, 2, lvl64).changed).toBe(true);
    expect(deleteDrop(prog, o.drop!.id).removed).toBe(true);
    // Before T2 drops land, G5 already has resting Y from G D4 -> water E -> ethanol S
    expect(deriveBoardBeforeTurnDrops(lvl64, prog, 2).cells[g5y * 9 + g5x]).toEqual({
      B: false,
      P: false,
      Y: true,
    });
  });

  it('keeps Still Life (2-5) Finish Replay final wash slowed (~0.6x) and trailing drop last while Play stays natural 1x', () => {
    const [b2x, b2y] = parseCoord('B2');
    const [e3x, e3y] = parseCoord('E3');
    let sl = createInitialProgram();
    sl = addDrop(sl, 'K', b2x, b2y, 0, lvl25).next;
    sl = addWash(sl, 'water', 'E', undefined, lvl25).next;
    sl = addWash(sl, 'water', 'S', undefined, lvl25).next;
    sl = addDrop(sl, 'V', e3x, e3y, 2, lvl25).next;
    expect(isProgramSolved(lvl25, sl)).toBe(true);

    const newWash = buildForwardTransitionSteps(lvl25, sl, 0, 1, 1);
    expect(getStepDurationMs(newWash[0])).toBe(BASE_WASH_TOTAL_MS);

    const full = buildFullProgramPlaybackSteps(lvl25, sl, 1);
    expect(full.map((s) => (s.kind === 'wash' ? `W${s.washIndex}` : `D:T${s.turnIndex}`))).toEqual([
      'D:T0',
      'W0',
      'W1',
      'D:T2',
    ]);
    expect(getStepDurationMs(full[1])).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(full[2])).toBe(BASE_WASH_TOTAL_MS);

    const finish = buildFinishReplaySteps(lvl25, sl);
    expect(getStepDurationMs(finish[1])).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(finish[2])).toBeCloseTo(
      BASE_WASH_TOTAL_MS / FINISH_FINAL_WASH_SPEED_SCALE,
      -1
    );
    expect(finish[3].kind).toBe('drop-beat');
  });

  it('enforces constant ~650ms travel duration for 1, 2, 4, and 6 washes and scales +80ms/wash beyond 6', () => {
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 4, 4, 0).next;
    const dirs = ['E', 'W', 'S', 'N', 'E', 'W', 'S', 'N', 'E', 'W'] as const;
    for (let i = 0; i < 10; i++) {
      prog = addWash(prog, i % 2 === 0 ? 'water' : 'ethanol', dirs[i]).next;
      if (i === 2) prog = addDrop(prog, 'G', 1, 1, 3).next;
      if (i === 5) prog = addDrop(prog, 'O', 7, 7, 6).next;
    }

    for (const dist of [1, 2, 4, 6]) {
      expect(computeTimelineTravelDurationMs(dist)).toBe(TRAVEL_BASE_DURATION_MS);

      const fwd = buildNavigationTransitionPlan(lvl11, prog, 0, dist);
      const rev = buildNavigationTransitionPlan(lvl11, prog, dist, 0);

      expect(fwd.totalDurationMs).toBe(TRAVEL_BASE_DURATION_MS);
      expect(rev.totalDurationMs).toBe(TRAVEL_BASE_DURATION_MS);
      expect(getNavigationPlanTotalMs(fwd.steps)).toBe(TRAVEL_BASE_DURATION_MS);
      expect(getNavigationPlanTotalMs(rev.steps)).toBe(TRAVEL_BASE_DURATION_MS);
      expect(fwd.steps.filter((s) => s.kind === 'wash').length).toBe(dist);
      expect(rev.steps.filter((s) => s.kind === 'wash').length).toBe(dist);
    }

    // Exact time-reversal verification on 4-1 The Dam
    let dam = createInitialProgram();
    const [c5x, c5y] = parseCoord('C5');
    dam = addDrop(dam, 'K', c5x, c5y, 0, lvl41).next;
    dam = addWash(dam, 'water', 'E', undefined, lvl41).next;
    const damFwd = buildNavigationTransitionPlan(lvl41, dam, 0, 1).steps[0] as RecordedWashStep;
    const damRev = buildNavigationTransitionPlan(lvl41, dam, 1, 0).steps[0] as RecordedWashStep;
    expect(damRev.run.dir).toBe('E');
    expect(damRev.motions).toEqual(damFwd.motions);

    for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
      const fwdU = computeCanonicalProgress(frac * 650, 650, 'forward');
      const revU = computeCanonicalProgress((1 - frac) * 650, 650, 'reverse');
      expect(revU).toBeCloseTo(fwdU, 10);
      const ff = evaluateWashFrame(damFwd, fwdU);
      const rf = evaluateWashFrame(damRev, revU);
      expect(rf.frontEase).toBeCloseTo(ff.frontEase, 2);
      expect(rf.motionSamples[0].gridX).toBeCloseTo(ff.motionSamples[0].gridX, 2);
    }

    expect(computeTimelineTravelDurationMs(7)).toBe(650 + 1 * TRAVEL_EXTRA_WASH_MS);
    expect(computeTimelineTravelDurationMs(10)).toBe(650 + 4 * TRAVEL_EXTRA_WASH_MS);
    const fwd10 = buildNavigationTransitionPlan(lvl11, prog, 0, 10);
    const rev10 = buildNavigationTransitionPlan(lvl11, prog, 10, 0);
    expect(fwd10.totalDurationMs).toBe(970);
    expect(rev10.totalDurationMs).toBe(970);
  });

  it('retargets mid-travel with a fresh budget, exact live canonicalU start, and zero snap/queue', () => {
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 4, 4, 0).next;
    for (const dir of ['E', 'S', 'W', 'N', 'E', 'S'] as const) {
      prog = addWash(prog, 'water', dir).next;
    }

    const initial = buildNavigationTransitionPlan(lvl11, prog, 0, 6);
    const wash2 = initial.steps[2] as RecordedWashStep;
    const reversed = retargetNavigationPlan(lvl11, prog, wash2, 0.42, 0);
    expect(reversed.targetTurn).toBe(0);
    expect(reversed.totalDurationMs).toBe(650);
    expect(reversed.steps[0].direction).toBe('reverse');
    expect(reversed.steps[0].startU).toBeCloseTo(0.42, 5);
    expect(
      computeCanonicalProgress(0, getStepDurationMs(reversed.steps[0]), 'reverse', reversed.steps[0].startU)
    ).toBeCloseTo(0.42, 5);
  });
});
