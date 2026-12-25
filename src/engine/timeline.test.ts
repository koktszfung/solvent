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

describe('Cap-at-3 stacking timeline engine (fluid editing, overflow cap, trailing drop, constant travel)', () => {
  const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
  const lvl12 = CAMPAIGN_LEVELS.find((l) => l.id === '1-2')!;
  const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
  const lvl32 = CAMPAIGN_LEVELS.find((l) => l.id === '3-2')!; // Slipstream: G B5 | W-> | O B5 | W->
  const lvl34 = CAMPAIGN_LEVELS.find((l) => l.id === '3-4')!; // Still Life (trailing drop)
  const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!; // The Dam (wax F5)
  const lvl61 = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!; // The Funnel (<=3 wax overflow)
  const lvl75 = CAMPAIGN_LEVELS.find((l) => l.id === '7-5')!; // Chromatograph (Grand Finale)

  it('allows stacking different bottles in same cell/turn and same bottle in later turns, refusing ONLY wax and exact duplicates', () => {
    const [bx, by] = parseCoord('B5');
    let prog = createInitialProgram();

    // T0: drop G at B5 -> legal
    const g = addDrop(prog, 'G', bx, by, 0, lvl32);
    expect(g.drop).not.toBeNull();
    prog = g.next;

    // T0: exact duplicate G at B5 in T0 -> REFUSED!
    const exactDup = addDrop(prog, 'G', bx, by, 0, lvl32);
    expect(exactDup.drop).toBeNull();
    expect(exactDup.legality?.reason).toBe('duplicate');

    // T0: different bottle O at B5 in SAME turn -> LEGAL (stacks Y to 2!)
    const diffBottleSameTurn = addDrop(prog, 'O', bx, by, 0, lvl32);
    expect(diffBottleSameTurn.drop).not.toBeNull();
    expect(deriveBoardAtTurn(lvl32, diffBottleSameTurn.next, 0).cells[by * 9 + bx]).toEqual({
      B: 1,
      P: 1,
      Y: 2,
    });

    // Add wash Water E, then drop G AGAIN at B5 in T1 -> LEGAL!
    prog = addWash(prog, 'water', 'E', undefined, lvl32).next;
    expect(getTurnCount(prog)).toBe(2);
    const gLater = addDrop(prog, 'G', bx, by, 1, lvl32);
    expect(gLater.drop).not.toBeNull();

    // Deleting wash 0 when T0 has G B5 and T1 has G B5 would create an exact duplicate -> REFUSED as no-op!
    const delDupBlocked = deleteWash(gLater.next, gLater.next.washes[0].id, lvl32);
    expect(delDupBlocked.removed).toBe(false);
    expect(delDupBlocked.next).toBe(gLater.next);

    // Retiming T1 G B5 into T0 where G B5 already sits -> REFUSED as no-op!
    const retimeDupBlocked = moveDropTurn(gLater.next, gLater.drop!.id, 0, lvl32);
    expect(retimeDupBlocked.changed).toBe(false);

    // Deleting wash 0 when T0 has G B5 and T1 has O B5 is LEGAL (different bottles stack cleanly!)
    const oLater = addDrop(prog, 'O', bx, by, 1, lvl32);
    expect(oLater.drop).not.toBeNull();
    const delAllowed = deleteWash(oLater.next, oLater.next.washes[0].id, lvl32);
    expect(delAllowed.removed).toBe(true);

    // Complete 3-2 Slipstream solution
    const solved32 = addWash(oLater.next, 'water', 'E', undefined, lvl32).next;
    expect(getProgramMoveCount(solved32)).toBe(4);
    expect(isProgramSolved(lvl32, solved32)).toBe(true);
  });

  it('tracks ALL 4 contributing drops accurately across <=3 cap overflow (6-1 The Funnel)', () => {
    const [e5x, e5y] = parseCoord('E5');
    let prog = createInitialProgram();
    const ids: number[] = [];
    for (const coord of ['B2', 'B3', 'B4', 'B5']) {
      const [x, y] = parseCoord(coord);
      const res = addDrop(prog, 'G', x, y, 0, lvl61);
      expect(res.drop).not.toBeNull();
      ids.push(res.drop!.id);
      prog = res.next;
    }
    prog = addWash(prog, 'water', 'E', undefined, lvl61).next;
    prog = addWash(prog, 'water', 'S', undefined, lvl61).next;

    expect(isProgramSolved(lvl61, prog)).toBe(true);
    expect(deriveBoardAtTurn(lvl61, prog).cells[e5y * 9 + e5x]).toEqual({ B: 0, P: 0, Y: 3 });

    // All 4 Green drops contributed Yellow to capped E5:Y3!
    const contributorsE5 = getDropsContributingToCell(lvl61, prog, e5x, e5y).map((d) => d.id);
    expect(contributorsE5).toEqual(ids);

    const trace0 = traceDropThroughProgram(lvl61, prog, ids[0]);
    const trace3 = traceDropThroughProgram(lvl61, prog, ids[3]);
    expect(trace0).not.toBeNull();
    expect(trace3).not.toBeNull();
    expect(trace0!.segments.some((s) => s.pigment === 'Y' && s.hitCap && s.hitStack)).toBe(true);
    expect(trace3!.segments.some((s) => s.pigment === 'Y' && s.hitCap && s.hitWax)).toBe(true);
    expect(trace0!.finalPositions.some((p) => p.pigment === 'Y' && p.x === e5x && p.y === e5y)).toBe(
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
    expect(preview11!.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });

    const [d7x, d7y] = parseCoord('D7');
    let p13 = createInitialProgram();
    p13 = addDrop(p13, 'G', d7x, d7y, 0, lvl13).next;
    expect(computeSingleDirectionPreview(lvl13, deriveBoardAtTurn(lvl13, p13, 0), 'water')).toBeNull();
  });

  it('solves 7-5 Chromatograph at par 7 and keeps all timeline edits fluid', () => {
    const [b2x, b2y] = parseCoord('B2');
    const [b3x, b3y] = parseCoord('B3');
    const [b4x, b4y] = parseCoord('B4');
    const [d2x, d2y] = parseCoord('D2');
    const [c2x, c2y] = parseCoord('C2');

    let prog = createInitialProgram();
    const o1 = addDrop(prog, 'O', b2x, b2y, 0, lvl75);
    prog = o1.next;
    prog = addDrop(prog, 'O', b3x, b3y, 0, lvl75).next;
    prog = addDrop(prog, 'O', b4x, b4y, 0, lvl75).next;
    prog = addWash(prog, 'water', 'E', undefined, lvl75).next;
    // Place late Purple slightly off at C2 first, then slide to D2
    const v = addDrop(prog, 'V', c2x, c2y, 1, lvl75);
    expect(v.drop).not.toBeNull();
    prog = v.next;
    prog = addWash(prog, 'ethanol', 'S', undefined, lvl75).next;
    const w2 = addWash(prog, 'water', 'N', undefined, lvl75);
    prog = w2.next;

    expect(isProgramSolved(lvl75, prog)).toBe(false);

    const moved = moveDropCell(prog, v.drop!.id, d2x, d2y, lvl75);
    expect(moved.changed).toBe(true);
    prog = moved.next;
    prog = updateWash(prog, w2.wash!.id, { dir: 'W' }, lvl75).next;
    expect(isProgramSolved(lvl75, prog)).toBe(true);
    expect(getProgramMoveCount(prog)).toBe(7);

    // Every non-duplicate timeline edit succeeds cleanly without artificial limits
    expect(moveDropTurn(prog, v.drop!.id, 0, lvl75).changed).toBe(true);
    expect(changeDropInk(prog, v.drop!.id, 'K', lvl75).changed).toBe(true);
    expect(shiftWashGate(prog, 1, -1, lvl75).changed).toBe(true);
    expect(swapWashes(prog, 0, 1, lvl75).changed).toBe(true);
    expect(reorderWash(prog, 0, 2, lvl75).changed).toBe(true);
    expect(deleteDrop(prog, v.drop!.id).removed).toBe(true);
    // Before T1 drops land, D2 already has resting P=1 from O B2 -> water E
    expect(deriveBoardBeforeTurnDrops(lvl75, prog, 1).cells[d2y * 9 + d2x]).toEqual({
      B: 0,
      P: 1,
      Y: 0,
    });
  });

  it('keeps Still Life (3-4) Finish Replay final wash slowed (~0.6x) and trailing drop last while Play stays natural 1x', () => {
    const [b2x, b2y] = parseCoord('B2');
    const [e3x, e3y] = parseCoord('E3');
    let sl = createInitialProgram();
    sl = addDrop(sl, 'K', b2x, b2y, 0, lvl34).next;
    sl = addWash(sl, 'water', 'E', undefined, lvl34).next;
    sl = addWash(sl, 'water', 'S', undefined, lvl34).next;
    sl = addDrop(sl, 'V', e3x, e3y, 2, lvl34).next;
    expect(isProgramSolved(lvl34, sl)).toBe(true);

    const newWash = buildForwardTransitionSteps(lvl34, sl, 0, 1, 1);
    expect(getStepDurationMs(newWash[0])).toBe(BASE_WASH_TOTAL_MS);

    const full = buildFullProgramPlaybackSteps(lvl34, sl, 1);
    expect(full.map((s) => (s.kind === 'wash' ? `W${s.washIndex}` : `D:T${s.turnIndex}`))).toEqual([
      'D:T0',
      'W0',
      'W1',
      'D:T2',
    ]);
    expect(getStepDurationMs(full[1])).toBe(BASE_WASH_TOTAL_MS);
    expect(getStepDurationMs(full[2])).toBe(BASE_WASH_TOTAL_MS);

    const finish = buildFinishReplaySteps(lvl34, sl);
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

    // Exact time-reversal verification on 5-1 The Dam
    let dam = createInitialProgram();
    const [c5x, c5y] = parseCoord('C5');
    dam = addDrop(dam, 'K', c5x, c5y, 0, lvl51).next;
    dam = addWash(dam, 'water', 'E', undefined, lvl51).next;
    const damFwd = buildNavigationTransitionPlan(lvl51, dam, 0, 1).steps[0] as RecordedWashStep;
    const damRev = buildNavigationTransitionPlan(lvl51, dam, 1, 0).steps[0] as RecordedWashStep;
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
