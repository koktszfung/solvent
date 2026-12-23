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

describe('Saturation timeline engine (disjoint drops, queuing traces, scoped preview)', () => {
  const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
  const lvl12 = CAMPAIGN_LEVELS.find((l) => l.id === '1-2')!;
  const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
  const lvl24 = CAMPAIGN_LEVELS.find((l) => l.id === '2-4')!; // Slipstream: G B5 | W→ | O B5 | W→
  const lvl25 = CAMPAIGN_LEVELS.find((l) => l.id === '2-5')!; // Still Life
  const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!; // The Dam (wax F5)
  const lvl53 = CAMPAIGN_LEVELS.find((l) => l.id === '5-3')!; // Underpainting (printed D5:B)
  const lvl55 = CAMPAIGN_LEVELS.find((l) => l.id === '5-5')!; // Sluice (chain queue)
  const lvl63 = CAMPAIGN_LEVELS.find((l) => l.id === '6-3')!; // Distillation (Finale)

  it('enforces disjoint drop legality (replacing same-ink-same-cell) and allows same-cell drops across turns after wash clears', () => {
    const [bx, by] = parseCoord('B5');
    let prog = createInitialProgram();

    // T0: drop G at B5 -> legal
    const g = addDrop(prog, 'G', bx, by, 0, lvl24);
    expect(g.drop).not.toBeNull();
    prog = g.next;

    // T0: dropping O (P+Y) on B5 while G (B+Y) is still there -> rejected for Y overlap!
    const overlapSameTurn = addDrop(prog, 'O', bx, by, 0, lvl24);
    expect(overlapSameTurn.drop).toBeNull();
    expect(overlapSameTurn.rejectedReason).toContain('Yellow');

    // Add wash Water E -> B5 clears!
    prog = addWash(prog, 'water', 'E', undefined, lvl24).next;
    expect(getTurnCount(prog)).toBe(2);

    // T1: dropping O (or even G again!) on cleared B5 is LEGAL!
    const gAgainLater = addDrop(prog, 'G', bx, by, 1, lvl24);
    expect(gAgainLater.drop).not.toBeNull();

    const oLater = addDrop(prog, 'O', bx, by, 1, lvl24);
    expect(oLater.drop).not.toBeNull();
    prog = oLater.next;

    // Deleting wash 0 would merge T0 (G at B5) and T1 (O at B5) -> rejected!
    const delBlocked = deleteWash(prog, prog.washes[0].id, lvl24);
    expect(delBlocked.removed).toBe(false);
    expect(delBlocked.rejectedReason).toContain('Yellow');

    prog = addWash(prog, 'water', 'E', undefined, lvl24).next;
    expect(getProgramMoveCount(prog)).toBe(4);
    expect(isProgramSolved(lvl24, prog)).toBe(true);
  });

  it('allows complementary drop onto printed pigment (5-3 Underpainting) and rejects overlapping ink', () => {
    const [dx, dy] = parseCoord('D5');
    const prog = createInitialProgram();

    // Printed B is on D5: Black, Green, Purple all overlap Blue -> rejected!
    expect(addDrop(prog, 'K', dx, dy, 0, lvl53).drop).toBeNull();
    expect(addDrop(prog, 'G', dx, dy, 0, lvl53).drop).toBeNull();
    expect(addDrop(prog, 'V', dx, dy, 0, lvl53).drop).toBeNull();

    // Orange (P+Y) is disjoint from printed B -> legal!
    const o = addDrop(prog, 'O', dx, dy, 0, lvl53);
    expect(o.drop).not.toBeNull();
    let solvedProg = addWash(o.next, 'water', 'E', undefined, lvl53).next;
    solvedProg = addWash(solvedProg, 'ethanol', 'S', undefined, lvl53).next;
    expect(isProgramSolved(lvl53, solvedProg)).toBe(true);
  });

  it('traces drops and contributing cells accurately through saturation queuing (5-5 Sluice)', () => {
    const [cx, cy] = parseCoord('C5');
    const [dx, dy] = parseCoord('D5');
    let prog = createInitialProgram();
    const g = addDrop(prog, 'G', cx, cy, 0, lvl55);
    prog = g.next;
    const o = addDrop(prog, 'O', dx, dy, 0, lvl55);
    prog = o.next;
    prog = addWash(prog, 'water', 'E', undefined, lvl55).next;
    prog = addWash(prog, 'water', 'S', undefined, lvl55).next;

    expect(isProgramSolved(lvl55, prog)).toBe(true);

    // G's Y was chain-queued at E5 on wash 1, then moved full speed to E8 on wash 2!
    const gTrace = traceDropThroughProgram(lvl55, prog, g.drop!.id);
    expect(gTrace).not.toBeNull();
    const [e8x, e8y] = parseCoord('E8');
    expect(gTrace!.finalPositions.some((p) => p.pigment === 'Y' && p.x === e8x && p.y === e8y)).toBe(true);
    expect(gTrace!.segments.some((s) => s.pigment === 'Y' && s.hitQueue)).toBe(true);

    // E8 is contributed by G; G8 came from printed G5:Y (owner null -> 0 player drops)
    expect(getDropsContributingToCell(lvl55, prog, e8x, e8y).map((d) => d.id)).toEqual([g.drop!.id]);
    const [g8x, g8y] = parseCoord('G8');
    expect(getDropsContributingToCell(lvl55, prog, g8x, g8y)).toEqual([]);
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

  it('solves 6-3 Distillation at par 5 and supports editing, swapping, regrouping, and deleting', () => {
    const [c4x, c4y] = parseCoord('C4');
    const [b4x, b4y] = parseCoord('B4');
    const [e3x, e3y] = parseCoord('E3');

    let prog = createInitialProgram();
    const k = addDrop(prog, 'K', b4x, b4y, 0, lvl63);
    prog = k.next;
    const w0 = addWash(prog, 'water', 'E', undefined, lvl63);
    prog = w0.next;
    const o = addDrop(prog, 'O', e3x, e3y, 1, lvl63);
    prog = o.next;
    const w1 = addWash(prog, 'ethanol', 'S', undefined, lvl63);
    prog = w1.next;
    const w2 = addWash(prog, 'water', 'N', undefined, lvl63);
    prog = w2.next;

    expect(isProgramSolved(lvl63, prog)).toBe(false);

    const moved = moveDropCell(prog, k.drop!.id, c4x, c4y, lvl63);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w2.wash!.id, { dir: 'W' }, lvl63).next;
    expect(isProgramSolved(lvl63, prog)).toBe(true);
    expect(getProgramMoveCount(prog)).toBe(5);

    // Auxiliary operations
    expect(moveDropTurn(prog, o.drop!.id, 2, lvl63).changed).toBe(true);
    expect(changeDropInk(prog, o.drop!.id, 'G', lvl63).changed).toBe(true);
    expect(shiftWashGate(prog, 0, 1, lvl63).changed).toBe(true);
    expect(swapWashes(prog, 1, 2, lvl63).changed).toBe(true);
    expect(reorderWash(prog, 0, 2, lvl63).changed).toBe(true);
    expect(deleteDrop(prog, o.drop!.id).removed).toBe(true);
    expect(deriveBoardBeforeTurnDrops(lvl63, prog, 1).cells[2 * 9 + 4]).toEqual({
      B: false,
      P: false,
      Y: false,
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

    // New wash smear (buildForwardTransitionSteps) unchanged at BASE_WASH_TOTAL_MS
    const newWash = buildForwardTransitionSteps(lvl25, sl, 0, 1, 1);
    expect(getStepDurationMs(newWash[0])).toBe(BASE_WASH_TOTAL_MS);

    // Play (buildFullProgramPlaybackSteps) unchanged at 1.0x
    const full = buildFullProgramPlaybackSteps(lvl25, sl, 1);
    expect(full.map((s) => (s.kind === 'wash' ? `W${s.washIndex}` : `D:T${s.turnIndex}`))).toEqual([
      'D:T0',
      'W0',
      'W1',
      'D:T2',
    ]);
    expect(getStepDurationMs(full[1])).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(full[2])).toBe(BASE_WASH_TOTAL_MS);

    // Finish Replay unchanged: earlier wash 1.0x, final wash ~0.6x, trailing drop last!
    const finish = buildFinishReplaySteps(lvl25, sl);
    expect(getStepDurationMs(finish[1])).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(finish[2])).toBeCloseTo(
      BASE_WASH_TOTAL_MS / FINISH_FINAL_WASH_SPEED_SCALE,
      -1
    );
    expect(finish[3].kind).toBe('drop-beat');
  });

  it('enforces constant ~650ms travel duration for 1, 2, 4, and 6 washes (both directions, Prev/Next match) and scales +80ms/wash beyond 6 (synthetic 10-wash)', () => {
    // Build a synthetic 10-wash programme with intermediate drops on a blank 9x9 board
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 4, 4, 0).next;
    const dirs = ['E', 'W', 'S', 'N', 'E', 'W', 'S', 'N', 'E', 'W'] as const;
    for (let i = 0; i < 10; i++) {
      prog = addWash(prog, i % 2 === 0 ? 'water' : 'ethanol', dirs[i]).next;
      if (i === 2) prog = addDrop(prog, 'G', 1, 1, 3).next;
      if (i === 5) prog = addDrop(prog, 'O', 7, 7, 6).next;
    }

    // 1, 2, 4, 6 washes: ~650ms BOTH forward and reverse, NO per-wash floor!
    for (const dist of [1, 2, 4, 6]) {
      expect(computeTimelineTravelDurationMs(dist)).toBe(TRAVEL_BASE_DURATION_MS);

      const fwd = buildNavigationTransitionPlan(lvl11, prog, 0, dist);
      const rev = buildNavigationTransitionPlan(lvl11, prog, dist, 0);

      expect(fwd.totalDurationMs).toBe(TRAVEL_BASE_DURATION_MS);
      expect(rev.totalDurationMs).toBe(TRAVEL_BASE_DURATION_MS);
      expect(getNavigationPlanTotalMs(fwd.steps)).toBe(TRAVEL_BASE_DURATION_MS);
      expect(getNavigationPlanTotalMs(rev.steps)).toBe(TRAVEL_BASE_DURATION_MS);

      // Must include every wash along the path (never teleports!)
      expect(fwd.steps.filter((s) => s.kind === 'wash').length).toBe(dist);
      expect(rev.steps.filter((s) => s.kind === 'wash').length).toBe(dist);
    }

    // Prev / Next (1 wash forward vs 1 wash reverse) match at 650ms!
    const nextPlan = buildNavigationTransitionPlan(lvl41, prog, 0, 1);
    const prevPlan = buildNavigationTransitionPlan(lvl41, prog, 1, 0);
    expect(nextPlan.totalDurationMs).toBe(650);
    expect(prevPlan.totalDurationMs).toBe(650);

    // Exact time-reversal verification on 4-1 The Dam (wax-clamped Yellow retracts cleanly)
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

    // Beyond 6 washes: 650 + (n - 6) * 80 -> 10 washes = 970ms!
    expect(computeTimelineTravelDurationMs(7)).toBe(650 + 1 * TRAVEL_EXTRA_WASH_MS);
    expect(computeTimelineTravelDurationMs(10)).toBe(650 + 4 * TRAVEL_EXTRA_WASH_MS);
    const fwd10 = buildNavigationTransitionPlan(lvl11, prog, 0, 10);
    const rev10 = buildNavigationTransitionPlan(lvl11, prog, 10, 0);
    expect(fwd10.totalDurationMs).toBe(970);
    expect(rev10.totalDurationMs).toBe(970);
    expect(fwd10.steps.filter((s) => s.kind === 'wash').length).toBe(10);
    expect(rev10.steps.filter((s) => s.kind === 'wash').length).toBe(10);
  });

  it('retargets mid-travel with a fresh budget, exact live canonicalU start, and zero snap/queue', () => {
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 4, 4, 0).next;
    for (const dir of ['E', 'S', 'W', 'N', 'E', 'S'] as const) {
      prog = addWash(prog, 'water', dir).next;
    }

    const initial = buildNavigationTransitionPlan(lvl11, prog, 0, 6);
    const wash2 = initial.steps[2] as RecordedWashStep; // washIndex = 2, going forward
    expect(wash2.kind).toBe('wash');
    expect(wash2.washIndex).toBe(2);

    // Mid-wash at canonicalU = 0.42, user clicks T1 (reversing direction!)
    const reversed = retargetNavigationPlan(lvl11, prog, wash2, 0.42, 0);
    expect(reversed.targetTurn).toBe(0);
    expect(reversed.totalDurationMs).toBe(650); // fresh budget!
    expect(reversed.steps[0].kind).toBe('wash');
    expect(reversed.steps[0].direction).toBe('reverse');
    expect(reversed.steps[0].startU).toBeCloseTo(0.42, 5);
    // At elapsed=0 of retargeted step, canonicalU === 0.42 (ZERO visual snap!)
    expect(
      computeCanonicalProgress(0, getStepDurationMs(reversed.steps[0]), 'reverse', reversed.steps[0].startU)
    ).toBeCloseTo(0.42, 5);
    expect(reversed.steps.filter((s) => s.kind === 'wash').map((s) => (s as RecordedWashStep).washIndex)).toEqual([
      2, 1, 0,
    ]);

    // Mid-wash at canonicalU = 0.42, user clicks T5 (continuing forward!)
    const extended = retargetNavigationPlan(lvl11, prog, wash2, 0.42, 5);
    expect(extended.targetTurn).toBe(5);
    expect(extended.totalDurationMs).toBe(650); // fresh budget!
    expect(extended.steps[0].direction).toBe('forward');
    expect(extended.steps[0].startU).toBeCloseTo(0.42, 5);
    expect(extended.steps.filter((s) => s.kind === 'wash').map((s) => (s as RecordedWashStep).washIndex)).toEqual([
      2, 3, 4,
    ]);
  });
});
