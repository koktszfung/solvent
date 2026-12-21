import {
  BoardState,
  CORNER_INK_ORDER,
  LevelDef,
  PigmentMotion,
  RunAction,
} from './types';
import { simulateWash } from './simulator';
import {
  ProgramDrop,
  ProgramState,
  deriveBoardAtTurn,
  deriveBoardBeforeTurnDrops,
} from './timeline';

/** Slower, savoury base wash timing so capillary smears & pigment separation linger cleanly */
export const BASE_WASH_SWEEP_MS = 720;
export const BASE_WASH_FADE_MS = 320;
export const BASE_WASH_TOTAL_MS = BASE_WASH_SWEEP_MS + BASE_WASH_FADE_MS;

/** Drop-landing / drop-unlanding beat duration */
export const BASE_DROP_BEAT_MS = 320;

/** Short breathing beat between consecutive steps during multi-step playback */
export const INTER_STEP_BEAT_MS = 160;

/** Short settle before & after Finish Playback */
export const FINISH_PRE_SETTLE_MS = 320;
export const FINISH_POST_SETTLE_MS = 180;

export type PlaybackDirection = 'forward' | 'reverse';

export interface RecordedWashStep {
  kind: 'wash';
  washIndex: number;
  run: RunAction;
  /** Board at turn `washIndex` (before wash sweeps) */
  preBoard: BoardState;
  /** Board right after wash `washIndex` settles (before `washIndex + 1` drops land) */
  postWashBoard: BoardState;
  /** Deterministic forward pigment motions recorded from `simulateWash(preBoard, run)` */
  motions: PigmentMotion[];
  hitAnyWax: boolean;
  hasDeepResult: boolean;
  direction: PlaybackDirection;
  sweepDurationMs: number;
  fadeDurationMs: number;
  /** Turn playhead holds after this step finishes */
  targetTurnAfter: number;
}

export interface RecordedDropBeatStep {
  kind: 'drop-beat';
  turnIndex: number;
  drops: ProgramDrop[];
  /** Board immediately BEFORE `drops` enter the paper */
  baseBoard: BoardState;
  /** Board immediately AFTER `drops` enter the paper */
  afterBoard: BoardState;
  direction: PlaybackDirection;
  durationMs: number;
  /** Turn playhead holds after this step finishes */
  targetTurnAfter: number;
}

export type PlaybackStep = RecordedWashStep | RecordedDropBeatStep;

export interface WashMotionSample {
  motion: PigmentMotion;
  /** Continuous grid-space X position (cell index, 0..cols-1) */
  gridX: number;
  /** Continuous grid-space Y position (cell index, 0..rows-1) */
  gridY: number;
  /** Local motion interpolation progress in [0..1] (0 = origin, 1 = destination) */
  localP: number;
}

export interface WashFrameEvaluation {
  canonicalU: number;
  sweepT: number;
  fadeT: number;
  frontEase: number;
  frontAlpha: number;
  trailAlpha: number;
  inSettledPhase: boolean;
  motionSamples: WashMotionSample[];
}

export interface DropBeatFrameEvaluation {
  canonicalU: number;
  scale: number;
  alpha: number;
  rippleProgress: number;
}

export function easeOutCubic(t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Multi-wash rewind speed scaling:
 * - 1-wash Prev runs at 1.0x (exact same base speed as Next/Play forward!).
 * - Longer multi-wash rewinds speed up smoothly per wash so T7->T1 is brisk, never teleported.
 */
export function computeRewindSpeedScale(washSteps: number): number {
  if (washSteps <= 1) return 1;
  return Math.min(2.2, 1 + (washSteps - 1) * 0.25);
}

/**
 * Maps elapsed step playback time onto canonical forward parameter `u` in [0..1]:
 * - forward: u goes 0 -> 1
 * - reverse: u goes 1 -> 0 (exact frame-for-frame temporal inverse)
 */
export function computeCanonicalProgress(
  elapsedMs: number,
  totalDurationMs: number,
  direction: PlaybackDirection
): number {
  const raw =
    totalDurationMs <= 0
      ? 1
      : Math.max(0, Math.min(1, elapsedMs / totalDurationMs));
  return direction === 'forward' ? raw : 1 - raw;
}

export function getStepDurationMs(step: PlaybackStep): number {
  if (step.kind === 'wash') {
    return step.sweepDurationMs + step.fadeDurationMs;
  }
  return step.durationMs;
}

/**
 * Pure frame evaluator for a wash step as a function of canonical forward time `canonicalU` in [0..1].
 * Because BOTH forward and reverse playback evaluate this exact function (with `canonicalU` going
 * 0->1 forward and 1->0 reverse), forward and reverse animations are exact temporal inverses:
 * - Trails grow from origin->cur forward, and retract from cur->origin in reverse.
 * - Pigments retrace their exact forward paths (including wax/edge clamping) backwards.
 * - Deep/merged spots merge at sweepT=1 forward and split apart cleanly below sweepT=1 in reverse.
 * - Solvent meniscus sweeps across forward and recedes back to its entry edge in reverse.
 */
export function evaluateWashFrame(
  step: RecordedWashStep,
  canonicalU: number
): WashFrameEvaluation {
  const u = Math.max(0, Math.min(1, canonicalU));
  const totalMs = Math.max(1, step.sweepDurationMs + step.fadeDurationMs);
  const sweepEndU = step.sweepDurationMs / totalMs;

  const sweepT = sweepEndU <= 0 ? 1 : Math.min(1, u / sweepEndU);
  const fadeT =
    u <= sweepEndU || sweepEndU >= 1
      ? 0
      : Math.min(1, (u - sweepEndU) / (1 - sweepEndU));

  const frontEase = easeOutCubic(sweepT);
  const frontAlpha = 1 - fadeT;
  const trailAlpha = (1 - easeOutCubic(fadeT)) * 0.46;
  const inSettledPhase = sweepT >= 1;

  const cols = step.preBoard.width;
  const rows = step.preBoard.height;

  const motionSamples: WashMotionSample[] = step.motions.map((m) => {
    const startFrac =
      step.run.dir === 'E'
        ? m.fromX / cols
        : step.run.dir === 'W'
          ? (cols - 1 - m.fromX) / cols
          : step.run.dir === 'S'
            ? m.fromY / rows
            : (rows - 1 - m.fromY) / rows;

    const triggerT = startFrac * 0.35;
    const localRaw =
      sweepT <= triggerT ? 0 : Math.min(1, (sweepT - triggerT) / (1 - triggerT));
    const localP = easeOutCubic(localRaw);

    return {
      motion: m,
      gridX: m.fromX + (m.toX - m.fromX) * localP,
      gridY: m.fromY + (m.toY - m.fromY) * localP,
      localP,
    };
  });

  return {
    canonicalU: u,
    sweepT,
    fadeT,
    frontEase,
    frontAlpha,
    trailAlpha,
    inSettledPhase,
    motionSamples,
  };
}

/**
 * Pure frame evaluator for a drop-landing / drop-unlanding beat at canonical forward time `u` in [0..1].
 * Forward (0->1): drop blooms onto the paper with an expanding ink ripple.
 * Reverse (1->0): drop shrinks and un-lands back into a translucent ghost.
 */
export function evaluateDropBeatFrame(canonicalU: number): DropBeatFrameEvaluation {
  const u = Math.max(0, Math.min(1, canonicalU));
  const eased = easeOutCubic(u);
  return {
    canonicalU: u,
    scale: 0.28 + 0.72 * eased,
    alpha: 0.16 + 0.84 * eased,
    rippleProgress: u,
  };
}

function getSortedTurnDrops(state: ProgramState, turnIndex: number): ProgramDrop[] {
  return state.drops
    .filter((d) => d.turn === turnIndex)
    .sort(
      (a, b) =>
        a.y - b.y ||
        a.x - b.x ||
        CORNER_INK_ORDER.indexOf(a.ink) - CORNER_INK_ORDER.indexOf(b.ink)
    );
}

/**
 * Record the exact deterministic wash step for `program.washes[washIndex]`.
 */
export function recordWashStep(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  program: ProgramState,
  washIndex: number,
  direction: PlaybackDirection,
  speedScale = 1
): RecordedWashStep {
  const w = program.washes[washIndex];
  const run: RunAction = { type: 'run', solvent: w.solvent, dir: w.dir };
  const preBoard = deriveBoardAtTurn(level, program, washIndex);
  const res = simulateWash(preBoard, run);
  const hasDeepResult = res.nextBoard.cells.some(
    (c) => c.B >= 2 || c.P >= 2 || c.Y >= 2
  );
  const scale = Math.max(0.25, speedScale);

  return {
    kind: 'wash',
    washIndex,
    run,
    preBoard,
    postWashBoard: res.nextBoard,
    motions: res.motions,
    hitAnyWax: res.hitAnyWax,
    hasDeepResult,
    direction,
    sweepDurationMs: Math.round(BASE_WASH_SWEEP_MS / scale),
    fadeDurationMs: Math.round(BASE_WASH_FADE_MS / scale),
    targetTurnAfter: direction === 'forward' ? washIndex + 1 : washIndex,
  };
}

/**
 * Record a drop-landing (forward) or drop-unlanding (reverse) beat for drops placed in `turnIndex`.
 */
export function recordDropBeatStep(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  program: ProgramState,
  turnIndex: number,
  direction: PlaybackDirection,
  speedScale = 1
): RecordedDropBeatStep | null {
  const drops = getSortedTurnDrops(program, turnIndex);
  if (drops.length === 0) return null;

  const baseBoard = deriveBoardBeforeTurnDrops(level, program, turnIndex);
  const afterBoard = deriveBoardAtTurn(level, program, turnIndex);
  const scale = Math.max(0.25, speedScale);

  return {
    kind: 'drop-beat',
    turnIndex,
    drops,
    baseBoard,
    afterBoard,
    direction,
    durationMs: Math.round(BASE_DROP_BEAT_MS / scale),
    targetTurnAfter: turnIndex,
  };
}

/**
 * Build forward transition steps from `fromTurn` to `toTurn` (where `toTurn > fromTurn`).
 * Each wash is followed by a drop-beat whenever drops enter the paper in the arrival turn.
 */
export function buildForwardTransitionSteps(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  program: ProgramState,
  fromTurn: number,
  toTurn: number,
  speedScale = 1
): PlaybackStep[] {
  const start = Math.max(0, Math.min(program.washes.length, fromTurn));
  const end = Math.max(start, Math.min(program.washes.length, toTurn));
  const steps: PlaybackStep[] = [];

  for (let w = start; w < end; w++) {
    steps.push(recordWashStep(level, program, w, 'forward', speedScale));
    const dropBeat = recordDropBeatStep(level, program, w + 1, 'forward', speedScale);
    if (dropBeat) {
      steps.push(dropBeat);
    }
  }
  return steps;
}

/**
 * Build exact time-reversed transition steps from `fromTurn` down to `toTurn` (where `toTurn < fromTurn`).
 * - Reverses washes in strict reverse order (last wash first).
 * - Un-lands any drops in `turn w + 1` BEFORE reversing wash `w`.
 * - Single-wash Prev uses base speed (1.0x), matching Next/Play as exact temporal inverse.
 * - Multi-wash rewind scales speed gently per wash via `computeRewindSpeedScale`.
 */
export function buildReverseTransitionSteps(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  program: ProgramState,
  fromTurn: number,
  toTurn: number,
  speedScaleOverride?: number
): PlaybackStep[] {
  const start = Math.max(0, Math.min(program.washes.length, fromTurn));
  const end = Math.max(0, Math.min(start, toTurn));
  const washCount = start - end;
  if (washCount <= 0) return [];

  const speedScale = speedScaleOverride ?? computeRewindSpeedScale(washCount);
  const steps: PlaybackStep[] = [];

  for (let w = start - 1; w >= end; w--) {
    const unlandBeat = recordDropBeatStep(level, program, w + 1, 'reverse', speedScale);
    if (unlandBeat) {
      steps.push(unlandBeat);
    }
    steps.push(recordWashStep(level, program, w, 'reverse', speedScale));
  }
  return steps;
}

/**
 * Build the complete programme playback sequence from blank paper:
 * Turn 0 drops land -> Wash 0 smears -> Turn 1 drops land -> ... -> final turn drops land
 * (including Still Life's unwashed final drop landing last!).
 */
export function buildFullProgramPlaybackSteps(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  program: ProgramState,
  speedScale = 1
): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  const t0Drops = recordDropBeatStep(level, program, 0, 'forward', speedScale);
  if (t0Drops) {
    steps.push(t0Drops);
  }
  if (program.washes.length > 0) {
    steps.push(
      ...buildForwardTransitionSteps(level, program, 0, program.washes.length, speedScale)
    );
  }
  return steps;
}
