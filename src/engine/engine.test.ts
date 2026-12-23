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
} from './simulator';
import { enumerateInkMultisets, solveLevel, verifyCanonicalSolution } from './solver';
import { BoardState, GameAction, LevelDef, formatCoord, parseCoord } from './types';
import { CAMPAIGN_LEVELS } from '../levels/campaign';

function serializeBoard(b: BoardState): string {
  return b.cells.map((c) => `${c.B ? 1 : 0}${c.P ? 1 : 0}${c.Y ? 1 : 0}`).join('|');
}

/**
 * Independent naive forward BFS on tiny boards to cross-verify the saturation solver.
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

describe('SOLVENT saturation physics simulator & exhaustive solver', () => {
  it('separates a black dot in water (B1 P2 Y3) and ethanol (Y1 B2 P3) with binary cell states', () => {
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

  it('queues same-colour pigment one cell short behind wax-pinned pigment (5-1 Backwater) while different colours never block', () => {
    const [gx, gy] = parseCoord('G5');
    const [fx, fy] = parseCoord('F5');
    const [cx, cy] = parseCoord('C5');
    let b = createEmptyBoard(9, 9, [[gx, gy]], [{ x: fx, y: fy, Y: true }]);
    b = applyDot(b, 'K', cx, cy);
    const beforeTotals = boardPigmentTotals(b);

    const res = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(res.hitAnyWax).toBe(true);
    expect(res.hitAnyQueue).toBe(true);
    expect(boardPigmentTotals(res.nextBoard)).toEqual(beforeTotals); // strict conservation

    // D5:B, E5:P+Y (Y queued one short of F5:Y; P shares E5 with Y freely!), F5:Y
    const [dx, dy] = parseCoord('D5');
    const [ex, ey] = parseCoord('E5');
    expect(res.nextBoard.cells[dy * 9 + dx]).toEqual({ B: true, P: false, Y: false });
    expect(res.nextBoard.cells[ey * 9 + ex]).toEqual({ B: false, P: true, Y: true });
    expect(res.nextBoard.cells[fy * 9 + fx]).toEqual({ B: false, P: false, Y: true });
  });

  it('handles chain queuing (3 same-colour pigments in line) and non-sticky release on a later wash (5-5 Sluice)', () => {
    const [hx, hy] = parseCoord('H5');
    const [gx, gy] = parseCoord('G5');
    const [cx, cy] = parseCoord('C5');
    const [dx, dy] = parseCoord('D5');
    let b = createEmptyBoard(9, 9, [[hx, hy]], [{ x: gx, y: gy, Y: true }]);
    b = applyDot(b, 'G', cx, cy); // B+Y at C5
    b = applyDot(b, 'O', dx, dy); // P+Y at D5

    // Wash 1: Water E -> G5:Y pinned by H5 wax, D5:Y queues at F5, C5:Y chain-queues at E5!
    const w1 = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(w1.hitAnyWax).toBe(true);
    expect(w1.hitAnyQueue).toBe(true);
    expect(boardPigmentTotals(w1.nextBoard)).toEqual({ B: 1, P: 1, Y: 3 });

    const at = (coord: string) => {
      const [x, y] = parseCoord(coord);
      return w1.nextBoard.cells[y * 9 + x];
    };
    expect(at('D5')).toEqual({ B: true, P: false, Y: false });
    expect(at('E5')).toEqual({ B: false, P: false, Y: true });
    expect(at('F5')).toEqual({ B: false, P: true, Y: true });
    expect(at('G5')).toEqual({ B: false, P: false, Y: true });

    // Wash 2: Water S -> queues are NOT sticky! All three Ys travel full speed 3 south to row 8!
    const w2 = simulateWash(w1.nextBoard, { type: 'run', solvent: 'water', dir: 'S' });
    expect(w2.hitAnyQueue).toBe(false);
    expect(boardPigmentTotals(w2.nextBoard)).toEqual({ B: 1, P: 1, Y: 3 });

    const at2 = (coord: string) => {
      const [x, y] = parseCoord(coord);
      return w2.nextBoard.cells[y * 9 + x];
    };
    expect(at2('D6')).toEqual({ B: true, P: false, Y: false });
    expect(at2('F7')).toEqual({ B: false, P: true, Y: false });
    expect(at2('E8')).toEqual({ B: false, P: false, Y: true });
    expect(at2('F8')).toEqual({ B: false, P: false, Y: true });
    expect(at2('G8')).toEqual({ B: false, P: false, Y: true });
  });

  it('handles edge queuing against the paper boundary without wax (5-2 Margin & 6-2 Undertow)', () => {
    // 5-2 Margin: printed I5:P, drop K G5, wash Water E -> K's P queues at H5 behind edge-pinned I5:P
    const [ix, iy] = parseCoord('I5');
    const [gx, gy] = parseCoord('G5');
    let b = createEmptyBoard(9, 9, [], [{ x: ix, y: iy, P: true }]);
    b = applyDot(b, 'K', gx, gy);

    const w = simulateWash(b, { type: 'run', solvent: 'water', dir: 'E' });
    expect(w.hitAnyEdge).toBe(true);
    expect(w.hitAnyQueue).toBe(true);
    expect(boardPigmentTotals(w.nextBoard)).toEqual({ B: 1, P: 2, Y: 1 });

    const [hx, hy] = parseCoord('H5');
    expect(w.nextBoard.cells[hy * 9 + hx]).toEqual({ B: true, P: true, Y: false });
    expect(w.nextBoard.cells[iy * 9 + ix]).toEqual({ B: false, P: true, Y: true });
  });

  it('allows complementary drops onto disjoint printed/existing pigments and rejects overlapping or wax drops with clear reasons', () => {
    const [dx, dy] = parseCoord('D5');
    const [wx, wy] = parseCoord('F5');
    const b = createEmptyBoard(9, 9, [[wx, wy]], [{ x: dx, y: dy, B: true }]);

    // Complementary drop: Orange (P+Y) is disjoint from printed B on D5 -> LEGAL!
    const legalOrange = checkDropLegality(b, 'O', dx, dy);
    expect(legalOrange.legal).toBe(true);
    const bAfterO = applyDot(b, 'O', dx, dy);
    expect(bAfterO.cells[dy * 9 + dx]).toEqual({ B: true, P: true, Y: true });

    // Illegal overlap: Green (B+Y), Purple (B+P), Black (B+P+Y) all share B on D5 -> ILLEGAL!
    const illegalG = checkDropLegality(b, 'G', dx, dy);
    expect(illegalG.legal).toBe(false);
    expect(illegalG.reason).toBe('overlap');
    expect(illegalG.conflictingPigments).toEqual(['B']);
    expect(formatIllegalDropReason(dx, dy, illegalG)).toBe('D5 already has Blue');

    const illegalK = checkDropLegality(bAfterO, 'K', dx, dy);
    expect(illegalK.legal).toBe(false);
    expect(illegalK.conflictingPigments).toEqual(['B', 'P', 'Y']);

    // Illegal wax drop
    const illegalWax = checkDropLegality(b, 'K', wx, wy);
    expect(illegalWax.legal).toBe(false);
    expect(illegalWax.reason).toBe('wax');
    expect(formatIllegalDropReason(wx, wy, illegalWax)).toBe('F5 is wax');

    // Dropping the SAME ink on the SAME cell on a later turn once wash clears it is legal!
    const cleared = simulateWash(bAfterO, { type: 'run', solvent: 'water', dir: 'E' }).nextBoard;
    expect(checkDropLegality(cleared, 'O', dx, dy).legal).toBe(true);
  });

  it('cross-verifies saturation solver against naive brute-force BFS with queuing, printed pigment, wax, and late drops', () => {
    const actions: GameAction[] = [
      { type: 'dot', ink: 'O', x: 1, y: 2 },
      { type: 'run', solvent: 'water', dir: 'E' },
      { type: 'dot', ink: 'V', x: 2, y: 1 },
      { type: 'run', solvent: 'ethanol', dir: 'S' },
    ];
    const wax: Array<[number, number]> = [[4, 2]];
    const printed = [{ x: 1, y: 2, B: true }]; // complementary drop O onto printed B!
    const finalBoard = replayActions({ width: 5, height: 5, wax, printed }, actions);
    const level: LevelDef = {
      id: 'test-sat-bfs',
      index: 0,
      chapter: 0,
      chapterTitle: 'Test',
      title: 'Test',
      subtitle: '',
      width: 5,
      height: 5,
      wax,
      printed,
      inks: ['O', 'V'],
      solvents: ['water', 'ethanol'],
      directions: ['E', 'S'],
      preview: false,
      target: boardToTargetSpecs(finalBoard),
      canonicalSolution: actions,
    };

    const bf = bruteForcePar(level, 4);
    const solved = solveLevel(level, { maxRuns: 3, maxPar: 4 });
    expect(verifyCanonicalSolution(level).valid).toBe(true);
    expect(solved.solvable).toBe(true);
    expect(solved.par).toBe(bf);
    expect(enumerateInkMultisets(1, 2, 1, ['K', 'G', 'V', 'O']).length).toBeGreaterThan(0);
  });

  it('matches every target cell and par from the 24-level Saturation_24_levels spec exactly', () => {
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
      '4-2': { par: 3, target: 'E6:B+P E7:Y' },
      '4-3': { par: 3, target: 'E5:B E6:P D7:Y' },
      '5-1': { par: 2, target: 'D5:B E5:P+Y F5:Y' },
      '5-2': { par: 2, target: 'H5:B+P I5:P+Y' },
      '5-3': { par: 3, target: 'G6:Y E7:B F8:P' },
      '5-4': { par: 4, target: 'D6:B E7:P F7:P E8:Y F8:Y' },
      '5-5': { par: 4, target: 'D6:B F7:P E8:Y F8:Y G8:Y' },
      '6-1': { par: 4, target: 'H4:Y F5:B G5:P F6:B G6:P' },
      '6-2': { par: 4, target: 'D5:Y F5:P G5:B+P H5:B' },
      '6-3': { par: 5, target: 'B4:Y B5:Y C5:P C6:B+P' },
    };

    expect(CAMPAIGN_LEVELS.length).toBe(24);
    for (const lvl of CAMPAIGN_LEVELS) {
      const exp = EXPECTED[lvl.id];
      expect(exp).toBeDefined();
      expect(lvl.canonicalSolution.length).toBe(exp.par);
      expect(formatTargetSummary(lvl)).toBe(normalizeSpecTarget(exp.target));
      expect(verifyCanonicalSolution(lvl).valid).toBe(true);
    }
  });
});
