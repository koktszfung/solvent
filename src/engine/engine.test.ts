import { describe, expect, it } from 'bun:test';
import {
  applyDot,
  boardToTargetSpecs,
  createEmptyBoard,
  replayActions,
  simulateWash,
} from './simulator';
import { enumerateInkMultisets, solveLevel, verifyCanonicalSolution } from './solver';
import { BoardState, GameAction, LevelDef } from './types';

function serializeBoard(b: BoardState): string {
  return b.cells.map((c) => `${c.B},${c.P},${c.Y}`).join('|');
}

/**
 * Independent naive forward BFS on tiny boards to cross-verify our fast exhaustive solver.
 */
function bruteForcePar(level: LevelDef, maxDepth: number): number | null {
  const start = createEmptyBoard(level.width, level.height, level.wax);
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
            if (board.wax[y * level.width + x]) continue;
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

describe('SOLVENT core simulator & exhaustive solver (single-wash integer speeds)', () => {
  it('separates a black dot in water by exact integer speeds (●1 ◆2 ▲3)', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 1, 4);
    const res = simulateWash(b1, { type: 'run', solvent: 'water', dir: 'E' });
    expect(res.nextBoard.cells[4 * 9 + 2]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 0, Y: 1 });
  });

  it('reorders pigment speeds in ethanol (▲1 ●2 ◆3)', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 1, 4);
    const res = simulateWash(b1, { type: 'run', solvent: 'ethanol', dir: 'E' });
    expect(res.nextBoard.cells[4 * 9 + 2]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 0 });
  });

  it('stops pigments dead before wax barriers and reinforces same-colour pile-ups', () => {
    let b = createEmptyBoard(9, 9, [[5, 4]]);
    b = applyDot(b, 'G', 1, 4); // B, Y
    b = applyDot(b, 'K', 2, 4); // B, P, Y
    const res = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(res.hitAnyWax).toBe(true);
    // G: B->2, Y->4; K: B->3, P->4, Y wants 5 (wax -> 4) => Y×2 at (4,4)
    expect(res.nextBoard.cells[4 * 9 + 2]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 2 });
  });

  it('enumerates exact ink multisets', () => {
    const ms = enumerateInkMultisets(2, 2, 2, ['K', 'G', 'V', 'O']);
    expect(ms.length).toBe(2);
    expect(ms[0]).toEqual({ K: 2, G: 0, V: 0, O: 0, total: 2 });
    expect(ms[1]).toEqual({ K: 0, G: 1, V: 1, O: 1, total: 3 });
  });

  it('matches naive brute-force BFS par on late-dot + wax + same-colour test cases', () => {
    const actions: GameAction[] = [
      { type: 'dot', ink: 'G', x: 0, y: 1 },
      { type: 'run', solvent: 'water', dir: 'E' },
      { type: 'dot', ink: 'V', x: 1, y: 1 },
      { type: 'run', solvent: 'water', dir: 'S' },
    ];
    const wax: Array<[number, number]> = [[4, 1]];
    const finalBoard = replayActions({ width: 5, height: 5, wax }, actions);
    const level: LevelDef = {
      id: 'test-bfs',
      index: 0,
      chapter: 0,
      chapterTitle: 'Test',
      title: 'Test',
      subtitle: '',
      width: 5,
      height: 5,
      wax,
      inks: ['G', 'V'],
      solvents: ['water'],
      directions: ['E', 'S'],
      previewByDefault: true,
      target: boardToTargetSpecs(finalBoard),
      canonicalSolution: actions,
    };

    const bf = bruteForcePar(level, 4);
    const solved = solveLevel(level, { maxRuns: 3 });
    expect(verifyCanonicalSolution(level).valid).toBe(true);
    expect(solved.solvable).toBe(true);
    expect(solved.par).toBe(bf);
    expect(solved.allOptimalUseLateDot).toBe(true);
  });

  it('bans same-ink-same-cell in the solver while keeping same-cell different-inks legal', () => {
    // Target requiring two identical Green dots in (1,2) washed right with ONLY Green available
    const impossibleTarget = replayActions({ width: 6, height: 5, wax: [] }, [
      { type: 'dot', ink: 'G', x: 1, y: 2 },
      { type: 'dot', ink: 'G', x: 1, y: 2 },
      { type: 'run', solvent: 'water', dir: 'E' },
    ]);
    const bannedLevel: LevelDef = {
      id: 'test-same-ink-ban',
      index: 0,
      chapter: 0,
      chapterTitle: 'Test',
      title: 'Banned',
      subtitle: '',
      width: 6,
      height: 5,
      wax: [],
      inks: ['G'],
      solvents: ['water'],
      directions: ['E'],
      previewByDefault: true,
      target: boardToTargetSpecs(impossibleTarget),
      canonicalSolution: [
        { type: 'dot', ink: 'G', x: 1, y: 2 },
        { type: 'dot', ink: 'G', x: 1, y: 2 },
        { type: 'run', solvent: 'water', dir: 'E' },
      ],
    };

    expect(verifyCanonicalSolution(bannedLevel).valid).toBe(false);
    expect(solveLevel(bannedLevel, { maxRuns: 2 }).solvable).toBe(false);

    // Same cell with DIFFERENT inks (Green + Purple on (1,2)) remains completely legal
    const stackedActions: GameAction[] = [
      { type: 'dot', ink: 'G', x: 1, y: 2 },
      { type: 'dot', ink: 'V', x: 1, y: 2 },
      { type: 'run', solvent: 'water', dir: 'E' },
    ];
    const stackedTarget = replayActions({ width: 6, height: 5, wax: [] }, stackedActions);
    const legalStacked: LevelDef = {
      ...bannedLevel,
      id: 'test-diff-ink-stack',
      inks: ['G', 'V'],
      target: boardToTargetSpecs(stackedTarget),
      canonicalSolution: stackedActions,
    };
    expect(verifyCanonicalSolution(legalStacked).valid).toBe(true);
    const solved = solveLevel(legalStacked, { maxRuns: 2 });
    expect(solved.solvable).toBe(true);
    expect(solved.par).toBe(3);
  });
});
