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
  boardPigmentTotals,
  boardsMatch,
  checkDropLegality,
  createBoardFromLevel,
  createTargetBoard,
  simulateWash,
  tryReplayActions,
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
  usesQueue: boolean;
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
  allOptimalUseQueue: boolean;
  anyOptimalUsesQueue: boolean;
  allOptimalUseUnwashed: boolean;
  anyOptimalUsesUnwashed: boolean;
  anyOptimalUsesEdgeClamp: boolean;
  /** Number of distinct valid ink multisets that match target-minus-printed pigment totals */
  validMultisetCount: number;
  searchMs: number;
  searchedUpToRuns: number;
}

export interface SolveOptions {
  maxRuns?: number;
  maxSampleSolutions?: number;
  /** Optional upper bound on total moves to search (defaults to Infinity) */
  maxPar?: number;
  /** Optional: forbid unwashed final dots */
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
 * equal (dB, dP, dY) using only `allowedInks`.
 */
export function enumerateInkMultisets(
  dB: number,
  dP: number,
  dY: number,
  allowedInks: readonly InkId[]
): InkMultiset[] {
  if (dB < 0 || dP < 0 || dY < 0) return [];
  const allowK = allowedInks.includes('K');
  const allowG = allowedInks.includes('G');
  const allowV = allowedInks.includes('V');
  const allowO = allowedInks.includes('O');

  const maxK = allowK ? Math.min(dB, dP, dY) : 0;
  const results: InkMultiset[] = [];

  for (let nK = 0; nK <= maxK; nK++) {
    const rB = dB - nK;
    const rP = dP - nK;
    const rY = dY - nK;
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

/**
 * For each run rIdx, pigment pIdx, and cell c, precompute the array of cells reachable
 * in 0..maxFreeSteps(rIdx, pIdx, c) along dir(rIdx) (stopping before wax/edge).
 * When total pigment count for pIdx === 1, queuing is impossible so only the final
 * cell (exact maxFreeSteps) is reachable!
 */
function precomputeStepSets(
  level: LevelDef,
  runs: RunAction[],
  canQueueByPigment: readonly boolean[]
): number[][][][] {
  const { width, height } = level;
  const numCells = width * height;
  const wax = new Uint8Array(numCells);
  for (const [wx, wy] of level.wax) {
    wax[wy * width + wx] = 1;
  }

  // stepSets[rIdx][pIdx][c] = list of possible next cell indices after run rIdx
  const stepSets: number[][][][] = [];
  for (const run of runs) {
    const { dx, dy } = DIR_META[run.dir];
    const perPigment: number[][][] = [];
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const p = PIGMENTS[pIdx];
      const maxSteps = pigmentSpeed(run.solvent, p);
      const canQueue = canQueueByPigment[pIdx];
      const perCell: number[][] = new Array(numCells);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const c = y * width + x;
          if (wax[c]) {
            perCell[c] = [];
            continue;
          }
          const cellsReached: number[] = [];
          if (canQueue) cellsReached.push(c);
          let cx = x;
          let cy = y;
          for (let s = 0; s < maxSteps; s++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) break;
            if (wax[ny * width + nx]) break;
            cx = nx;
            cy = ny;
            if (canQueue) cellsReached.push(cy * width + cx);
          }
          if (!canQueue) {
            cellsReached.push(cy * width + cx);
          }
          perCell[c] = cellsReached;
        }
      }
      perPigment.push(perCell);
    }
    stepSets.push(perPigment);
  }
  return stepSets;
}

function inspectSolution(level: LevelDef, actions: GameAction[]): SolverSolution {
  let board = createBoardFromLevel(level);
  let dots = 0;
  let runs = 0;
  let usesWater = false;
  let usesEthanol = false;
  let usesWax = false;
  let usesEdgeClamp = false;
  let usesQueue = false;

  const timingSlotsUsed = new Set<number>();
  let currentSlot = 0;

  for (const act of actions) {
    if (act.type === 'dot') {
      dots++;
      timingSlotsUsed.add(currentSlot);
      const check = checkDropLegality(board, act.ink, act.x, act.y);
      if (!check.legal) {
        throw new Error(`Invalid action during inspectSolution at (${act.x}, ${act.y})`);
      }
      const next = {
        width: board.width,
        height: board.height,
        cells: board.cells.map((c) => ({ ...c })),
        wax: board.wax.slice(),
      };
      const cell = next.cells[act.y * board.width + act.x];
      for (const p of INK_META[act.ink].pigments) cell[p] = true;
      board = next;
    } else {
      runs++;
      currentSlot++;
      if (act.solvent === 'water') usesWater = true;
      if (act.solvent === 'ethanol') usesEthanol = true;
      const res = simulateWash(board, act);
      if (res.hitAnyWax) usesWax = true;
      if (res.hitAnyEdge) usesEdgeClamp = true;
      if (res.hitAnyQueue) usesQueue = true;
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
    usesQueue,
    distinctTimingSlots: timingSlotsUsed.size,
  };
}

/**
 * Exhaustive saturation solver using:
 * 1. Exact pigment conservation (target totals minus printed totals -> exact ink multisets).
 * 2. Sound backward reachability per pigment colour (exact deterministic preimage when count === 1;
 *    exact 0..speed union superset when count >= 2, guaranteeing zero false negatives under queuing).
 * 3. Exact forward saturation simulation (downstream-first lane queuing + disjoint drop legality)
 *    to verify every candidate programme.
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

  const initialBoard = createBoardFromLevel(level);
  const targetBoard = createTargetBoard(width, height, level.target, level.wax);

  const initTotals = boardPigmentTotals(initialBoard);
  const targetTotals = boardPigmentTotals(targetBoard);
  const hasPrinted = initTotals.B + initTotals.P + initTotals.Y > 0;

  const dB = targetTotals.B - initTotals.B;
  const dP = targetTotals.P - initTotals.P;
  const dY = targetTotals.Y - initTotals.Y;

  const validMultisets = enumerateInkMultisets(dB, dP, dY, level.inks);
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
      allOptimalUseQueue: false,
      anyOptimalUsesQueue: false,
      allOptimalUseUnwashed: false,
      anyOptimalUsesUnwashed: false,
      anyOptimalUsesEdgeClamp: false,
      validMultisetCount: 0,
      searchMs: performance.now() - t0,
      searchedUpToRuns: 0,
    };
  }

  // Target presence bitsets per pigment (Uint8Array of length numCells: 1 if target cell needs p)
  const targetCellMask: Uint8Array[] = [
    new Uint8Array(numCells),
    new Uint8Array(numCells),
    new Uint8Array(numCells),
  ];
  const printedCellsByPigment: number[][] = [[], [], []];
  for (let c = 0; c < numCells; c++) {
    const tc = targetBoard.cells[c];
    if (tc.B) targetCellMask[0][c] = 1;
    if (tc.P) targetCellMask[1][c] = 1;
    if (tc.Y) targetCellMask[2][c] = 1;
    const ic = initialBoard.cells[c];
    if (ic.B) printedCellsByPigment[0].push(c);
    if (ic.P) printedCellsByPigment[1].push(c);
    if (ic.Y) printedCellsByPigment[2].push(c);
  }

  const canQueueByPigment: boolean[] = [
    targetTotals.B >= 2,
    targetTotals.P >= 2,
    targetTotals.Y >= 2,
  ];

  const minDotsPossible = validMultisets[0].total;
  const allowedRuns = buildRunList(level);
  const numRuns = allowedRuns.length;
  const stepSets = precomputeStepSets(level, allowedRuns, canQueueByPigment);
  const allowedInkIndices = level.inks.map((id) => INK_INDEX[id]);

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
  let allOptimalUseQueue = true;
  let anyOptimalUsesQueue = false;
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
      allOptimalUseQueue = true;
      anyOptimalUsesQueue = false;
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
    if (!sol.usesQueue) allOptimalUseQueue = false;
    if (sol.usesQueue) anyOptimalUsesQueue = true;
    if (!sol.usesUnwashedDot) allOptimalUseUnwashed = false;
    if (sol.usesUnwashedDot) anyOptimalUsesUnwashed = true;
    if (sol.usesEdgeClamp) anyOptimalUsesEdgeClamp = true;

    if (sampleSolutions.length < maxSamples) {
      sampleSolutions.push(sol);
    }
  };

  // Fast inline saturation wash for solver verification (zero allocations on hot path)
  const simGridA = [new Uint8Array(numCells), new Uint8Array(numCells), new Uint8Array(numCells)];
  const simGridB = [new Uint8Array(numCells), new Uint8Array(numCells), new Uint8Array(numCells)];

  function fastVerifyCandidate(
    k: number,
    chosenRuns: number[],
    chosenDots: ViableDot[],
    totalDots: number
  ): boolean {
    // Load initial printed state into simGridA
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      simGridA[pIdx].fill(0);
      const pc = printedCellsByPigment[pIdx];
      for (let i = 0; i < pc.length; i++) {
        simGridA[pIdx][pc[i]] = 1;
      }
    }

    let cur = simGridA;
    let nxt = simGridB;

    for (let t = 0; t <= k; t++) {
      // Apply drops in slot t (checking disjointness)
      for (let d = 0; d < totalDots; d++) {
        const dot = chosenDots[d];
        if (dot.slot !== t) continue;
        const pList = INK_PIGMENT_INDICES[dot.inkIdx];
        const cell = dot.cell;
        for (let j = 0; j < pList.length; j++) {
          if (cur[pList[j]][cell]) return false; // illegal overlap!
        }
        for (let j = 0; j < pList.length; j++) {
          cur[pList[j]][cell] = 1;
        }
      }

      if (t < k) {
        const run = allowedRuns[chosenRuns[t]];
        const { dx, dy } = DIR_META[run.dir];
        const yStart = dy > 0 ? height - 1 : 0;
        const yEnd = dy > 0 ? -1 : height;
        const yStep = dy > 0 ? -1 : 1;
        const xStart = dx > 0 ? width - 1 : 0;
        const xEnd = dx > 0 ? -1 : width;
        const xStep = dx > 0 ? -1 : 1;

        for (let pIdx = 0; pIdx < 3; pIdx++) {
          const src = cur[pIdx];
          const dst = nxt[pIdx];
          dst.fill(0);
          const steps = pigmentSpeed(run.solvent, PIGMENTS[pIdx]);

          for (let y = yStart; y !== yEnd; y += yStep) {
            for (let x = xStart; x !== xEnd; x += xStep) {
              const c = y * width + x;
              if (!src[c]) continue;
              let cx = x;
              let cy = y;
              for (let s = 0; s < steps; s++) {
                const nx = cx + dx;
                const ny = cy + dy;
                if (nx < 0 || nx >= width || ny < 0 || ny >= height) break;
                const nc = ny * width + nx;
                if (wax[nc] || dst[nc]) break;
                cx = nx;
                cy = ny;
              }
              dst[cy * width + cx] = 1;
            }
          }
        }

        const tmp = cur;
        cur = nxt;
        nxt = tmp;
      }
    }

    // Check exact target match
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const g = cur[pIdx];
      const tMask = targetCellMask[pIdx];
      for (let c = 0; c < numCells; c++) {
        if (g[c] !== tMask[c]) return false;
      }
    }
    return true;
  }

  let searchedUpToRuns = 0;
  const startK = disallowUnwashed ? 1 : 0;

  for (let k = startK; k <= maxRuns; k++) {
    if (minDotsPossible + k > bestPar) break;
    searchedUpToRuns = k;

    // canReachTarget[pos][pIdx][c] = 1 iff pigment pIdx at cell c at timing slot pos
    // can possibly reach at least one target cell for pIdx after runs pos..k-1.
    const canReach: Uint8Array[][] = Array.from({ length: k + 1 }, () => [
      new Uint8Array(numCells),
      new Uint8Array(numCells),
      new Uint8Array(numCells),
    ]);
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      canReach[k][pIdx].set(targetCellMask[pIdx]);
    }

    const viableStack: ViableDot[][][] = new Array(k + 1);
    const computeViableAtSlot = (slot: number): ViableDot[][] => {
      const byInk: ViableDot[][] = [[], [], [], []];
      if (slot === k && disallowUnwashed) return byInk;
      const reach = canReach[slot];
      for (const inkIdx of allowedInkIndices) {
        const pList = INK_PIGMENT_INDICES[inkIdx];
        const bucket = byInk[inkIdx];
        for (let i = 0; i < openCells.length; i++) {
          const c = openCells[i];
          let ok = true;
          for (let j = 0; j < pList.length; j++) {
            if (!reach[pList[j]][c]) {
              ok = false;
              break;
            }
          }
          if (ok) {
            // Immediate slot-0 pruning against printed pigments:
            // a drop in slot 0 cannot overlap any printed pigment in the same cell!
            if (slot === 0 && hasPrinted) {
              const initCell = initialBoard.cells[c];
              let clash = false;
              for (let j = 0; j < pList.length; j++) {
                const p = PIGMENTS[pList[j]];
                if (initCell[p]) {
                  clash = true;
                  break;
                }
              }
              if (clash) continue;
            }
            bucket.push({ inkIdx, slot, cell: c });
          }
        }
      }
      return byInk;
    };

    viableStack[k] = computeViableAtSlot(k);
    const chosenRuns: number[] = new Array(k).fill(0);

    const solveForCompleteRunSeq = () => {
      // Every printed pigment must be able to reach at least one target cell of its colour
      if (hasPrinted) {
        for (let pIdx = 0; pIdx < 3; pIdx++) {
          const pc = printedCellsByPigment[pIdx];
          const r0 = canReach[0][pIdx];
          for (let i = 0; i < pc.length; i++) {
            if (!r0[pc[i]]) return;
          }
        }
      }

      // Pool viable placements per ink across slots 0..k
      const pooledByInk: ViableDot[][] = [[], [], [], []];
      let anySlotZero = false;
      for (const inkIdx of allowedInkIndices) {
        const list = pooledByInk[inkIdx];
        for (let t = 0; t <= k; t++) {
          const sub = viableStack[t][inkIdx];
          if (t === 0 && sub.length > 0) anySlotZero = true;
          for (let j = 0; j < sub.length; j++) {
            list.push(sub[j]);
          }
        }
      }

      if (k > 0 && !hasPrinted && !anySlotZero) return;

      for (let mIdx = 0; mIdx < validMultisets.length; mIdx++) {
        const ms = validMultisets[mIdx];
        if (ms.total + k > bestPar) break;

        let feasible = true;
        for (let ii = 0; ii < 4; ii++) {
          const count = ms[ALL_INKS[ii]];
          if (count > 0 && pooledByInk[ii].length < count) {
            feasible = false;
            break;
          }
        }
        if (!feasible) continue;

        const inkOrder = [0, 1, 2, 3]
          .filter((ii) => ms[ALL_INKS[ii]] > 0)
          .sort((a, b) => pooledByInk[a].length - pooledByInk[b].length);

        const reqInks: number[] = [];
        for (const ii of inkOrder) {
          const count = ms[ALL_INKS[ii]];
          for (let c = 0; c < count; c++) reqInks.push(ii);
        }

        const totalDots = reqInks.length;
        const chosenDots: ViableDot[] = new Array(totalDots);
        // Track used cells per timing slot (since every pair of inks shares >= 1 pigment,
        // no two drops can EVER occupy the same cell in the same timing slot!)
        const usedSlotCell: Uint8Array[] = Array.from(
          { length: k + 1 },
          () => new Uint8Array(numCells)
        );

        const backtrack = (depth: number, prevChoiceIdx: number, hasSlotZero: boolean) => {
          if (depth === totalDots) {
            if (k > 0 && !hasPrinted && !hasSlotZero) return;
            if (!fastVerifyCandidate(k, chosenRuns, chosenDots, totalDots)) return;

            // Build canonical action list
            const actions: GameAction[] = [];
            for (let t = 0; t <= k; t++) {
              const slotDots: ViableDot[] = [];
              for (let d = 0; d < totalDots; d++) {
                if (chosenDots[d].slot === t) slotDots.push(chosenDots[d]);
              }
              slotDots.sort((a, b) => a.cell - b.cell || a.inkIdx - b.inkIdx);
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

          const mustPickSlotZero = k > 0 && !hasPrinted && !hasSlotZero && depth === totalDots - 1;

          for (let idx = startIdx; idx < optionsList.length; idx++) {
            const opt = optionsList[idx];
            if (mustPickSlotZero && opt.slot !== 0) {
              // pooledByInk is ordered by slot ascending
              break;
            }
            if (usedSlotCell[opt.slot][opt.cell]) continue;

            usedSlotCell[opt.slot][opt.cell] = 1;
            chosenDots[depth] = opt;
            backtrack(depth + 1, idx, hasSlotZero || opt.slot === 0);
            usedSlotCell[opt.slot][opt.cell] = 0;
          }
        };

        backtrack(0, -1, false);
      }
    };

    const dfsRuns = (pos: number) => {
      if (pos < 0) {
        solveForCompleteRunSeq();
        return;
      }

      const nextReach = canReach[pos + 1];
      const curReach = canReach[pos];

      for (let rIdx = 0; rIdx < numRuns; rIdx++) {
        chosenRuns[pos] = rIdx;
        const rSets = stepSets[rIdx];
        for (let pIdx = 0; pIdx < 3; pIdx++) {
          const pSets = rSets[pIdx];
          const nxtR = nextReach[pIdx];
          const outR = curReach[pIdx];
          for (let c = 0; c < numCells; c++) {
            const list = pSets[c];
            let ok = 0;
            for (let j = 0; j < list.length; j++) {
              if (nxtR[list[j]]) {
                ok = 1;
                break;
              }
            }
            outR[c] = ok;
          }
        }
        viableStack[pos] = computeViableAtSlot(pos);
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
    allOptimalUseQueue: solutionCount > 0 ? allOptimalUseQueue : false,
    anyOptimalUsesQueue: solutionCount > 0 ? anyOptimalUsesQueue : false,
    allOptimalUseUnwashed: solutionCount > 0 ? allOptimalUseUnwashed : false,
    anyOptimalUsesUnwashed: solutionCount > 0 ? anyOptimalUsesUnwashed : false,
    anyOptimalUsesEdgeClamp: solutionCount > 0 ? anyOptimalUsesEdgeClamp : false,
    validMultisetCount: validMultisets.length,
    searchMs: performance.now() - t0,
    searchedUpToRuns,
  };
}

/**
 * Verify that a level's canonicalSolution obeys saturation drop legality
 * and produces the exact target board.
 */
export function verifyCanonicalSolution(level: LevelDef): {
  valid: boolean;
  moves: number;
  dots: number;
  runs: number;
  details: SolverSolution | null;
} {
  const replayed = tryReplayActions(level, level.canonicalSolution);
  if (!replayed.valid) {
    return {
      valid: false,
      moves: level.canonicalSolution.length,
      dots: level.canonicalSolution.filter((a) => a.type === 'dot').length,
      runs: level.canonicalSolution.filter((a) => a.type === 'run').length,
      details: null,
    };
  }
  const targetBoard = createTargetBoard(level.width, level.height, level.target, level.wax);
  const valid = boardsMatch(replayed.board, targetBoard);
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
 */
export function estimateDifficulty(level: LevelDef, solve: SolveResult): number {
  if (!solve.solvable || solve.par === null || solve.minRunsAtPar === null) return 0;

  const hasMixed = level.target.some(
    (t) => Number(Boolean(t.B)) + Number(Boolean(t.P)) + Number(Boolean(t.Y)) >= 2
  );
  const hasPrinted = level.printed.length > 0;

  let score = 0.8;
  score += solve.par * 0.55;
  score += solve.minRunsAtPar * 0.65;
  if (solve.allOptimalUseLateDot) score += 1.2;
  if (solve.allOptimalUseEthanol) score += 0.9;
  if (level.solvents.length > 1 && solve.allOptimalUseEthanol && solve.minRunsAtPar >= 2) {
    score += 0.35;
  }
  if (solve.allOptimalUseWax) score += 0.75;
  if (solve.allOptimalUseQueue) score += 0.95;
  if (hasPrinted) score += 0.35;
  if (hasMixed) score += 0.35;
  if (level.inks.length > 1) score += 0.25;
  if (level.directions.length > 1 && solve.minRunsAtPar >= 2) score += 0.35;
  if (solve.solutionCount === 1) score += 0.25;
  else if (solve.solutionCount >= 6) score -= 0.2;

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
