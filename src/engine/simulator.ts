import {
  BoardState,
  CellState,
  DIR_META,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENTS,
  Pigment,
  PigmentMotion,
  RunAction,
  TargetCellSpec,
  WashResult,
  pigmentSpeed,
} from './types';

export function emptyCell(): CellState {
  return { B: 0, P: 0, Y: 0 };
}

export function cloneCell(c: CellState): CellState {
  return { B: c.B, P: c.P, Y: c.Y };
}

export function cellTotal(c: CellState): number {
  return c.B + c.P + c.Y;
}

export function cellsEqual(a: CellState, b: CellState): boolean {
  return a.B === b.B && a.P === b.P && a.Y === b.Y;
}

export function createEmptyBoard(
  width: number,
  height: number,
  waxCoords: Array<[number, number]> = []
): BoardState {
  const len = width * height;
  const cells: CellState[] = Array.from({ length: len }, () => emptyCell());
  const wax: boolean[] = new Array(len).fill(false);
  for (const [wx, wy] of waxCoords) {
    if (wx >= 0 && wx < width && wy >= 0 && wy < height) {
      wax[wy * width + wx] = true;
    }
  }
  return { width, height, cells, wax };
}

export function createBoardFromLevel(level: LevelDef): BoardState {
  return createEmptyBoard(level.width, level.height, level.wax);
}

export function createTargetBoard(
  width: number,
  height: number,
  target: TargetCellSpec[],
  waxCoords: Array<[number, number]> = []
): BoardState {
  const board = createEmptyBoard(width, height, waxCoords);
  for (const spec of target) {
    const idx = spec.y * width + spec.x;
    board.cells[idx] = {
      B: spec.B ?? 0,
      P: spec.P ?? 0,
      Y: spec.Y ?? 0,
    };
  }
  return board;
}

export function cloneBoard(board: BoardState): BoardState {
  return {
    width: board.width,
    height: board.height,
    cells: board.cells.map(cloneCell),
    wax: board.wax.slice(),
  };
}

export function isWax(board: BoardState, x: number, y: number): boolean {
  if (x < 0 || x >= board.width || y < 0 || y >= board.height) return false;
  return board.wax[y * board.width + x];
}

export function getCell(board: BoardState, x: number, y: number): CellState {
  return board.cells[y * board.width + x];
}

export function applyDot(board: BoardState, ink: InkId, x: number, y: number): BoardState {
  if (x < 0 || x >= board.width || y < 0 || y >= board.height) {
    throw new Error(`Dot out of bounds: (${x}, ${y})`);
  }
  const idx = y * board.width + x;
  if (board.wax[idx]) {
    throw new Error(`Cannot place dot on wax cell (${x}, ${y})`);
  }
  const next = cloneBoard(board);
  const cell = next.cells[idx];
  for (const p of INK_META[ink].pigments) {
    cell[p] += 1;
  }
  return next;
}

/**
 * Deterministic simultaneous chromatography wash.
 * Every pigment unit advances step-by-step by its exact integer speed in `dir`,
 * stopping dead on the last open cell before a wax barrier or the paper edge.
 */
export function simulateWash(board: BoardState, run: RunAction): WashResult {
  const { width, height, wax } = board;
  const { dx, dy } = DIR_META[run.dir];
  const nextCells: CellState[] = Array.from({ length: width * height }, () => emptyCell());
  const motions: PigmentMotion[] = [];
  let movedAny = false;
  let hitAnyWax = false;
  let hitAnyEdge = false;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = y * width + x;
      if (wax[idx]) continue;
      const cell = board.cells[idx];
      for (const p of PIGMENTS) {
        const count = cell[p];
        if (count === 0) continue;

        const intendedSteps = pigmentSpeed(run.solvent, p);
        let cx = x;
        let cy = y;
        let actualSteps = 0;
        let hitWax = false;
        let hitEdge = false;
        const path: Array<{ x: number; y: number }> = [{ x, y }];

        for (let s = 0; s < intendedSteps; s++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
            hitEdge = true;
            hitAnyEdge = true;
            break;
          }
          if (wax[ny * width + nx]) {
            hitWax = true;
            hitAnyWax = true;
            break;
          }
          cx = nx;
          cy = ny;
          actualSteps++;
          path.push({ x: cx, y: cy });
        }

        if (actualSteps > 0) movedAny = true;
        nextCells[cy * width + cx][p] += count;
        motions.push({
          pigment: p,
          count,
          fromX: x,
          fromY: y,
          toX: cx,
          toY: cy,
          intendedSteps,
          actualSteps,
          hitWax,
          hitEdge,
          path,
        });
      }
    }
  }

  return {
    nextBoard: {
      width,
      height,
      cells: nextCells,
      wax: wax.slice(),
    },
    motions,
    movedAny,
    hitAnyWax,
    hitAnyEdge,
  };
}

export function applyAction(board: BoardState, action: GameAction): BoardState {
  if (action.type === 'dot') {
    return applyDot(board, action.ink, action.x, action.y);
  }
  return simulateWash(board, action).nextBoard;
}

export function replayActions(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  actions: GameAction[]
): BoardState {
  let board = createEmptyBoard(level.width, level.height, level.wax);
  for (const act of actions) {
    board = applyAction(board, act);
  }
  return board;
}

/**
 * Rule check: same ink cannot be dropped in the same cell twice across a programme.
 * Different inks in the same cell remain legal (stacked cells / Deep spots).
 */
export function hasSameInkSameCell(actions: readonly GameAction[]): boolean {
  const seen = new Set<string>();
  for (const act of actions) {
    if (act.type !== 'dot') continue;
    const key = `${act.ink}:${act.x},${act.y}`;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

export function boardsMatch(a: BoardState, b: BoardState): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.cells.length; i++) {
    if (!cellsEqual(a.cells[i], b.cells[i])) return false;
  }
  return true;
}

export function isLevelSolved(board: BoardState, level: LevelDef): boolean {
  const targetBoard = createTargetBoard(level.width, level.height, level.target, level.wax);
  return boardsMatch(board, targetBoard);
}

export function boardPigmentTotals(board: BoardState): Record<Pigment, number> {
  let B = 0;
  let P = 0;
  let Y = 0;
  for (const c of board.cells) {
    B += c.B;
    P += c.P;
    Y += c.Y;
  }
  return { B, P, Y };
}

export function targetPigmentTotals(target: TargetCellSpec[]): Record<Pigment, number> {
  let B = 0;
  let P = 0;
  let Y = 0;
  for (const t of target) {
    B += t.B ?? 0;
    P += t.P ?? 0;
    Y += t.Y ?? 0;
  }
  return { B, P, Y };
}

/**
 * Helper for level design: convert a final simulated board into compact TargetCellSpec[].
 */
export function boardToTargetSpecs(board: BoardState): TargetCellSpec[] {
  const specs: TargetCellSpec[] = [];
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      const c = board.cells[y * board.width + x];
      if (c.B > 0 || c.P > 0 || c.Y > 0) {
        const spec: TargetCellSpec = { x, y };
        if (c.B > 0) spec.B = c.B;
        if (c.P > 0) spec.P = c.P;
        if (c.Y > 0) spec.Y = c.Y;
        specs.push(spec);
      }
    }
  }
  return specs;
}
