import { describe, expect, it } from 'bun:test';
import {
  applyDot,
  boardPigmentTotals,
  boardToTargetSpecs,
  checkDropLegality,
  createEmptyBoard,
  formatIllegalDropReason,
  replayActions,
  simulateWash,
  tryReplayActions,
} from './simulator';
import { solveLevel, verifyCanonicalSolution } from './solver';
import { BoardState, GameAction, LevelDef, MAX_PIGMENT_COUNT, parseCoord } from './types';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { EXCESS_CROSS_PERP_FACTOR, EXCESS_CROSS_TRIANGLE_Y_OFFSET, getWeightedCellColor } from '../ui/renderer';

function serializeBoard(b: BoardState): string {
  return b.cells.map((c) => `${c.B}${c.P}${c.Y}`).join('|');
}

/**
 * Independent naive forward BFS on tiny boards to cross-verify the cap-at-3 stacking solver.
 */
function bruteForcePar(level: LevelDef, maxDepth: number): number | null {
  const start = createEmptyBoard(level.width, level.height, level.wax, level.printed);
  const targetBoard = replayActions(level, level.canonicalSolution);
  const targetKey = serializeBoard(targetBoard);
  const startKey = serializeBoard(start);
  if (startKey === targetKey) return 0;

  const visited = new Set<string>([startKey]);
  let frontier: BoardState[] = [start];

  for (let depth = 1; depth <= maxDepth; depth++) {
    const nextFrontier: BoardState[] = [];
    for (const board of frontier) {
      for (const ink of level.inks) {
        for (let y = 0; y < level.height; y++) {
          for (let x = 0; x < level.width; x++) {
            if (!checkDropLegality(board, ink, x, y).legal) continue;
            const nb = applyDot(board, ink, x, y);
            const key = serializeBoard(nb);
            if (key === targetKey) return depth;
            if (!visited.has(key)) {
              visited.add(key);
              nextFrontier.push(nb);
            }
          }
        }
      }
      for (const solvent of level.solvents) {
        for (const dir of level.directions) {
          const nb = simulateWash(board, { type: 'run', solvent, dir }).nextBoard;
          const key = serializeBoard(nb);
          if (key === targetKey) return depth;
          if (!visited.has(key)) {
            visited.add(key);
            nextFrontier.push(nb);
          }
        }
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

describe('SOLVENT cap-at-3 stacking simulator, weighted 64-color palette & exhaustive audit', () => {
  it('separates a black dot in water (B1 P2 Y3) and ethanol (Y1 B2 P3) into counted cells', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 2, 4); // C5

    const water = simulateWash(b1, { type: 'run', solvent: 'water', dir: 'E' });
    expect(water.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(water.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(water.nextBoard.cells[4 * 9 + 5]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(boardPigmentTotals(water.nextBoard)).toEqual({ B: 1, P: 1, Y: 1 });

    const ethanol = simulateWash(b1, { type: 'run', solvent: 'ethanol', dir: 'E' });
    expect(ethanol.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(ethanol.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(ethanol.nextBoard.cells[4 * 9 + 5]).toEqual({ B: 0, P: 1, Y: 0 });
  });

  it('stacks matching pigment up to 3 and merges any 4th layer cleanly into 3 (6-1 The Funnel)', () => {
    expect(MAX_PIGMENT_COUNT).toBe(3);
    const [wx, wy] = parseCoord('E6');
    let b = createEmptyBoard(9, 9, [[wx, wy]]);
    // Four Green drops on B2..B5 -> W-> -> W↓ slams all 4 Yellows into E6 wax -> E5: Y=3 (capped from 4!)
    for (const coord of ['B2', 'B3', 'B4', 'B5']) {
      const [x, y] = parseCoord(coord);
      b = applyDot(b, 'G', x, y);
    }
    expect(boardPigmentTotals(b)).toEqual({ B: 4, P: 0, Y: 4 });

    const w1 = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(w1.hitAnyCap).toBe(false);
    expect(boardPigmentTotals(w1.nextBoard)).toEqual({ B: 4, P: 0, Y: 4 });

    const w2 = simulateWash(w1.nextBoard, { type: 'run', solvent: 'water', dir: 'S' });
    expect(w2.hitAnyWax).toBe(true);
    expect(w2.hitAnyStack).toBe(true);
    expect(w2.hitAnyCap).toBe(true);
    expect(w2.hitAnyMerge).toBe(true);
    expect(boardPigmentTotals(w2.nextBoard)).toEqual({ B: 4, P: 0, Y: 3 });

    const [e5x, e5y] = parseCoord('E5');
    expect(w2.nextBoard.cells[e5y * 9 + e5x]).toEqual({ B: 0, P: 0, Y: 3 });
  });

  it('allows stacking all 4 bottles on one cell (reaching B3 P3 Y3) and caps a 4th layer on drop without blocking', () => {
    const [cx, cy] = parseCoord('C5');
    const [wx, wy] = parseCoord('F5');
    let b = createEmptyBoard(9, 9, [[wx, wy]]);

    // Stacking K + G + V + O on C5 yields exact B3 P3 Y3 (zero overflow yet!)
    b = applyDot(b, 'K', cx, cy);
    b = applyDot(b, 'G', cx, cy);
    b = applyDot(b, 'V', cx, cy);
    b = applyDot(b, 'O', cx, cy);
    expect(b.cells[cy * 9 + cx]).toEqual({ B: 3, P: 3, Y: 3 });

    // Adding another K on a later turn onto B3 P3 Y3 stays legal and clamps cleanly at 3
    const clamped = applyDot(b, 'K', cx, cy);
    expect(clamped.cells[cy * 9 + cx]).toEqual({ B: 3, P: 3, Y: 3 });

    // Exact duplicate (same bottle, same cell, same turn) is FORBIDDEN
    const dupCheck = checkDropLegality(b, 'V', cx, cy, ['V']);
    expect(dupCheck.legal).toBe(false);
    expect(dupCheck.reason).toBe('duplicate');
    expect(formatIllegalDropReason(cx, cy, dupCheck)).toContain('Purple');

    // Dropping onto wax is FORBIDDEN
    const waxCheck = checkDropLegality(b, 'K', wx, wy);
    expect(waxCheck.legal).toBe(false);
    expect(waxCheck.reason).toBe('wax');
    expect(formatIllegalDropReason(wx, wy, waxCheck)).toBe('F5 is wax');

    // Legal multi-turn sequence with same bottle in different turns
    const legalSeq: GameAction[] = [
      { type: 'dot', ink: 'G', x: cx, y: cy },
      { type: 'dot', ink: 'V', x: cx, y: cy },
      { type: 'run', solvent: 'water', dir: 'E' },
      { type: 'dot', ink: 'G', x: cx, y: cy },
    ];
    expect(tryReplayActions({ width: 9, height: 9, wax: [], printed: [] }, legalSeq).valid).toBe(true);
  });

  it('preserves exact 7 anchor hex colors and locked 0.44r excess cross constants in renderer', () => {
    expect(getWeightedCellColor({ B: 1, P: 0, Y: 0 })).toBe('#1D56A8');
    expect(getWeightedCellColor({ B: 0, P: 1, Y: 0 })).toBe('#C8286B');
    expect(getWeightedCellColor({ B: 0, P: 0, Y: 1 })).toBe('#DC9000');
    expect(getWeightedCellColor({ B: 1, P: 0, Y: 1 })).toBe('#1E7A50');
    expect(getWeightedCellColor({ B: 1, P: 1, Y: 0 })).toBe('#6B3691');
    expect(getWeightedCellColor({ B: 0, P: 1, Y: 1 })).toBe('#D65C14');
    expect(getWeightedCellColor({ B: 1, P: 1, Y: 1 })).toBe('#27232A');
    // No darkening: proportional scaling keeps exact anchor color
    expect(getWeightedCellColor({ B: 3, P: 0, Y: 0 })).toBe('#1D56A8');
    expect(getWeightedCellColor({ B: 2, P: 2, Y: 2 })).toBe('#27232A');
    // Weighted intermediate color differs cleanly from 1:1 anchor
    expect(getWeightedCellColor({ B: 2, P: 0, Y: 1 })).not.toBe('#1E7A50');
    expect(EXCESS_CROSS_PERP_FACTOR).toBe(0.44);
    expect(EXCESS_CROSS_TRIANGLE_Y_OFFSET).toBe(0.28);
  });

  it('cross-verifies cap-at-3 solver against independent brute-force BFS on a 5x5 board with capping', () => {
    // 5x5 board with wax, printed Y2, and a cap-3 overflow (Y2 + Y1 + Y1 -> Y3!)
    const actions: GameAction[] = [
      { type: 'dot', ink: 'G', x: 1, y: 2 },
      { type: 'dot', ink: 'O', x: 2, y: 2 },
      { type: 'run', solvent: 'water', dir: 'E' },
    ];
    const wax: Array<[number, number]> = [[4, 2]];
    const printed = [{ x: 3, y: 2, Y: 2 }];
    const finalBoard = replayActions({ width: 5, height: 5, wax, printed }, actions);
    expect(finalBoard.cells[2 * 5 + 3].Y).toBe(3);

    const level: LevelDef = {
      id: 'test-cap3-bfs',
      index: 0,
      chapter: 0,
      chapterTitle: 'Test',
      title: 'Test',
      subtitle: '',
      width: 5,
      height: 5,
      wax,
      printed,
      inks: ['G', 'V', 'O'],
      solvents: ['water'],
      directions: ['E'],
      preview: false,
      target: boardToTargetSpecs(finalBoard),
      canonicalSolution: actions,
    };

    const bf = bruteForcePar(level, 3);
    const solved = solveLevel(level, { maxRuns: 3, maxPar: 3 });
    expect(verifyCanonicalSolution(level).valid).toBe(true);
    expect(solved.solvable).toBe(true);
    expect(solved.par).toBe(bf);
    expect(solved.par).toBe(3);
    expect(solved.anyOptimalUsesCap).toBe(true);
  });

  it('AUDITS ALL 33 LEVELS: canonical programme exact at par AND no shortcut exists below par', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(33);
    for (const lvl of CAMPAIGN_LEVELS) {
      const par = lvl.canonicalSolution.length;
      const canon = verifyCanonicalSolution(lvl);
      expect(canon.valid).toBe(true);
      expect(canon.moves).toBe(par);

      // Exhaustive proof: no solution exists below par
      const belowPar = solveLevel(lvl, { maxRuns: Math.min(4, par - 1), maxPar: par - 1 });
      expect(belowPar.solvable).toBe(false);

      // Exhaustive proof: true par === canonicalSolution.length
      const atPar = solveLevel(lvl, { maxRuns: Math.min(4, par), maxPar: par });
      expect(atPar.solvable).toBe(true);
      expect(atPar.par).toBe(par);

      if (lvl.chapter === 6 || lvl.id === '7-5') {
        expect(atPar.allOptimalUseCap).toBe(true);
        expect(atPar.solutionCount).toBe(1);
      }
    }
  });
});
