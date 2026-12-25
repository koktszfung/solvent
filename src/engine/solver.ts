import {
  ALL_INKS,
  DIR_META,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  MAX_PIGMENT_COUNT,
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
  /** True when same-colour pigment stacked to >= 2 on any cell */
  usesStack: boolean;
  /** True when same-colour pigment exceeded MAX_PIGMENT_COUNT (3) and capped to 3 */
  usesCap: boolean;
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
  allOptimalUseStack: boolean;
  anyOptimalUsesStack: boolean;
  allOptimalUseCap: boolean;
  anyOptimalUsesCap: boolean;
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
  atoms: number[];
  key: number;
}

interface FootprintGroup {
  key: number;
  atoms: number[];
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
 * Under cap-at-3 stacking physics, pigments move independently, stopping only at wax or edge.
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
  let usesStack = false;
  let usesCap = false;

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
        const raw = cell[p] + 1;
        if (raw >= 2) usesStack = true;
        if (raw > MAX_PIGMENT_COUNT) usesCap = true;
        cell[p] = Math.min(MAX_PIGMENT_COUNT, raw);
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
      if (res.hitAnyStack) usesStack = true;
      if (res.hitAnyCap) usesCap = true;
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
    usesStack,
    usesCap,
    distinctTimingSlots: timingSlotsUsed.size,
  };
}

/**
 * Exhaustive cap-at-3 stacking solver exploiting the exact semiring homomorphism:
 * Since pigments move independently (stopping only at wax or the paper edge),
 * pigments of the same colour on the same cell never split apart on later washes,
 * and min(3, min(3, a) + b) === min(3, a + b), for any fixed wash sequence W_0..W_{k-1}:
 *   FinalCell[c][p] = min(3, PrintedFinal[c][p] + sum_i DropFinal_i[c][p]).
 *
 * A drop (ink, slot, cell) is viable iff ALL of its pigments land on target atoms
 * (target[dest][p] > 0). Exact multiset cover with suffix capacity pruning proves
 * true par and enumerates all optimal solutions with zero false positives/negatives.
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

  // Index every target pigment atom (pIdx, cell) -> atomId 0..atomCount-1
  const targetAtomIndex: Int16Array[] = [
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
    new Int16Array(numCells).fill(-1),
  ];
  const targetNeedArr: number[] = [];
  for (let c = 0; c < numCells; c++) {
    if (wax[c]) continue;
    const tc = targetBoard.cells[c];
    if (tc.B > 0) {
      targetAtomIndex[0][c] = targetNeedArr.length;
      targetNeedArr.push(tc.B);
    }
    if (tc.P > 0) {
      targetAtomIndex[1][c] = targetNeedArr.length;
      targetNeedArr.push(tc.P);
    }
    if (tc.Y > 0) {
      targetAtomIndex[2][c] = targetNeedArr.length;
      targetNeedArr.push(tc.Y);
    }
  }
  const atomCount = targetNeedArr.length;
  if (atomCount > 250) {
    throw new Error(`Target has ${atomCount} pigment atoms (exceeds 250-atom key encoding)`);
  }
  const targetNeed = Uint8Array.from(targetNeedArr);

  const printedAtoms: Array<{ pIdx: number; cell: number; count: number }> = [];
  for (let c = 0; c < numCells; c++) {
    if (wax[c]) continue;
    const ic = initialBoard.cells[c];
    if (ic.B > 0) printedAtoms.push({ pIdx: 0, cell: c, count: ic.B });
    if (ic.P > 0) printedAtoms.push({ pIdx: 1, cell: c, count: ic.P });
    if (ic.Y > 0) printedAtoms.push({ pIdx: 2, cell: c, count: ic.Y });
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
  let allOptimalUseStack = true;
  let anyOptimalUsesStack = false;
  let allOptimalUseCap = true;
  let anyOptimalUsesCap = false;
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
      allOptimalUseStack = true;
      anyOptimalUsesStack = false;
      allOptimalUseCap = true;
      anyOptimalUsesCap = false;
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
    if (!sol.usesStack) allOptimalUseStack = false;
    if (sol.usesStack) anyOptimalUsesStack = true;
    if (!sol.usesCap) allOptimalUseCap = false;
    if (sol.usesCap) anyOptimalUsesCap = true;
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
      const t0 = targetAtomIndex[0];
      const t1 = targetAtomIndex[1];
      const t2 = targetAtomIndex[2];

      for (let i = 0; i < openCells.length; i++) {
        const c = openCells[i];
        const aB = t0[d0[c]];
        const aP = t1[d1[c]];
        const aY = t2[d2[c]];

        for (let j = 0; j < allowedInkIndices.length; j++) {
          const inkIdx = allowedInkIndices[j];
          const pList = INK_PIGMENT_INDICES[inkIdx];
          let ok = true;
          const atoms: number[] = [];
          for (let m = 0; m < pList.length; m++) {
            const pIdx = pList[m];
            const atom = pIdx === 0 ? aB : pIdx === 1 ? aP : aY;
            if (atom < 0) {
              ok = false;
              break;
            }
            atoms.push(atom);
          }
          if (ok) {
            atoms.sort((a, b) => a - b);
            const key =
              atoms.length === 2
                ? atoms[0] | (atoms[1] << 8) | (255 << 16)
                : atoms[0] | (atoms[1] << 8) | (atoms[2] << 16);
            out.push({ inkIdx, slot, cell: c, atoms, key });
          }
        }
      }
      return out;
    };

    viableAtSlot[k] = computeViableAtSlot(k);
    const chosenRuns: number[] = new Array(k).fill(0);

    const emitSolutionsForChosen = (
      groups: FootprintGroup[],
      chosen: Array<{ groupIdx: number; take: number }>,
      totalDots: number
    ) => {
      const pickedDots: ViableDot[] = new Array(totalDots);

      const expandGroup = (
        cPos: number,
        pickOffset: number,
        hasSlotZero: boolean
      ) => {
        if (cPos === chosen.length) {
          if (k > 0 && !hasPrinted && !hasSlotZero) return;

          const actions: GameAction[] = [];
          for (let t = 0; t <= k; t++) {
            const slotDots: ViableDot[] = [];
            for (let d = 0; d < totalDots; d++) {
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

        const { groupIdx, take } = chosen[cPos];
        const list = groups[groupIdx].drops;

        // Enumerate unordered combinations of `take` distinct drops from `list`
        const chooseComb = (startI: number, taken: number, slotZeroAcc: boolean) => {
          if (taken === take) {
            expandGroup(cPos + 1, pickOffset + take, slotZeroAcc);
            return;
          }
          const maxStart = list.length - (take - taken);
          for (let i = startI; i <= maxStart; i++) {
            const dot = list[i];
            pickedDots[pickOffset + taken] = dot;
            chooseComb(i + 1, taken + 1, slotZeroAcc || dot.slot === 0);
          }
        };

        chooseComb(0, 0, hasSlotZero);
      };

      expandGroup(0, 0, false);
    };

    const solveForCompleteRunSeq = () => {
      // 1. Apply printed pigments and verify none land off-target or overshoot non-capped targets
      const cur = new Uint8Array(atomCount);
      if (hasPrinted) {
        const d0 = dest[0];
        for (let i = 0; i < printedAtoms.length; i++) {
          const pa = printedAtoms[i];
          const fc = d0[pa.pIdx][pa.cell];
          const atom = targetAtomIndex[pa.pIdx][fc];
          if (atom < 0) return;
          const next = cur[atom] + pa.count;
          if (targetNeed[atom] < MAX_PIGMENT_COUNT && next > targetNeed[atom]) return;
          cur[atom] = Math.min(MAX_PIGMENT_COUNT, next);
        }
      }

      let initialMissing = 0;
      for (let a = 0; a < atomCount; a++) {
        initialMissing += targetNeed[a] - cur[a];
      }

      // 2. Check 0-drop solution (possible only if printed pigments already satisfy target)
      if (initialMissing === 0) {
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
      if (maxDropsAllowed <= 0 || initialMissing > maxDropsAllowed * 3) return;

      // 3. Group all viable drops across slots 0..k by their exact landing atom multiset
      const groupMap = new Map<number, FootprintGroup>();
      const totalCap = new Uint16Array(atomCount);
      let anySlotZero = false;

      for (let t = 0; t <= k; t++) {
        const list = viableAtSlot[t];
        for (let i = 0; i < list.length; i++) {
          const dot = list[i];
          const atoms = dot.atoms;

          // Prune drops that immediately overshoot a non-capped (<3) atom or add zero progress
          let overshoots = false;
          let addsProgress = false;
          for (let m = 0; m < atoms.length; m++) {
            const a = atoms[m];
            if (targetNeed[a] < MAX_PIGMENT_COUNT && cur[a] + 1 > targetNeed[a]) {
              overshoots = true;
              break;
            }
            if (cur[a] < targetNeed[a]) addsProgress = true;
          }
          if (overshoots || !addsProgress) continue;

          if (t === 0) anySlotZero = true;
          for (let m = 0; m < atoms.length; m++) {
            totalCap[atoms[m]]++;
          }

          let group = groupMap.get(dot.key);
          if (!group) {
            group = { key: dot.key, atoms, drops: [] };
            groupMap.set(dot.key, group);
          }
          group.drops.push(dot);
        }
      }

      if (k > 0 && !hasPrinted && !anySlotZero) return;

      // Fast impossibility check: every unsatisfied atom must be reachable by total available capacity
      for (let a = 0; a < atomCount; a++) {
        if (cur[a] + totalCap[a] < targetNeed[a]) return;
      }

      const groups = Array.from(groupMap.values());
      // Sort largest-footprint groups first (3 atoms before 2) for fast pruning
      groups.sort((a, b) => b.atoms.length - a.atoms.length || a.key - b.key);

      const nGroups = groups.length;
      // suffixCap[i * atomCount + a] = max additions to atom `a` from groups i..nGroups-1
      const suffixCap = new Uint16Array((nGroups + 1) * atomCount);
      for (let i = nGroups - 1; i >= 0; i--) {
        const base = i * atomCount;
        const nextBase = (i + 1) * atomCount;
        for (let a = 0; a < atomCount; a++) {
          suffixCap[base + a] = suffixCap[nextBase + a];
        }
        const avail = groups[i].drops.length;
        const atoms = groups[i].atoms;
        for (let m = 0; m < atoms.length; m++) {
          suffixCap[base + atoms[m]] += avail;
        }
      }

      const chosen: Array<{ groupIdx: number; take: number }> = [];

      const searchCover = (startIdx: number, depth: number, missingSum: number) => {
        if (missingSum === 0) {
          emitSolutionsForChosen(groups, chosen, depth);
          return;
        }
        const remainingDrops = bestPar - k - depth;
        if (remainingDrops <= 0) return;
        if (startIdx >= nGroups) return;
        if (missingSum > remainingDrops * 3) return;

        // Verify suffix capacity can still satisfy every atom
        const startOff = startIdx * atomCount;
        for (let a = 0; a < atomCount; a++) {
          if (cur[a] + suffixCap[startOff + a] < targetNeed[a]) return;
        }

        for (let i = startIdx; i < nGroups; i++) {
          const g = groups[i];
          const atoms = g.atoms;
          const avail = g.drops.length;
          const nextOff = (i + 1) * atomCount;

          let minTake = 0;
          let maxTake = Math.min(remainingDrops, avail);
          let maxUseful = 0;

          for (let m = 0; m < atoms.length; m++) {
            const a = atoms[m];
            const rem = targetNeed[a] - cur[a];
            if (rem > maxUseful) maxUseful = rem;
            if (targetNeed[a] < MAX_PIGMENT_COUNT) {
              if (rem < maxTake) maxTake = rem;
            }
            const reqFromI = rem - suffixCap[nextOff + a];
            if (reqFromI > minTake) minTake = reqFromI;
          }

          if (maxUseful < maxTake) maxTake = maxUseful;
          if (minTake > maxTake) break;

          const tryStart = Math.max(1, minTake);
          if (tryStart <= maxTake) {
            const prevVals = atoms.map((a) => cur[a]);
            for (let take = maxTake; take >= tryStart; take--) {
              let deltaMissing = 0;
              for (let m = 0; m < atoms.length; m++) {
                const a = atoms[m];
                const nv = Math.min(MAX_PIGMENT_COUNT, prevVals[m] + take);
                deltaMissing += nv - prevVals[m];
                cur[a] = nv;
              }
              if (deltaMissing > 0) {
                chosen.push({ groupIdx: i, take });
                searchCover(i + 1, depth + take, missingSum - deltaMissing);
                chosen.pop();
              }
              for (let m = 0; m < atoms.length; m++) {
                cur[atoms[m]] = prevVals[m];
              }
            }
          }

          // If skipping group `i` leaves any atom unsatisfiable, no later branch can succeed
          if (minTake > 0) break;
        }
      };

      searchCover(0, 0, initialMissing);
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
    allOptimalUseStack: solutionCount > 0 ? allOptimalUseStack : false,
    anyOptimalUsesStack: solutionCount > 0 ? anyOptimalUsesStack : false,
    allOptimalUseCap: solutionCount > 0 ? allOptimalUseCap : false,
    anyOptimalUsesCap: solutionCount > 0 ? anyOptimalUsesCap : false,
    allOptimalUseUnwashed: solutionCount > 0 ? allOptimalUseUnwashed : false,
    anyOptimalUsesUnwashed: solutionCount > 0 ? anyOptimalUsesUnwashed : false,
    allOptimalUseWashFirst: solutionCount > 0 ? allOptimalUseWashFirst : false,
    anyOptimalUsesWashFirst: solutionCount > 0 ? anyOptimalUsesWashFirst : false,
    anyOptimalUsesEdgeClamp: solutionCount > 0 ? anyOptimalUsesEdgeClamp : false,
    searchMs: performance.now() - t0,
    searchedUpToRuns,
  };
}

/**
 * Verify that a level's canonicalSolution obeys cap-at-3 stacking drop legality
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
    (t) => Number((t.B ?? 0) > 0) + Number((t.P ?? 0) > 0) + Number((t.Y ?? 0) > 0) >= 2
  );
  const hasStacked = level.target.some(
    (t) => (t.B ?? 0) >= 2 || (t.P ?? 0) >= 2 || (t.Y ?? 0) >= 2
  );
  const hasPrinted = level.printed.length > 0;

  let score = 0.8;
  score += solve.par * 0.52;
  score += solve.minRunsAtPar * 0.65;
  if (solve.allOptimalUseLateDot) score += 1.2;
  if (solve.allOptimalUseEthanol) score += 0.9;
  if (level.solvents.length > 1 && solve.allOptimalUseEthanol && solve.minRunsAtPar >= 2) {
    score += 0.35;
  }
  if (solve.allOptimalUseWax) score += 0.8;
  if (hasStacked || solve.allOptimalUseStack) score += 0.5;
  if (solve.allOptimalUseCap) score += 0.95;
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
