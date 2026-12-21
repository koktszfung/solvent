import {
  ALL_INKS,
  DIR_META,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENTS,
  RunAction,
  pigmentSpeed,
} from './types';
import {
  applyAction,
  boardsMatch,
  createEmptyBoard,
  createTargetBoard,
  hasSameInkSameCell,
  simulateWash,
} from './simulator';

export interface InkMultiset {
  K: number;
  G: number;
  V: number;
  O: number;
  total: number;
}

export interface SolverSolution {
  actions: GameAction[];
  dots: number;
  runs: number;
  totalMoves: number;
  usesLateDot: boolean;
  usesUnwashedDot: boolean;
  usesWater: boolean;
  usesEthanol: boolean;
  usesWax: boolean;
  usesEdgeClamp: boolean;
  distinctTimingSlots: number;
}

export interface SolveResult {
  solvable: boolean;
  par: number | null;
  minRunsAtPar: number | null;
  dotsAtPar: number | null;
  solutionCount: number;
  sampleSolutions: SolverSolution[];
  /** Mechanic necessity flags across ALL optimal solutions */
  allOptimalUseLateDot: boolean;
  allOptimalUseWater: boolean;
  allOptimalUseEthanol: boolean;
  allOptimalUseWax: boolean;
  allOptimalUseUnwashed: boolean;
  anyOptimalUsesUnwashed: boolean;
  anyOptimalUsesEdgeClamp: boolean;
  /** Number of distinct valid ink multisets that match target pigment totals */
  validMultisetCount: number;
  searchMs: number;
  searchedUpToRuns: number;
}

export interface SolveOptions {
  maxRuns?: number;
  maxSampleSolutions?: number;
  /** Optional upper bound on total moves to search (defaults to Infinity) */
  maxPar?: number;
  /** Optional: forbid unwashed final dots (used to verify no wash-ending solution exists near par) */
  disallowUnwashed?: boolean;
}

const INK_INDEX: Record<InkId, number> = { K: 0, G: 1, V: 2, O: 3 };
const INK_PIGMENT_INDICES: readonly (readonly number[])[] = [
  [0, 1, 2], // K: B, P, Y
  [0, 2],    // G: B, Y
  [0, 1],    // V: B, P
  [1, 2],    // O: P, Y
];

/**
 * Exact closed-form enumeration of all ink multisets whose pigment totals
 * equal (TB, TP, TY) using only `allowedInks`.
 */
export function enumerateInkMultisets(
  TB: number,
  TP: number,
  TY: number,
  allowedInks: readonly InkId[]
): InkMultiset[] {
  const allowK = allowedInks.includes('K');
  const allowG = allowedInks.includes('G');
  const allowV = allowedInks.includes('V');
  const allowO = allowedInks.includes('O');

  const maxK = allowK ? Math.min(TB, TP, TY) : 0;
  const results: InkMultiset[] = [];

  for (let nK = 0; nK <= maxK; nK++) {
    const rB = TB - nK;
    const rP = TP - nK;
    const rY = TY - nK;
    const sum = rB + rP + rY;
    if ((sum & 1) !== 0) continue;
    const half = sum >> 1;
    const nO = half - rB;
    const nG = half - rP;
    const nV = half - rY;
    if (nG < 0 || nV < 0 || nO < 0) continue;
    if (nG > 0 && !allowG) continue;
    if (nV > 0 && !allowV) continue;
    if (nO > 0 && !allowO) continue;
    results.push({
      K: nK,
      G: nG,
      V: nV,
      O: nO,
      total: nK + nG + nV + nO,
    });
  }

  results.sort((a, b) => a.total - b.total);
  return results;
}

interface ViableDot {
  inkIdx: number;
  slot: number; // timing slot 0..k
  cell: number;
  slots: number[]; // target slot indices touched by this dot
  mask: bigint;
}

function buildRunList(level: LevelDef): RunAction[] {
  const runs: RunAction[] = [];
  for (const solvent of level.solvents) {
    for (const dir of level.directions) {
      runs.push({ type: 'run', solvent, dir });
    }
  }
  return runs;
}

function precomputeTransitions(
  level: LevelDef,
  runs: RunAction[]
): Uint8Array[][] {
  const { width, height } = level;
  const numCells = width * height;
  const wax = new Uint8Array(numCells);
  for (const [wx, wy] of level.wax) {
    wax[wy * width + wx] = 1;
  }

  const tables: Uint8Array[][] = [];
  for (const run of runs) {
    const { dx, dy } = DIR_META[run.dir];
    const perPigment: Uint8Array[] = [];
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const p = PIGMENTS[pIdx];
      const steps = pigmentSpeed(run.solvent, p);
      const arr = new Uint8Array(numCells);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const c = y * width + x;
          if (wax[c]) {
            arr[c] = c;
            continue;
          }
          let cx = x;
          let cy = y;
          for (let s = 0; s < steps; s++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) break;
            if (wax[ny * width + nx]) break;
            cx = nx;
            cy = ny;
          }
          arr[c] = cy * width + cx;
        }
      }
      perPigment.push(arr);
    }
    tables.push(perPigment);
  }
  return tables;
}

function inspectSolution(level: LevelDef, actions: GameAction[]): SolverSolution {
  let board = createEmptyBoard(level.width, level.height, level.wax);
  let dots = 0;
  let runs = 0;
  let usesWater = false;
  let usesEthanol = false;
  let usesWax = false;
  let usesEdgeClamp = false;

  const timingSlotsUsed = new Set<number>();
  let currentSlot = 0;

  for (const act of actions) {
    if (act.type === 'dot') {
      dots++;
      timingSlotsUsed.add(currentSlot);
      board = applyAction(board, act);
    } else {
      runs++;
      currentSlot++;
      if (act.solvent === 'water') usesWater = true;
      if (act.solvent === 'ethanol') usesEthanol = true;
      const res = simulateWash(board, act);
      if (res.hitAnyWax) usesWax = true;
      if (res.hitAnyEdge) usesEdgeClamp = true;
      board = res.nextBoard;
    }
  }

  let usesLateDot = false;
  let usesUnwashedDot = false;
  for (const s of timingSlotsUsed) {
    if (s > 0 && s < runs) usesLateDot = true;
    if (s === runs) usesUnwashedDot = true;
  }

  return {
    actions,
    dots,
    runs,
    totalMoves: dots + runs,
    usesLateDot,
    usesUnwashedDot,
    usesWater,
    usesEthanol,
    usesWax,
    usesEdgeClamp,
    distinctTimingSlots: timingSlotsUsed.size,
  };
}

/**
 * Exhaustive solver using pigment conservation + suffix run-sequence decomposition.
 * Mathematically sound and complete over the full unrestricted action space.
 */
export function solveLevel(level: LevelDef, options: SolveOptions = {}): SolveResult {
  const t0 = performance.now();
  const maxRuns = options.maxRuns ?? 4;
  const maxSamples = options.maxSampleSolutions ?? 8;
  const maxParBound = options.maxPar ?? Infinity;
  const disallowUnwashed = options.disallowUnwashed ?? false;

  const { width, height } = level;
  const numCells = width * height;
  const wax = new Uint8Array(numCells);
  for (const [wx, wy] of level.wax) {
    wax[wy * width + wx] = 1;
  }

  // Build target slots
  const targetBoard = createTargetBoard(width, height, level.target, level.wax);
  let TB = 0;
  let TP = 0;
  let TY = 0;

  const slotOf: Int16Array[] = [
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
  ];
  const need: number[] = [];

  for (let c = 0; c < numCells; c++) {
    const cell = targetBoard.cells[c];
    TB += cell.B;
    TP += cell.P;
    TY += cell.Y;
    if (cell.B > 0) {
      slotOf[0][c] = need.length;
      need.push(cell.B);
    }
    if (cell.P > 0) {
      slotOf[1][c] = need.length;
      need.push(cell.P);
    }
    if (cell.Y > 0) {
      slotOf[2][c] = need.length;
      need.push(cell.Y);
    }
  }

  const numSlots = need.length;
  const allMask = (1n << BigInt(numSlots)) - 1n;

  const validMultisets = enumerateInkMultisets(TB, TP, TY, level.inks);
  if (validMultisets.length === 0) {
    return {
      solvable: false,
      par: null,
      minRunsAtPar: null,
      dotsAtPar: null,
      solutionCount: 0,
      sampleSolutions: [],
      allOptimalUseLateDot: false,
      allOptimalUseWater: false,
      allOptimalUseEthanol: false,
      allOptimalUseWax: false,
      allOptimalUseUnwashed: false,
      anyOptimalUsesUnwashed: false,
      anyOptimalUsesEdgeClamp: false,
      validMultisetCount: 0,
      searchMs: performance.now() - t0,
      searchedUpToRuns: 0,
    };
  }

  const minDotsPossible = validMultisets[0].total;
  const allowedRuns = buildRunList(level);
  const numRuns = allowedRuns.length;
  const trans = precomputeTransitions(level, allowedRuns);
  const allowedInkIndices = level.inks.map((id) => INK_INDEX[id]);

  // Identify open (non-wax) cells once
  const openCells: number[] = [];
  for (let c = 0; c < numCells; c++) {
    if (!wax[c]) openCells.push(c);
  }

  let bestPar = maxParBound;
  let solutionCount = 0;
  let minRunsAtPar = Infinity;
  let dotsAtPar = Infinity;
  const sampleSolutions: SolverSolution[] = [];

  let allOptimalUseLateDot = true;
  let allOptimalUseWater = true;
  let allOptimalUseEthanol = true;
  let allOptimalUseWax = true;
  let allOptimalUseUnwashed = true;
  let anyOptimalUsesUnwashed = false;
  let anyOptimalUsesEdgeClamp = false;

  const recordSolution = (sol: SolverSolution) => {
    if (sol.totalMoves < bestPar) {
      bestPar = sol.totalMoves;
      solutionCount = 0;
      minRunsAtPar = sol.runs;
      dotsAtPar = sol.dots;
      sampleSolutions.length = 0;
      allOptimalUseLateDot = true;
      allOptimalUseWater = true;
      allOptimalUseEthanol = true;
      allOptimalUseWax = true;
      allOptimalUseUnwashed = true;
      anyOptimalUsesUnwashed = false;
      anyOptimalUsesEdgeClamp = false;
    } else if (sol.totalMoves > bestPar) {
      return;
    }

    solutionCount++;
    if (sol.runs < minRunsAtPar) {
      minRunsAtPar = sol.runs;
      dotsAtPar = sol.dots;
    }
    if (!sol.usesLateDot) allOptimalUseLateDot = false;
    if (!sol.usesWater) allOptimalUseWater = false;
    if (!sol.usesEthanol) allOptimalUseEthanol = false;
    if (!sol.usesWax) allOptimalUseWax = false;
    if (!sol.usesUnwashedDot) allOptimalUseUnwashed = false;
    if (sol.usesUnwashedDot) anyOptimalUsesUnwashed = true;
    if (sol.usesEdgeClamp) anyOptimalUsesEdgeClamp = true;

    if (sampleSolutions.length < maxSamples) {
      sampleSolutions.push(sol);
    }
  };

  // Precompute viable placements at a given dest[3][numCells]
  function computeViableAtSlot(
    dest: Uint8Array[],
    timingSlot: number
  ): { byInk: ViableDot[][]; mask: bigint; hasAny: boolean } {
    const byInk: ViableDot[][] = [[], [], [], []];
    let mask = 0n;
    let hasAny = false;

    for (const inkIdx of allowedInkIndices) {
      const pList = INK_PIGMENT_INDICES[inkIdx];
      const bucket = byInk[inkIdx];
      for (let i = 0; i < openCells.length; i++) {
        const c = openCells[i];
        let ok = true;
        let dMask = 0n;
        const slots: number[] = [];
        for (let j = 0; j < pList.length; j++) {
          const pIdx = pList[j];
          const s = slotOf[pIdx][dest[pIdx][c]];
          if (s < 0) {
            ok = false;
            break;
          }
          slots.push(s);
          dMask |= 1n << BigInt(s);
        }
        if (ok) {
          bucket.push({ inkIdx, slot: timingSlot, cell: c, slots, mask: dMask });
          mask |= dMask;
          hasAny = true;
        }
      }
    }

    return { byInk, mask, hasAny };
  }

  let searchedUpToRuns = 0;
  const startK = disallowUnwashed ? 1 : 0;

  for (let k = startK; k <= maxRuns; k++) {
    if (minDotsPossible + k > bestPar) break;
    searchedUpToRuns = k;

    // destStack[pos][pIdx] = final destination of pigment pIdx starting at slot `pos`
    const destStack: Uint8Array[][] = Array.from({ length: k + 1 }, () => [
      new Uint8Array(numCells),
      new Uint8Array(numCells),
      new Uint8Array(numCells),
    ]);
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      for (let c = 0; c < numCells; c++) {
        destStack[k][pIdx][c] = c;
      }
    }

    const viableStack: Array<{ byInk: ViableDot[][]; mask: bigint; hasAny: boolean }> = new Array(
      k + 1
    );
    viableStack[k] = disallowUnwashed
      ? { byInk: [[], [], [], []], mask: 0n, hasAny: false }
      : computeViableAtSlot(destStack[k], k);

    const coverStack: bigint[] = new Array(k + 1).fill(0n);
    coverStack[k] = viableStack[k].mask;

    const chosenRuns: number[] = new Array(k).fill(0);

    const solveForCompleteRunSeq = () => {
      if (k > 0 && !viableStack[0].hasAny) return;
      if (coverStack[0] !== allMask) return;

      // Aggregate viable lists per ink across all slots 0..k
      const pooledByInk: ViableDot[][] = [[], [], [], []];
      for (const inkIdx of allowedInkIndices) {
        const list = pooledByInk[inkIdx];
        for (let t = 0; t <= k; t++) {
          const sub = viableStack[t].byInk[inkIdx];
          for (let j = 0; j < sub.length; j++) {
            list.push(sub[j]);
          }
        }
      }

      for (let mIdx = 0; mIdx < validMultisets.length; mIdx++) {
        const ms = validMultisets[mIdx];
        if (ms.total + k > bestPar) break;

        // Quick feasibility: every required ink must have at least 1 viable placement
        let feasible = true;
        for (let ii = 0; ii < 4; ii++) {
          const inkId = ALL_INKS[ii];
          const count = ms[inkId];
          if (count > 0 && pooledByInk[ii].length === 0) {
            feasible = false;
            break;
          }
        }
        if (!feasible) continue;

        // Sort ink types by fewest viable options first for fast backtracking,
        // keeping identical inks contiguous so we enforce canonical non-decreasing order
        const inkOrder = [0, 1, 2, 3]
          .filter((ii) => ms[ALL_INKS[ii]] > 0)
          .sort((a, b) => pooledByInk[a].length - pooledByInk[b].length);

        const reqInks: number[] = [];
        for (const ii of inkOrder) {
          const count = ms[ALL_INKS[ii]];
          for (let c = 0; c < count; c++) reqInks.push(ii);
        }

        const rem = need.slice();
        const chosenDots: ViableDot[] = new Array(reqInks.length);
        const totalDots = reqInks.length;
        // Same-ink-same-cell ban across ALL timing turns (same cell, different inks stays legal)
        const usedInkCell: Uint8Array[] = [
          new Uint8Array(numCells),
          new Uint8Array(numCells),
          new Uint8Array(numCells),
          new Uint8Array(numCells),
        ];

        const backtrack = (depth: number, prevChoiceIdx: number, hasSlotZero: boolean) => {
          if (depth === totalDots) {
            if (k > 0 && !hasSlotZero) return;
            // Build canonical action list: slot 0 dots, run 0, slot 1 dots, ..., run k-1, slot k dots
            const actions: GameAction[] = [];
            for (let t = 0; t <= k; t++) {
              const slotDots: ViableDot[] = [];
              for (let d = 0; d < totalDots; d++) {
                if (chosenDots[d].slot === t) slotDots.push(chosenDots[d]);
              }
              slotDots.sort((a, b) => a.inkIdx - b.inkIdx || a.cell - b.cell);
              for (const sd of slotDots) {
                actions.push({
                  type: 'dot',
                  ink: ALL_INKS[sd.inkIdx],
                  x: sd.cell % width,
                  y: Math.floor(sd.cell / width),
                });
              }
              if (t < k) {
                actions.push(allowedRuns[chosenRuns[t]]);
              }
            }
            const sol = inspectSolution(level, actions);
            recordSolution(sol);
            return;
          }

          const ii = reqInks[depth];
          const optionsList = pooledByInk[ii];
          const sameAsPrev = depth > 0 && reqInks[depth - 1] === ii;
          const startIdx = sameAsPrev ? prevChoiceIdx + 1 : 0;

          // If this is the last dot and k > 0 and !hasSlotZero, we MUST pick a slot 0 placement
          const mustPickSlotZero = k > 0 && !hasSlotZero && depth === totalDots - 1;

          for (let idx = startIdx; idx < optionsList.length; idx++) {
            const opt = optionsList[idx];
            if (mustPickSlotZero && opt.slot !== 0) {
              // pooledByInk is ordered by slot ascending, so once slot > 0 we can break!
              break;
            }
            if (usedInkCell[ii][opt.cell]) continue;

            // Check capacity
            const slots = opt.slots;
            let ok = true;
            for (let j = 0; j < slots.length; j++) {
              if (rem[slots[j]] <= 0) {
                ok = false;
                break;
              }
            }
            if (!ok) continue;

            usedInkCell[ii][opt.cell] = 1;
            for (let j = 0; j < slots.length; j++) rem[slots[j]]--;
            chosenDots[depth] = opt;
            backtrack(depth + 1, idx, hasSlotZero || opt.slot === 0);
            for (let j = 0; j < slots.length; j++) rem[slots[j]]++;
            usedInkCell[ii][opt.cell] = 0;
          }
        };

        backtrack(0, 0, false);
      }
    };

    const dfsRuns = (pos: number) => {
      if (pos < 0) {
        solveForCompleteRunSeq();
        return;
      }

      const nextDest = destStack[pos + 1];
      const curDest = destStack[pos];
      const nextCover = coverStack[pos + 1];

      for (let rIdx = 0; rIdx < numRuns; rIdx++) {
        chosenRuns[pos] = rIdx;
        const rTrans = trans[rIdx];
        for (let pIdx = 0; pIdx < 3; pIdx++) {
          const srcT = rTrans[pIdx];
          const nxtD = nextDest[pIdx];
          const outD = curDest[pIdx];
          for (let c = 0; c < numCells; c++) {
            outD[c] = nxtD[srcT[c]];
          }
        }
        const v = computeViableAtSlot(curDest, pos);
        viableStack[pos] = v;
        coverStack[pos] = nextCover | v.mask;
        dfsRuns(pos - 1);
      }
    };

    dfsRuns(k - 1);
  }

  return {
    solvable: solutionCount > 0,
    par: solutionCount > 0 ? bestPar : null,
    minRunsAtPar: solutionCount > 0 ? minRunsAtPar : null,
    dotsAtPar: solutionCount > 0 ? dotsAtPar : null,
    solutionCount,
    sampleSolutions,
    allOptimalUseLateDot: solutionCount > 0 ? allOptimalUseLateDot : false,
    allOptimalUseWater: solutionCount > 0 ? allOptimalUseWater : false,
    allOptimalUseEthanol: solutionCount > 0 ? allOptimalUseEthanol : false,
    allOptimalUseWax: solutionCount > 0 ? allOptimalUseWax : false,
    allOptimalUseUnwashed: solutionCount > 0 ? allOptimalUseUnwashed : false,
    anyOptimalUsesUnwashed: solutionCount > 0 ? anyOptimalUsesUnwashed : false,
    anyOptimalUsesEdgeClamp: solutionCount > 0 ? anyOptimalUsesEdgeClamp : false,
    validMultisetCount: validMultisets.length,
    searchMs: performance.now() - t0,
    searchedUpToRuns,
  };
}

/**
 * Verify that a level's canonicalSolution actually produces the exact target board
 * and obeys the same-ink-same-cell ban.
 */
export function verifyCanonicalSolution(level: LevelDef): {
  valid: boolean;
  moves: number;
  dots: number;
  runs: number;
  details: SolverSolution;
} {
  let board = createEmptyBoard(level.width, level.height, level.wax);
  for (const act of level.canonicalSolution) {
    board = applyAction(board, act);
  }
  const targetBoard = createTargetBoard(level.width, level.height, level.target, level.wax);
  const valid =
    boardsMatch(board, targetBoard) && !hasSameInkSameCell(level.canonicalSolution);
  const details = inspectSolution(level, level.canonicalSolution);
  return {
    valid,
    moves: level.canonicalSolution.length,
    dots: details.dots,
    runs: details.runs,
    details,
  };
}

/**
 * Uncalibrated structural difficulty heuristic (1.0 - 10.0) for relative pacing checks.
 * NOTE: Weights are hand-tuned structural priors (move depth, run count, mechanic stack),
 * NOT empirically calibrated against player solve-time/hint telemetry. Treat as a pacing
 * heuristic rather than a measured difficulty score.
 */
export function estimateDifficulty(level: LevelDef, solve: SolveResult): number {
  if (!solve.solvable || solve.par === null || solve.minRunsAtPar === null) return 0;

  const hasReinforced = level.target.some(
    (t) => (t.B ?? 0) >= 2 || (t.P ?? 0) >= 2 || (t.Y ?? 0) >= 2
  );
  const hasMixed = level.target.some(
    (t) => Number((t.B ?? 0) > 0) + Number((t.P ?? 0) > 0) + Number((t.Y ?? 0) > 0) >= 2
  );

  let score = 0.8;
  // Core move/run depth
  score += solve.par * 0.52;
  score += solve.minRunsAtPar * 0.65;
  // Timing complexity
  if (solve.allOptimalUseLateDot) score += 1.25;
  // Solvent complexity
  if (solve.allOptimalUseEthanol) score += 0.95;
  if (level.solvents.length > 1 && solve.allOptimalUseEthanol && solve.minRunsAtPar >= 2) {
    score += 0.35;
  }
  // Wax geometry
  if (solve.allOptimalUseWax) score += 0.85;
  // Pigment collisions
  if (hasReinforced) score += 0.55;
  if (hasMixed) score += 0.4;
  // Multi-ink + multi-axis choice space
  if (level.inks.length > 1) score += 0.25;
  if (level.directions.length > 1 && solve.minRunsAtPar >= 2) score += 0.35;
  // Preview hidden adds cognitive load
  if (!level.previewByDefault) score += 0.45;
  // Tightness (unique solutions are slightly sharper than many symmetric ones)
  if (solve.solutionCount === 1) score += 0.3;
  else if (solve.solutionCount >= 6) score -= 0.25;

  return Math.round(Math.min(10, Math.max(1, score)) * 10) / 10;
}

export function formatActionShort(act: GameAction): string {
  if (act.type === 'dot') {
    const col = String.fromCharCode(65 + act.x);
    return `${INK_META[act.ink].shortName}(${col}${act.y + 1})`;
  }
  const s = act.solvent === 'water' ? 'W' : 'E';
  return `${s}${DIR_META[act.dir].arrow}`;
}
