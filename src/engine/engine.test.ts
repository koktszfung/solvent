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
import { BoardState, GameAction, LevelDef, formatCoord, parseCoord } from './types';
import { CAMPAIGN_LEVELS } from '../levels/campaign';

function serializeBoard(b: BoardState): string {
  return b.cells.map((c) => `${c.B ? 1 : 0}${c.P ? 1 : 0}${c.Y ? 1 : 0}`).join('|');
}

/**
 * Independent naive forward BFS on tiny boards to cross-verify the merged-duplicate solver.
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

function formatTargetSummary(level: LevelDef): string {
  return level.target
    .map((t) => {
      const cols: string[] = [];
      if (t.B) cols.push('B');
      if (t.P) cols.push('P');
      if (t.Y) cols.push('Y');
      return `${formatCoord(t.x, t.y)}:${cols.join('+')}`;
    })
    .sort()
    .join(' ');
}

function normalizeSpecTarget(spec: string): string {
  return spec.trim().split(/\s+/).sort().join(' ');
}

describe('SOLVENT merged-duplicate physics simulator & exhaustive audit', () => {
  it('separates a black dot in water (B1 P2 Y3) and ethanol (Y1 B2 P3) into set cells', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 2, 4); // C5

    const water = simulateWash(b1, { type: 'run', solvent: 'water', dir: 'E' });
    expect(water.nextBoard.cells[4 * 9 + 3]).toEqual({ B: true, P: false, Y: false });
    expect(water.nextBoard.cells[4 * 9 + 4]).toEqual({ B: false, P: true, Y: false });
    expect(water.nextBoard.cells[4 * 9 + 5]).toEqual({ B: false, P: false, Y: true });
    expect(boardPigmentTotals(water.nextBoard)).toEqual({ B: 1, P: 1, Y: 1 });

    const ethanol = simulateWash(b1, { type: 'run', solvent: 'ethanol', dir: 'E' });
    expect(ethanol.nextBoard.cells[4 * 9 + 3]).toEqual({ B: false, P: false, Y: true });
    expect(ethanol.nextBoard.cells[4 * 9 + 4]).toEqual({ B: true, P: false, Y: false });
    expect(ethanol.nextBoard.cells[4 * 9 + 5]).toEqual({ B: false, P: true, Y: false });
  });

  it('merges duplicate pigments at wax without queuing (5-1 Sandbar)', () => {
    const [gx, gy] = parseCoord('G5');
    const [cx, cy] = parseCoord('C5');
    const [dx, dy] = parseCoord('D5');
    let b = createEmptyBoard(9, 9, [[gx, gy]]);
    b = applyDot(b, 'G', cx, cy); // B+Y at C5
    b = applyDot(b, 'G', dx, dy); // B+Y at D5
    expect(boardPigmentTotals(b)).toEqual({ B: 2, P: 0, Y: 2 });

    // Water E: both Ys hit wax at G5 and merge at F5 -> only ONE Y remains!
    const res = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(res.hitAnyWax).toBe(true);
    expect(res.hitAnyMerge).toBe(true);
    expect(boardPigmentTotals(res.nextBoard)).toEqual({ B: 2, P: 0, Y: 1 });

    const at = (coord: string) => {
      const [x, y] = parseCoord(coord);
      return res.nextBoard.cells[y * 9 + x];
    };
    expect(at('D5')).toEqual({ B: true, P: false, Y: false });
    expect(at('E5')).toEqual({ B: true, P: false, Y: false });
    expect(at('F5')).toEqual({ B: false, P: false, Y: true });
  });

  it('merges duplicate pigments at the paper edge without blocking (5-2 Selvage)', () => {
    const [fx, fy] = parseCoord('F5');
    const [gx, gy] = parseCoord('G5');
    let b = createEmptyBoard(9, 9);
    b = applyDot(b, 'O', fx, fy); // P+Y at F5
    b = applyDot(b, 'O', gx, gy); // P+Y at G5

    // Ethanol E: P moves 3 (both F5:P and G5:P stop at edge I5 and merge into one P!)
    const res = simulateWash(b, { type: 'run', solvent: 'ethanol', dir: 'E' });
    expect(res.hitAnyEdge).toBe(true);
    expect(res.hitAnyMerge).toBe(true);
    expect(boardPigmentTotals(res.nextBoard)).toEqual({ B: 0, P: 1, Y: 2 });

    const at = (coord: string) => {
      const [x, y] = parseCoord(coord);
      return res.nextBoard.cells[y * 9 + x];
    };
    expect(at('G5')).toEqual({ B: false, P: false, Y: true });
    expect(at('H5')).toEqual({ B: false, P: false, Y: true });
    expect(at('I5')).toEqual({ B: false, P: true, Y: false });
  });

  it('allows dropping onto existing/printed pigment and two different bottles in the same cell/turn, forbidding ONLY wax and exact duplicates', () => {
    const [cx, cy] = parseCoord('C5');
    const [wx, wy] = parseCoord('F5');
    const b = createEmptyBoard(9, 9, [[wx, wy]], [{ x: cx, y: cy, B: true }]);

    // Dropping V (B+P) onto printed B at C5 is LEGAL and merges B -> {B, P}
    expect(checkDropLegality(b, 'V', cx, cy).legal).toBe(true);
    const afterV = applyDot(b, 'V', cx, cy);
    expect(afterV.cells[cy * 9 + cx]).toEqual({ B: true, P: true, Y: false });

    // Dropping a DIFFERENT bottle O (P+Y) onto the same cell in the same turn is LEGAL -> merges to {B, P, Y}
    expect(checkDropLegality(afterV, 'O', cx, cy, ['V']).legal).toBe(true);
    const afterO = applyDot(afterV, 'O', cx, cy);
    expect(afterO.cells[cy * 9 + cx]).toEqual({ B: true, P: true, Y: true });

    // Exact duplicate (same bottle V, same cell C5, same turn) is FORBIDDEN
    const dupCheck = checkDropLegality(afterV, 'V', cx, cy, ['V']);
    expect(dupCheck.legal).toBe(false);
    expect(dupCheck.reason).toBe('duplicate');
    expect(formatIllegalDropReason(cx, cy, dupCheck)).toContain('Purple');

    // Dropping onto wax is FORBIDDEN
    const waxCheck = checkDropLegality(b, 'K', wx, wy);
    expect(waxCheck.legal).toBe(false);
    expect(waxCheck.reason).toBe('wax');
    expect(formatIllegalDropReason(wx, wy, waxCheck)).toBe('F5 is wax');

    // tryReplayActions accepts different bottles same cell same turn, rejects exact duplicate same turn, accepts same bottle in later turn
    const legalSeq: GameAction[] = [
      { type: 'dot', ink: 'G', x: cx, y: cy },
      { type: 'dot', ink: 'V', x: cx, y: cy },
      { type: 'run', solvent: 'water', dir: 'E' },
      { type: 'dot', ink: 'G', x: cx, y: cy },
    ];
    expect(tryReplayActions({ width: 9, height: 9, wax: [], printed: [] }, legalSeq).valid).toBe(true);

    const dupSeq: GameAction[] = [
      { type: 'dot', ink: 'G', x: cx, y: cy },
      { type: 'dot', ink: 'G', x: cx, y: cy },
    ];
    expect(tryReplayActions({ width: 9, height: 9, wax: [], printed: [] }, dupSeq).valid).toBe(false);
  });

  it('cross-verifies merged-duplicate solver against independent brute-force BFS', () => {
    // 5x5 board with wax, printed pigment, wash-first, and drop-onto-existing merge
    const actions: GameAction[] = [
      { type: 'run', solvent: 'water', dir: 'E' },
      { type: 'dot', ink: 'V', x: 2, y: 2 },
      { type: 'run', solvent: 'ethanol', dir: 'S' },
    ];
    const wax: Array<[number, number]> = [[4, 2]];
    const printed = [{ x: 1, y: 2, B: true }];
    const finalBoard = replayActions({ width: 5, height: 5, wax, printed }, actions);
    const level: LevelDef = {
      id: 'test-merge-bfs',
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
      solvents: ['water', 'ethanol'],
      directions: ['E', 'S'],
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
  });

  it('AUDITS ALL 25 LEVELS: canonical programme exact at par AND no solution exists below par under each tray', () => {
    const EXPECTED: Record<string, { par: number; target: string }> = {
      '1-1': { par: 2, target: 'D5:B E5:P F5:Y' },
      '1-2': { par: 2, target: 'D5:B F5:Y' },
      '1-3': { par: 3, target: 'D4:Y F5:Y D6:B F6:P' },
      '1-4': { par: 3, target: 'C5:B D5:B E5:P+Y' },
      '2-1': { par: 3, target: 'D4:B E5:P F6:Y' },
      '2-2': { par: 4, target: 'D4:P E5:B+Y G7:B' },
      '2-3': { par: 4, target: 'C4:B G4:B D5:P G5:P E6:Y G6:Y' },
      '2-4': { par: 4, target: 'D5:B+P E5:Y H5:Y' },
      '2-5': { par: 4, target: 'C3:B E3:B+P D4:P E5:Y' },
      '3-1': { par: 2, target: 'D5:Y E5:B F5:P' },
      '3-2': { par: 3, target: 'F4:Y D5:B E6:P' },
      '3-3': { par: 3, target: 'E5:B F5:Y G5:P' },
      '3-4': { par: 4, target: 'E2:B E5:B+P+Y E8:Y' },
      '4-1': { par: 2, target: 'D5:B E5:P+Y' },
      '4-2': { par: 3, target: 'E5:B E6:P E8:Y' },
      '4-3': { par: 3, target: 'E5:B E6:P D7:Y' },
      '5-1': { par: 3, target: 'D5:B E5:B F5:Y' },
      '5-2': { par: 3, target: 'G5:Y H5:Y I5:P' },
      '5-3': { par: 4, target: 'C4:B C5:P E6:Y' },
      '5-4': { par: 4, target: 'F4:Y D5:B F6:P' },
      '5-5': { par: 4, target: 'H4:Y H5:Y G6:P' },
      '6-1': { par: 3, target: 'E7:B E8:P' },
      '6-2': { par: 4, target: 'D7:B D8:P E8:P' },
      '6-3': { par: 4, target: 'D5:Y E5:Y G5:P' },
      '6-4': { par: 5, target: 'D5:Y E5:P D6:B' },
    };

    expect(CAMPAIGN_LEVELS.length).toBe(25);
    for (const lvl of CAMPAIGN_LEVELS) {
      const exp = EXPECTED[lvl.id];
      expect(exp).toBeDefined();
      expect(lvl.canonicalSolution.length).toBe(exp.par);
      expect(formatTargetSummary(lvl)).toBe(normalizeSpecTarget(exp.target));

      const canon = verifyCanonicalSolution(lvl);
      expect(canon.valid).toBe(true);
      expect(canon.moves).toBe(exp.par);

      // Exhaustive proof: no solution exists below par under this level's tray
      const belowPar = solveLevel(lvl, { maxRuns: exp.par - 1, maxPar: exp.par - 1 });
      expect(belowPar.solvable).toBe(false);

      // Exhaustive proof: true par === exp.par
      const atPar = solveLevel(lvl, { maxRuns: exp.par, maxPar: exp.par });
      expect(atPar.solvable).toBe(true);
      expect(atPar.par).toBe(exp.par);
    }
  });
});
