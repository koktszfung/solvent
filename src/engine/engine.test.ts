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
      // Try all dots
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
      // Try all runs
      for (const solvent of level.solvents) {
        for (const dir of level.directions) {
          for (const dist of level.distances) {
            const nb = simulateWash(board, { type: 'run', solvent, dir, dist }).nextBoard;
            const key = serializeBoard(nb);
            if (key === targetKey) return depth;
            if (!visited.has(key)) {
              visited.add(key);
              nextFrontier.push(nb);
            }
          }
        }
      }
    }
    frontier = nextFrontier;
  }
  return null;
}

describe('SOLVENT core simulator & exhaustive solver', () => {
  it('separates a black dot in water by exact quarters', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 1, 4);
    const res = simulateWash(b1, { type: 'run', solvent: 'water', dir: 'E', dist: 8 });
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 5]).toEqual({ B: 0, P: 1, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 7]).toEqual({ B: 0, P: 0, Y: 1 });
  });

  it('reorders pigment speeds in ethanol (Y < B < P)', () => {
    const b0 = createEmptyBoard(9, 9);
    const b1 = applyDot(b0, 'K', 1, 4);
    const res = simulateWash(b1, { type: 'run', solvent: 'ethanol', dir: 'E', dist: 4 });
    expect(res.nextBoard.cells[4 * 9 + 2]).toEqual({ B: 0, P: 0, Y: 1 });
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 1, Y: 0 });
  });

  it('stops pigments dead before wax barriers and reinforces same-colour pile-ups', () => {
    let b = createEmptyBoard(9, 9, [[5, 4]]);
    b = applyDot(b, 'V', 1, 4); // B, P
    b = applyDot(b, 'O', 2, 4); // P, Y
    const res = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E', dist: 8 });
    expect(res.hitAnyWax).toBe(true);
    // V's B: 1+2=3; V's P: 1+4=5 (wax -> 4); O's P: 2+4=6 (wax -> 4); O's Y: 2+6=8 (wax -> 4)
    expect(res.nextBoard.cells[4 * 9 + 3]).toEqual({ B: 1, P: 0, Y: 0 });
    expect(res.nextBoard.cells[4 * 9 + 4]).toEqual({ B: 0, P: 2, Y: 1 });
  });

  it('enumerates exact ink multisets', () => {
    // 2B, 2P, 2Y can be 2 Black OR 1 Green + 1 Purple + 1 Orange
    const ms = enumerateInkMultisets(2, 2, 2, ['K', 'G', 'V', 'O']);
    expect(ms.length).toBe(2);
    expect(ms[0]).toEqual({ K: 2, G: 0, V: 0, O: 0, total: 2 });
    expect(ms[1]).toEqual({ K: 0, G: 1, V: 1, O: 1, total: 3 });
  });

  it('matches naive brute-force BFS par on late-dot + wax + same-colour test cases', () => {
    const actions: GameAction[] = [
      { type: 'dot', ink: 'G', x: 0, y: 1 },
      { type: 'run', solvent: 'water', dir: 'E', dist: 4 },
      { type: 'dot', ink: 'V', x: 1, y: 1 },
      { type: 'run', solvent: 'water', dir: 'S', dist: 4 },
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
      distances: [4],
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
});
