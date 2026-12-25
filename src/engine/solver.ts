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
  boardsMatch,
  createBoardFromLevel,
  createTargetBoard,
  simulateWash,
  tryReplayActions,
} from './simulator';

export interface SolverSolution {
  actions: GameAction[];
  dots: number;
  runs: number;
  totalMoves: number;
  usesLateDot: boolean;
  usesUnwashedDot: boolean;
  usesWashFirst: boolean;
  usesWater: boolean;
  usesEthanol: boolean;
  usesWax: boolean;
  usesEdgeClamp: boolean;
  usesMerge: boolean;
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
  allOptimalUseMerge: boolean;
  anyOptimalUsesMerge: boolean;
  allOptimalUseUnwashed: boolean;
  anyOptimalUsesUnwashed: boolean;
  allOptimalUseWashFirst: boolean;
  anyOptimalUsesWashFirst: boolean;
  anyOptimalUsesEdgeClamp: boolean;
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
  [0, 2], // G: B, Y
  [0, 1], // V: B, P
  [1, 2], // O: P, Y
];

interface ViableDot {
  inkIdx: number;
  slot: number;
  cell: number;
  mask: number;
}

interface MaskGroup {
  mask: number;
  drops: ViableDot[];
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
 * Precompute the exact deterministic landing cell `stepTable[rIdx][pIdx][c]`
 * for a single pigment `pIdx` starting at cell `c` under run `rIdx`.
 * Under merged-duplicate physics, pigments move independently, stopping only at wax or edge.
 */
function precomputeStepTable(level: LevelDef, runs: RunAction[]): Int16Array[][] {
  const { width, height } = level;
  const numCells = width * height;
  const wax = new Uint8Array(numCells);
  for (const [wx, wy] of level.wax) {
    wax[wy * width + wx] = 1;
  }

  const table: Int16Array[][] = [];
  for (const run of runs) {
    const { dx, dy } = DIR_META[run.dir];
    const perPigment: Int16Array[] = [];
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      const p = PIGMENTS[pIdx];
      const maxSteps = pigmentSpeed(run.solvent, p);
      const dest = new Int16Array(numCells);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const c = y * width + x;
          if (wax[c]) {
            dest[c] = c;
            continue;
          }
          let cx = x;
          let cy = y;
          for (let s = 0; s < maxSteps; s++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < 0 || nx >= width || ny < 0 || ny >= height) break;
            if (wax[ny * width + nx]) break;
            cx = nx;
            cy = ny;
          }
          dest[c] = cy * width + cx;
        }
      }
      perPigment.push(dest);
    }
    table.push(perPigment);
  }
  return table;
}

export function inspectSolution(level: LevelDef, actions: GameAction[]): SolverSolution {
  let board = createBoardFromLevel(level);
  let dots = 0;
  let runs = 0;
  let usesWater = false;
  let usesEthanol = false;
  let usesWax = false;
  let usesEdgeClamp = false;
  let usesMerge = false;

  const timingSlotsUsed = new Set<number>();
  let currentSlot = 0;

  for (const act of actions) {
    if (act.type === 'dot') {
      dots++;
      timingSlotsUsed.add(currentSlot);
      const idx = act.y * board.width + act.x;
      if (board.wax[idx]) {
        throw new Error(`Invalid wax drop during inspectSolution at (${act.x}, ${act.y})`);
      }
      const next = {
        width: board.width,
        height: board.height,
        cells: board.cells.map((c) => ({ ...c })),
        wax: board.wax.slice(),
      };
      const cell = next.cells[idx];
      for (const p of INK_META[act.ink].pigments) {
        if (cell[p]) usesMerge = true;
        cell[p] = true;
      }
      board = next;
    } else {
      runs++;
      currentSlot++;
      if (act.solvent === 'water') usesWater = true;
      if (act.solvent === 'ethanol') usesEthanol = true;
      const res = simulateWash(board, act);
      if (res.hitAnyWax) usesWax = true;
      if (res.hitAnyEdge) usesEdgeClamp = true;
      if (res.hitAnyMerge) usesMerge = true;
      board = res.nextBoard;
    }
  }

  let usesLateDot = false;
  let usesUnwashedDot = false;
  for (const s of timingSlotsUsed) {
    if (s > 0 && s < runs) usesLateDot = true;
    if (s === runs) usesUnwashedDot = true;
  }
  const usesWashFirst = runs > 0 && !timingSlotsUsed.has(0);

  return {
    actions,
    dots,
    runs,
    totalMoves: dots + runs,
    usesLateDot,
    usesUnwashedDot,
    usesWashFirst,
    usesWater,
    usesEthanol,
    usesWax,
    usesEdgeClamp,
    usesMerge,
    distinctTimingSlots: timingSlotsUsed.size,
  };
}

/**
 * Exhaustive merged-duplicate solver using the exact linear-homomorphism property:
 * Since pigments move completely independently (stopping only at wax or the paper edge)
 * and duplicates merge via set union, for any fixed wash sequence W_0..W_{k-1}:
 *   FinalBoard = Final(printed) U Union_i Final(drop_i).
 *
 * A drop (ink, slot, cell) is viable iff ALL of its pigments land on target cells (because
 * merging can never erase a pigment from a non-target cell). Exact bitmask set cover over
 * viable drops proves optimality with zero false negatives and zero false positives.
 */
export function solveLevel(level: LevelDef, options: SolveOptions = {}): SolveResult {
  const t0 = performance.now();
  const maxParBound = options.maxPar ?? Infinity;
  const maxRuns = options.maxRuns ?? (Number.isFinite(maxParBound) ? maxParBound : 4);
  const maxSamples = options.maxSampleSolutions ?? 8;
  const disallowUnwashed = options.disallowUnwashed ?? false;

  const { width, height } = level;
  const numCells = width * height;
  const wax = new Uint8Array(numCells);
  for (const [wx, wy] of level.wax) {
    wax[wy * width + wx] = 1;
  }

  const initialBoard = createBoardFromLevel(level);
  const targetBoard = createTargetBoard(width, height, level.target, level.wax);

  // Index every target pigment atom (pIdx, cell) -> bit 0..T-1
  const targetAtomIndex: Int16Array[] = [
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
  ];
  let atomCount = 0;
  for (let c = 0; c < numCells; c++) {
    if (wax[c]) continue;
    const tc = targetBoard.cells[c];
    if (tc.B) targetAtomIndex[0][c] = atomCount++;
    if (tc.P) targetAtomIndex[1][c] = atomCount++;
    if (tc.Y) targetAtomIndex[2][c] = atomCount++;
  }

  if (atomCount > 30) {
    throw new Error(`Target has ${atomCount} pigment atoms (exceeds 30-bit solver mask)`);
  }
  const fullTargetMask = atomCount === 0 ? 0 : (1 << atomCount) - 1;

  const printedAtoms: Array<{ pIdx: number; cell: number }> = [];
  for (let c = 0; c < numCells; c++) {
    if (wax[c]) continue;
    const ic = initialBoard.cells[c];
    if (ic.B) printedAtoms.push({ pIdx: 0, cell: c });
    if (ic.P) printedAtoms.push({ pIdx: 1, cell: c });
    if (ic.Y) printedAtoms.push({ pIdx: 2, cell: c });
  }
  const hasPrinted = printedAtoms.length > 0;

  const allowedRuns = buildRunList(level);
  const numRuns = allowedRuns.length;
  const stepTable = precomputeStepTable(level, allowedRuns);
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
  let allOptimalUseMerge = true;
  let anyOptimalUsesMerge = false;
  let allOptimalUseUnwashed = true;
  let anyOptimalUsesUnwashed = false;
  let allOptimalUseWashFirst = true;
  let anyOptimalUsesWashFirst = false;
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
      allOptimalUseMerge = true;
      anyOptimalUsesMerge = false;
      allOptimalUseUnwashed = true;
      anyOptimalUsesUnwashed = false;
      allOptimalUseWashFirst = true;
      anyOptimalUsesWashFirst = false;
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
    if (!sol.usesMerge) allOptimalUseMerge = false;
    if (sol.usesMerge) anyOptimalUsesMerge = true;
    if (!sol.usesUnwashedDot) allOptimalUseUnwashed = false;
    if (sol.usesUnwashedDot) anyOptimalUsesUnwashed = true;
    if (!sol.usesWashFirst) allOptimalUseWashFirst = false;
    if (sol.usesWashFirst) anyOptimalUsesWashFirst = true;
    if (sol.usesEdgeClamp) anyOptimalUsesEdgeClamp = true;

    if (sampleSolutions.length < maxSamples) {
      sampleSolutions.push(sol);
    }
  };

  let searchedUpToRuns = 0;
  const startK = disallowUnwashed ? 1 : 0;

  for (let k = startK; k <= maxRuns; k++) {
    const minDropsNeeded = hasPrinted ? 0 : 1;
    if (k + minDropsNeeded > bestPar) break;
    searchedUpToRuns = k;

    // dest[pos][pIdx][c] = exact final cell of pigment pIdx starting at cell c in slot `pos`
    // after executing chosenRuns[pos .. k-1].
    const dest: Int16Array[][] = Array.from({ length: k + 1 }, () => [
      new Int16Array(numCells),
      new Int16Array(numCells),
      new Int16Array(numCells),
    ]);
    for (let pIdx = 0; pIdx < 3; pIdx++) {
      for (let c = 0; c < numCells; c++) {
        dest[k][pIdx][c] = c;
      }
    }

    const viableAtSlot: ViableDot[][] = new Array(k + 1);
    const computeViableAtSlot = (slot: number): ViableDot[] => {
      if (slot === k && disallowUnwashed) return [];
      const out: ViableDot[] = [];
      const d0 = dest[slot][0];
      const d1 = dest[slot][1];
      const d2 = dest[slot][2];
      const t0Mask = targetAtomIndex[0];
      const t1Mask = targetAtomIndex[1];
      const t2Mask = targetAtomIndex[2];

      for (let i = 0; i < openCells.length; i++) {
        const c = openCells[i];
        const aB = t0Mask[d0[c]];
        const aP = t1Mask[d1[c]];
        const aY = t2Mask[d2[c]];

        for (let j = 0; j < allowedInkIndices.length; j++) {
          const inkIdx = allowedInkIndices[j];
          const pList = INK_PIGMENT_INDICES[inkIdx];
          let mask = 0;
          let ok = true;
          for (let m = 0; m < pList.length; m++) {
            const pIdx = pList[m];
            const atom = pIdx === 0 ? aB : pIdx === 1 ? aP : aY;
            if (atom < 0) {
              ok = false;
              break;
            }
            mask |= 1 << atom;
          }
          if (ok) {
            out.push({ inkIdx, slot, cell: c, mask });
          }
        }
      }
      return out;
    };

    viableAtSlot[k] = computeViableAtSlot(k);
    const chosenRuns: number[] = new Array(k).fill(0);

    const emitSolutionsForChosenGroups = (
      groups: MaskGroup[],
      chosenGroupIndices: number[],
      depth: number
    ) => {
      const pickedDots: ViableDot[] = new Array(depth);

      const expand = (gPos: number, hasSlotZero: boolean) => {
        if (gPos === depth) {
          if (k > 0 && !hasPrinted && !hasSlotZero) return;

          const actions: GameAction[] = [];
          for (let t = 0; t <= k; t++) {
            const slotDots: ViableDot[] = [];
            for (let d = 0; d < depth; d++) {
              if (pickedDots[d].slot === t) slotDots.push(pickedDots[d]);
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

        const list = groups[chosenGroupIndices[gPos]].drops;
        for (let i = 0; i < list.length; i++) {
          const dot = list[i];
          pickedDots[gPos] = dot;
          expand(gPos + 1, hasSlotZero || dot.slot === 0);
        }
      };

      expand(0, false);
    };

    const solveForCompleteRunSeq = () => {
      // 1. Check all printed pigments land inside target
      let printedMask = 0;
      if (hasPrinted) {
        const d0 = dest[0];
        for (let i = 0; i < printedAtoms.length; i++) {
          const pa = printedAtoms[i];
          const fc = d0[pa.pIdx][pa.cell];
          const atom = targetAtomIndex[pa.pIdx][fc];
          if (atom < 0) return; // Prune: printed pigment lands off-target!
          printedMask |= 1 << atom;
        }
      }

      // 2. Check 0-drop solution (possible only if printed pigments already cover fullTargetMask)
      if (printedMask === fullTargetMask) {
        if (k > 0 && k <= bestPar) {
          const actions: GameAction[] = [];
          for (let t = 0; t < k; t++) {
            actions.push(allowedRuns[chosenRuns[t]]);
          }
          recordSolution(inspectSolution(level, actions));
        }
        return;
      }

      const maxDropsAllowed = bestPar - k;
      if (maxDropsAllowed <= 0) return;

      // 3. Group all viable drops across slots 0..k by their target coverage bitmask
      const maskMap = new Map<number, ViableDot[]>();
      let unionAllViable = printedMask;
      let anySlotZero = false;

      for (let t = 0; t <= k; t++) {
        const list = viableAtSlot[t];
        if (t === 0 && list.length > 0) anySlotZero = true;
        for (let i = 0; i < list.length; i++) {
          const dot = list[i];
          // A drop whose footprint is already fully covered by printedMask adds 0 coverage
          if ((printedMask | dot.mask) === printedMask) continue;
          unionAllViable |= dot.mask;
          let bucket = maskMap.get(dot.mask);
          if (!bucket) {
            bucket = [];
            maskMap.set(dot.mask, bucket);
          }
          bucket.push(dot);
        }
      }

      // Fast impossibility check: even taking ALL viable drops cannot cover fullTargetMask
      if (unionAllViable !== fullTargetMask) return;
      if (k > 0 && !hasPrinted && !anySlotZero) return;

      const groups: MaskGroup[] = [];
      for (const [mask, drops] of maskMap.entries()) {
        groups.push({ mask, drops });
      }
      // Sort largest-coverage masks first for fast pruning
      groups.sort((a, b) => popcount(b.mask) - popcount(a.mask) || a.mask - b.mask);

      // Suffix union masks for instant branch-and-bound pruning
      const nGroups = groups.length;
      const suffixUnion = new Int32Array(nGroups + 1);
      for (let i = nGroups - 1; i >= 0; i--) {
        suffixUnion[i] = suffixUnion[i + 1] | groups[i].mask;
      }

      const chosenIndices: number[] = [];

      const searchCover = (startIdx: number, curMask: number, depth: number) => {
        if (curMask === fullTargetMask) {
          emitSolutionsForChosenGroups(groups, chosenIndices, depth);
          return;
        }
        const remainingDrops = bestPar - k - depth;
        if (remainingDrops <= 0) return;
        if (startIdx >= nGroups) return;
        if ((curMask | suffixUnion[startIdx]) !== fullTargetMask) return;

        // Every drop covers at most 3 target atoms -> lower bound on drops needed
        const missingBits = popcount(fullTargetMask ^ curMask);
        if (missingBits > remainingDrops * 3) return;

        for (let i = startIdx; i < nGroups; i++) {
          if ((curMask | suffixUnion[i]) !== fullTargetMask) break;
          const gMask = groups[i].mask;
          const nextMask = curMask | gMask;
          if (nextMask === curMask) continue; // Redundant drop cannot be optimal

          chosenIndices[depth] = i;
          searchCover(i + 1, nextMask, depth + 1);
        }
      };

      searchCover(0, printedMask, 0);
    };

    const dfsRuns = (pos: number) => {
      if (pos < 0) {
        solveForCompleteRunSeq();
        return;
      }

      const nextD0 = dest[pos + 1][0];
      const nextD1 = dest[pos + 1][1];
      const nextD2 = dest[pos + 1][2];
      const curD0 = dest[pos][0];
      const curD1 = dest[pos][1];
      const curD2 = dest[pos][2];

      for (let rIdx = 0; rIdx < numRuns; rIdx++) {
        if (k + minDropsNeeded > bestPar) return;
        chosenRuns[pos] = rIdx;
        const step0 = stepTable[rIdx][0];
        const step1 = stepTable[rIdx][1];
        const step2 = stepTable[rIdx][2];

        for (let c = 0; c < numCells; c++) {
          curD0[c] = nextD0[step0[c]];
          curD1[c] = nextD1[step1[c]];
          curD2[c] = nextD2[step2[c]];
        }

        viableAtSlot[pos] = computeViableAtSlot(pos);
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
    allOptimalUseMerge: solutionCount > 0 ? allOptimalUseMerge : false,
    anyOptimalUsesMerge: solutionCount > 0 ? anyOptimalUsesMerge : false,
    allOptimalUseUnwashed: solutionCount > 0 ? allOptimalUseUnwashed : false,
    anyOptimalUsesUnwashed: solutionCount > 0 ? anyOptimalUsesUnwashed : false,
    allOptimalUseWashFirst: solutionCount > 0 ? allOptimalUseWashFirst : false,
    anyOptimalUsesWashFirst: solutionCount > 0 ? anyOptimalUsesWashFirst : false,
    anyOptimalUsesEdgeClamp: solutionCount > 0 ? anyOptimalUsesEdgeClamp : false,
    searchMs: performance.now() - t0,
    searchedUpToRuns,
  };
}

function popcount(n: number): number {
  let x = n;
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

/**
 * Verify that a level's canonicalSolution obeys merged-duplicate drop legality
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
  if (solve.allOptimalUseMerge) score += 0.95;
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
