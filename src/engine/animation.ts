import {
  BoardState,
  PigmentMotion,
  RunAction,
} from './types';
import { simulateWash } from './simulator';
import {
  LevelBoardSpec,
  ProgramDrop,
  ProgramState,
  deriveBoardAtTurn,
  deriveBoardBeforeTurnDrops,
} from './timeline';

/** Natural forward wash timing (used for new wash smear, Play, and Finish Replay — unchanged!) */
export const BASE_WASH_SWEEP_MS = 720;
export const BASE_WASH_FADE_MS = 320;
export const BASE_WASH_TOTAL_MS = BASE_WASH_SWEEP_MS + BASE_WASH_FADE_MS;

/** Drop-landing / drop-unlanding beat duration */
export const BASE_DROP_BEAT_MS = 320;

/** Short breathing beat between consecutive steps during multi-step playback */
export const INTER_STEP_BEAT_MS = 160;

/** Constant-duration timeline navigation travel budget (<= 6 washes: 650ms; >6: +80ms/extra wash) */
export const TRAVEL_BASE_DURATION_MS = 650;
export const TRAVEL_CONSTANT_MAX_WASHES = 6;
export const TRAVEL_EXTRA_WASH_MS = 80;

/** Short settle before Finish Playback begins */
export const FINISH_PRE_SETTLE_MS = 220;
/** Hold + drying duration after the final step of Finish Replay before the solved banner appears */
export const FINISH_DRY_HOLD_MS = 820;
/** Duration over which target brackets fade out as Finish Replay starts */
export const FINISH_BRACKET_FADE_MS = 420;
/** Slowed speed multiplier (~0.6x) for the final wash of a Finish Replay performance */
export const FINISH_FINAL_WASH_SPEED_SCALE = 0.6;
/** Slightly slower, deliberate drop-landing beat for Still Life's unwashed final drop */
export const FINISH_FINAL_DROP_SPEED_SCALE = 0.78;
export const FINISH_POST_SETTLE_MS = FINISH_DRY_HOLD_MS;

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
  hitAnyQueue: boolean;
  direction: PlaybackDirection;
  sweepDurationMs: number;
  fadeDurationMs: number;
  /** Optional starting canonicalU in [0..1] when seamlessly retargeting mid-step */
  startU?: number;
  /** Optional post-step pause compressed inside navigation budget (defaults to 0 when set) */
  postBeatMs?: number;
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
  /** Optional starting canonicalU in [0..1] when seamlessly retargeting mid-step */
  startU?: number;
  /** Optional post-step pause compressed inside navigation budget */
  postBeatMs?: number;
  /** Turn playhead holds after this step finishes */
  targetTurnAfter: number;
}

export type PlaybackStep = RecordedWashStep | RecordedDropBeatStep;

export interface NavigationPlan {
  steps: PlaybackStep[];
  totalDurationMs: number;
  targetTurn: number;
}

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
 * Constant-duration timeline navigation budget:
 * - 1..6 washes (either direction): ~650ms total, beats compressed inside, no per-wash floor.
 * - Beyond 6 washes: 650ms + 80ms per extra wash.
 */
export function computeTimelineTravelDurationMs(washDistance: number): number {
  const d = Math.max(0, Math.round(washDistance));
  if (d <= 0) return 0;
  if (d <= TRAVEL_CONSTANT_MAX_WASHES) return TRAVEL_BASE_DURATION_MS;
  return TRAVEL_BASE_DURATION_MS + (d - TRAVEL_CONSTANT_MAX_WASHES) * TRAVEL_EXTRA_WASH_MS;
}

/**
 * Maps elapsed step playback time onto canonical forward parameter `u` in [0..1]:
 * - forward: u goes `startU ?? 0` -> 1
 * - reverse: u goes `startU ?? 1` -> 0 (exact frame-for-frame temporal inverse)
 */
export function computeCanonicalProgress(
  elapsedMs: number,
  totalDurationMs: number,
  direction: PlaybackDirection,
  startU?: number
): number {
  const raw =
    totalDurationMs <= 0
      ? 1
      : Math.max(0, Math.min(1, elapsedMs / totalDurationMs));
  const from = startU ?? (direction === 'forward' ? 0 : 1);
  const to = direction === 'forward' ? 1 : 0;
  return from + (to - from) * raw;
}

export function getStepDurationMs(step: PlaybackStep): number {
  if (step.kind === 'wash') {
    return step.sweepDurationMs + step.fadeDurationMs;
  }
  return step.durationMs;
}

export function getNavigationPlanTotalMs(steps: readonly PlaybackStep[]): number {
  let total = 0;
  for (const s of steps) {
    total += getStepDurationMs(s) + (s.postBeatMs ?? 0);
  }
  return total;
}

/**
 * Pure frame evaluator for a wash step as a function of canonical forward time `canonicalU` in [0..1].
 * Both forward (0->1) and reverse (1->0) evaluate this exact function for exact temporal inversion.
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
    .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);
}

/**
 * Record the exact deterministic saturation wash step for `program.washes[washIndex]`.
 */
export function recordWashStep(
  level: LevelBoardSpec,
  program: ProgramState,
  washIndex: number,
  direction: PlaybackDirection,
  speedScale = 1
): RecordedWashStep {
  const w = program.washes[washIndex];
  const run: RunAction = { type: 'run', solvent: w.solvent, dir: w.dir };
  const preBoard = deriveBoardAtTurn(level, program, washIndex);
  const res = simulateWash(preBoard, run);
  const scale = Math.max(0.25, speedScale);

  return {
    kind: 'wash',
    washIndex,
    run,
    preBoard,
    postWashBoard: res.nextBoard,
    motions: res.motions,
    hitAnyWax: res.hitAnyWax,
    hitAnyQueue: res.hitAnyQueue,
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
  level: LevelBoardSpec,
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
 * Compress a sequence of navigation steps + inter-step beats proportionally into an exact
 * total millisecond budget with NO per-wash floor.
 */
function compressNavigationStepsToBudget(
  rawSteps: PlaybackStep[],
  budgetMs: number,
  targetTurn: number
): NavigationPlan {
  if (rawSteps.length === 0 || budgetMs <= 0) {
    return { steps: [], totalDurationMs: 0, targetTurn };
  }

  // Assign proportional raw weights (including compressed breathing beats between washes)
  const sweepRatio = BASE_WASH_SWEEP_MS / BASE_WASH_TOTAL_MS;
  const rawStepWeights: number[] = [];
  const rawBeatWeights: number[] = [];

  for (let i = 0; i < rawSteps.length; i++) {
    const s = rawSteps[i];
    const next = rawSteps[i + 1];

    const startU = s.startU ?? (s.direction === 'forward' ? 0 : 1);
    const endU = s.direction === 'forward' ? 1 : 0;
    const spanFrac = Math.max(0.05, Math.abs(endU - startU));

    const baseDur = s.kind === 'wash' ? BASE_WASH_TOTAL_MS : BASE_DROP_BEAT_MS;
    rawStepWeights.push(baseDur * spanFrac);

    if (!next) {
      rawBeatWeights.push(0);
    } else {
      const immediatePair =
        (s.kind === 'wash' &&
          s.direction === 'forward' &&
          next.kind === 'drop-beat' &&
          next.turnIndex === s.washIndex + 1) ||
        (s.kind === 'drop-beat' &&
          s.direction === 'reverse' &&
          next.kind === 'wash' &&
          next.washIndex === s.turnIndex - 1);
      rawBeatWeights.push(immediatePair ? 0 : INTER_STEP_BEAT_MS * 0.45);
    }
  }

  let rawTotal = 0;
  for (let i = 0; i < rawSteps.length; i++) {
    rawTotal += rawStepWeights[i] + rawBeatWeights[i];
  }
  const scale = budgetMs / Math.max(1, rawTotal);

  const scaledSteps: PlaybackStep[] = [];
  let runningTotal = 0;

  for (let i = 0; i < rawSteps.length; i++) {
    const s = rawSteps[i];
    const isLast = i === rawSteps.length - 1;
    const beatMs = isLast ? 0 : Math.round(rawBeatWeights[i] * scale);
    const stepMs = isLast
      ? Math.max(1, budgetMs - runningTotal)
      : Math.max(1, Math.round(rawStepWeights[i] * scale));

    if (s.kind === 'wash') {
      const sweepMs = Math.max(1, Math.round(stepMs * sweepRatio));
      const fadeMs = Math.max(0, stepMs - sweepMs);
      scaledSteps.push({
        ...s,
        sweepDurationMs: sweepMs,
        fadeDurationMs: fadeMs,
        postBeatMs: beatMs,
      });
    } else {
      scaledSteps.push({
        ...s,
        durationMs: stepMs,
        postBeatMs: beatMs,
      });
    }
    runningTotal += stepMs + beatMs;
  }

  return {
    steps: scaledSteps,
    totalDurationMs: getNavigationPlanTotalMs(scaledSteps),
    targetTurn,
  };
}

/**
 * Build a constant-duration navigation transition plan between any two turns `fromTurn` -> `toTurn`.
 * Used for timeline header clicks, Prev, and Next (NEVER for new wash smear, Play, or Finish Replay).
 * - Exact forward path when `toTurn > fromTurn`.
 * - Exact time-reversal when `toTurn < fromTurn`.
 * - Total duration = `computeTimelineTravelDurationMs(|toTurn - fromTurn|)` (~650ms up to 6 washes;
 *   650ms + 80ms per extra wash beyond 6).
 */
export function buildNavigationTransitionPlan(
  level: LevelBoardSpec,
  program: ProgramState,
  fromTurn: number,
  toTurn: number
): NavigationPlan {
  const start = Math.max(0, Math.min(program.washes.length, fromTurn));
  const end = Math.max(0, Math.min(program.washes.length, toTurn));
  const distance = Math.abs(end - start);
  if (distance === 0) {
    return { steps: [], totalDurationMs: 0, targetTurn: end };
  }

  const rawSteps: PlaybackStep[] = [];
  if (end > start) {
    for (let w = start; w < end; w++) {
      rawSteps.push(recordWashStep(level, program, w, 'forward', 1));
      const dropBeat = recordDropBeatStep(level, program, w + 1, 'forward', 1);
      if (dropBeat) rawSteps.push(dropBeat);
    }
  } else {
    for (let w = start - 1; w >= end; w--) {
      const unland = recordDropBeatStep(level, program, w + 1, 'reverse', 1);
      if (unland) rawSteps.push(unland);
      rawSteps.push(recordWashStep(level, program, w, 'reverse', 1));
    }
  }

  const budget = computeTimelineTravelDurationMs(distance);
  return compressNavigationStepsToBudget(rawSteps, budget, end);
}

/**
 * Seamlessly retarget an in-flight timeline navigation (or paused step) to `newTargetTurn`
 * with a FRESH constant-duration budget, starting from the exact live `currentCanonicalU`
 * with ZERO snap and ZERO queued backlog.
 */
export function retargetNavigationPlan(
  level: LevelBoardSpec,
  program: ProgramState,
  activeStep: PlaybackStep,
  currentCanonicalU: number,
  newTargetTurn: number
): NavigationPlan {
  const target = Math.max(0, Math.min(program.washes.length, newTargetTurn));
  const u = Math.max(0, Math.min(1, currentCanonicalU));
  const rawSteps: PlaybackStep[] = [];
  let washDistance = 0;

  if (activeStep.kind === 'wash') {
    const w = activeStep.washIndex;
    if (target > w) {
      // Forward from wash `w` at canonical `u` -> `target`
      washDistance = target - w;
      if (u < 0.995) {
        const partial = recordWashStep(level, program, w, 'forward', 1);
        partial.startU = u;
        rawSteps.push(partial);
      }
      const arrivalDrop = recordDropBeatStep(level, program, w + 1, 'forward', 1);
      if (arrivalDrop) rawSteps.push(arrivalDrop);
      for (let nextW = w + 1; nextW < target; nextW++) {
        rawSteps.push(recordWashStep(level, program, nextW, 'forward', 1));
        const d = recordDropBeatStep(level, program, nextW + 1, 'forward', 1);
        if (d) rawSteps.push(d);
      }
    } else {
      // Backward from wash `w` at canonical `u` -> `target` (target <= w)
      washDistance = w + 1 - target;
      if (u > 0.005) {
        const partial = recordWashStep(level, program, w, 'reverse', 1);
        partial.startU = u;
        rawSteps.push(partial);
      }
      for (let prevW = w - 1; prevW >= target; prevW--) {
        const unland = recordDropBeatStep(level, program, prevW + 1, 'reverse', 1);
        if (unland) rawSteps.push(unland);
        rawSteps.push(recordWashStep(level, program, prevW, 'reverse', 1));
      }
    }
  } else {
    // Active step is a drop-beat at `t = activeStep.turnIndex`
    const t = activeStep.turnIndex;
    if (target >= t) {
      washDistance = Math.max(1, target - t);
      if (u < 0.995) {
        const partialDrop = recordDropBeatStep(level, program, t, 'forward', 1);
        if (partialDrop) {
          partialDrop.startU = u;
          rawSteps.push(partialDrop);
        }
      }
      for (let nextW = t; nextW < target; nextW++) {
        rawSteps.push(recordWashStep(level, program, nextW, 'forward', 1));
        const d = recordDropBeatStep(level, program, nextW + 1, 'forward', 1);
        if (d) rawSteps.push(d);
      }
    } else {
      washDistance = t - target;
      if (u > 0.005) {
        const partialDrop = recordDropBeatStep(level, program, t, 'reverse', 1);
        if (partialDrop) {
          partialDrop.startU = u;
          rawSteps.push(partialDrop);
        }
      }
      for (let prevW = t - 1; prevW >= target; prevW--) {
        if (prevW < t - 1) {
          const unland = recordDropBeatStep(level, program, prevW + 1, 'reverse', 1);
          if (unland) rawSteps.push(unland);
        }
        rawSteps.push(recordWashStep(level, program, prevW, 'reverse', 1));
      }
    }
  }

  const budget = computeTimelineTravelDurationMs(Math.max(1, washDistance));
  return compressNavigationStepsToBudget(rawSteps, budget, target);
}

/**
 * Build natural-speed forward transition steps from `fromTurn` to `toTurn` (for new wash smear & Play).
 */
export function buildForwardTransitionSteps(
  level: LevelBoardSpec,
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
 * Build the complete programme playback sequence from starting paper (Play button — unchanged speed).
 */
export function buildFullProgramPlaybackSteps(
  level: LevelBoardSpec,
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

/**
 * Build the Finish Replay performance sequence from starting paper (unchanged):
 * - Earlier washes run at normal forward speed (1.0x).
 * - The final wash slows to ~0.6x so the separation blooms cleanly as a performance.
 * - Any trailing unwashed drop (2-5 Still Life) lands deliberately last.
 */
export function buildFinishReplaySteps(
  level: LevelBoardSpec,
  program: ProgramState
): PlaybackStep[] {
  const steps: PlaybackStep[] = [];
  const washCount = program.washes.length;
  const t0Drops = recordDropBeatStep(
    level,
    program,
    0,
    'forward',
    washCount === 0 ? FINISH_FINAL_DROP_SPEED_SCALE : 1
  );
  if (t0Drops) {
    steps.push(t0Drops);
  }

  for (let w = 0; w < washCount; w++) {
    const isFinalWash = w === washCount - 1;
    const washScale = isFinalWash ? FINISH_FINAL_WASH_SPEED_SCALE : 1;
    steps.push(recordWashStep(level, program, w, 'forward', washScale));
    const dropScale = isFinalWash ? FINISH_FINAL_DROP_SPEED_SCALE : 1;
    const dropBeat = recordDropBeatStep(level, program, w + 1, 'forward', dropScale);
    if (dropBeat) {
      steps.push(dropBeat);
    }
  }
  return steps;
}
