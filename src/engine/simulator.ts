import {
  BoardState,
  CellPigmentSpec,
  CellState,
  DIR_META,
  DropLegalityResult,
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
  formatCoord,
  pigmentSpeed,
} from './types';

export function emptyCell(): CellState {
  return { B: false, P: false, Y: false };
}

export function cloneCell(c: CellState): CellState {
  return { B: c.B, P: c.P, Y: c.Y };
}

export function cellHasAny(c: CellState): boolean {
  return c.B || c.P || c.Y;
}

export function cellTotal(c: CellState): number {
  return (c.B ? 1 : 0) + (c.P ? 1 : 0) + (c.Y ? 1 : 0);
}

export function cellsEqual(a: CellState, b: CellState): boolean {
  return a.B === b.B && a.P === b.P && a.Y === b.Y;
}

export function createEmptyBoard(
  width: number,
  height: number,
  waxCoords: Array<[number, number]> = [],
  printedSpecs: readonly CellPigmentSpec[] = []
): BoardState {
  const len = width * height;
  const cells: CellState[] = Array.from({ length: len }, () => emptyCell());
  const wax: boolean[] = new Array(len).fill(false);
  for (const [wx, wy] of waxCoords) {
    if (wx >= 0 && wx < width && wy >= 0 && wy < height) {
      wax[wy * width + wx] = true;
    }
  }
  for (const spec of printedSpecs) {
    if (spec.x >= 0 && spec.x < width && spec.y >= 0 && spec.y < height) {
      const idx = spec.y * width + spec.x;
      if (!wax[idx]) {
        cells[idx] = {
          B: Boolean(spec.B),
          P: Boolean(spec.P),
          Y: Boolean(spec.Y),
        };
      }
    }
  }
  return { width, height, cells, wax };
}

export function createBoardFromLevel(
  level: Pick<LevelDef, 'width' | 'height' | 'wax' | 'printed'>
): BoardState {
  return createEmptyBoard(level.width, level.height, level.wax, level.printed ?? []);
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
      B: Boolean(spec.B),
      P: Boolean(spec.P),
      Y: Boolean(spec.Y),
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

/**
 * Merged-duplicate drop legality:
 * A drop is forbidden ONLY when (x, y) is out of bounds, is wax, or is an exact duplicate
 * (same bottle, same cell, same turn).
 * Dropping onto existing pigment (washed or printed) or dropping a different bottle into
 * the same cell in the same turn is always legal.
 */
export function checkDropLegality(
  board: BoardState,
  ink: InkId,
  x: number,
  y: number,
  sameTurnInksAtCell?: readonly InkId[]
): DropLegalityResult {
  if (x < 0 || x >= board.width || y < 0 || y >= board.height) {
    return { legal: false, reason: 'out-of-bounds' };
  }
  const idx = y * board.width + x;
  if (board.wax[idx]) {
    return { legal: false, reason: 'wax' };
  }
  if (sameTurnInksAtCell && sameTurnInksAtCell.includes(ink)) {
    return { legal: false, reason: 'duplicate', duplicateInk: ink };
  }
  return { legal: true };
}

export function formatIllegalDropReason(
  x: number,
  y: number,
  check: DropLegalityResult
): string {
  const coord = formatCoord(x, y);
  if (check.reason === 'wax') {
    return `${coord} is wax`;
  }
  if (check.reason === 'duplicate' && check.duplicateInk) {
    return `${INK_META[check.duplicateInk].name} is already on ${coord} this turn`;
  }
  return `Cannot place on ${coord}`;
}

export function applyDot(board: BoardState, ink: InkId, x: number, y: number): BoardState {
  const check = checkDropLegality(board, ink, x, y);
  if (!check.legal) {
    throw new Error(formatIllegalDropReason(x, y, check));
  }
  const idx = y * board.width + x;
  const next = cloneBoard(board);
  const cell = next.cells[idx];
  for (const p of INK_META[ink].pigments) {
    cell[p] = true;
  }
  return next;
}

/**
 * Deterministic merged-duplicate chromatography wash:
 * - Every pigment moves independently by its solvent speed (Water B1 P2 Y3, Ethanol B2 P3 Y1).
 * - Pigments pass through occupied cells and through each other, stopping ONLY at wax or the paper edge.
 * - Never blocks, queues, or bounces a pigment.
 * - Duplicate pigments merge into a single pigment whenever they land on the same cell.
 */
export function simulateWash(board: BoardState, run: RunAction): WashResult {
  const { width, height, wax } = board;
  const { dx, dy } = DIR_META[run.dir];
  const nextCells: CellState[] = Array.from({ length: width * height }, () => emptyCell());
  const destCounts = [
    new Uint8Array(width * height),
    new Uint8Array(width * height),
    new Uint8Array(width * height),
  ];
  const motions: PigmentMotion[] = [];
  let movedAny = false;
  let hitAnyWax = false;
  let hitAnyEdge = false;
  let hitAnyMerge = false;

  for (let pIdx = 0; pIdx < PIGMENTS.length; pIdx++) {
    const p = PIGMENTS[pIdx];
    const intendedSteps = pigmentSpeed(run.solvent, p);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const idx = y * width + x;
        if (wax[idx]) continue;
        if (!board.cells[idx][p]) continue;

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
          const nIdx = ny * width + nx;
          if (wax[nIdx]) {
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
        const destIdx = cy * width + cx;
        destCounts[pIdx][destIdx]++;
        nextCells[destIdx][p] = true;
        motions.push({
          pigment: p,
          fromX: x,
          fromY: y,
          toX: cx,
          toY: cy,
          intendedSteps,
          actualSteps,
          hitWax,
          hitEdge,
          hitMerge: false,
          path,
        });
      }
    }
  }

  for (const m of motions) {
    const pIdx = m.pigment === 'B' ? 0 : m.pigment === 'P' ? 1 : 2;
    const destIdx = m.toY * width + m.toX;
    if (destCounts[pIdx][destIdx] > 1) {
      m.hitMerge = true;
      hitAnyMerge = true;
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
    hitAnyMerge,
  };
}

export function applyAction(board: BoardState, action: GameAction): BoardState {
  if (action.type === 'dot') {
    return applyDot(board, action.ink, action.x, action.y);
  }
  return simulateWash(board, action).nextBoard;
}

export function replayActions(
  level: Pick<LevelDef, 'width' | 'height' | 'wax' | 'printed'>,
  actions: readonly GameAction[]
): BoardState {
  let board = createBoardFromLevel(level);
  for (const act of actions) {
    board = applyAction(board, act);
  }
  return board;
}

/**
 * Validate whether an action sequence is completely legal under merged-duplicate physics:
 * only forbidden drops are out-of-bounds, onto wax, or an exact duplicate (same bottle, same cell, same turn).
 */
export function tryReplayActions(
  level: Pick<LevelDef, 'width' | 'height' | 'wax' | 'printed'>,
  actions: readonly GameAction[]
): {
  valid: boolean;
  board: BoardState;
  failedActionIndex?: number;
  failedReason?: DropLegalityResult;
} {
  let board = createBoardFromLevel(level);
  const turnDropsByCell = new Map<string, InkId[]>();

  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (act.type === 'dot') {
      const cellKey = `${act.x},${act.y}`;
      const existingInks = turnDropsByCell.get(cellKey);
      const check = checkDropLegality(board, act.ink, act.x, act.y, existingInks);
      if (!check.legal) {
        return {
          valid: false,
          board,
          failedActionIndex: i,
          failedReason: check,
        };
      }
      if (existingInks) {
        existingInks.push(act.ink);
      } else {
        turnDropsByCell.set(cellKey, [act.ink]);
      }
      board = applyDot(board, act.ink, act.x, act.y);
    } else {
      turnDropsByCell.clear();
      board = simulateWash(board, act).nextBoard;
    }
  }
  return { valid: true, board };
}

export function boardsMatch(a: BoardState, b: BoardState): boolean {
  if (a.width !== b.width || a.height !== b.height) return false;
  for (let i = 0; i < a.cells.length; i++) {
    if (a.wax[i] || b.wax[i]) continue;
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
    if (c.B) B++;
    if (c.P) P++;
    if (c.Y) Y++;
  }
  return { B, P, Y };
}

export function targetPigmentTotals(target: readonly TargetCellSpec[]): Record<Pigment, number> {
  let B = 0;
  let P = 0;
  let Y = 0;
  for (const t of target) {
    if (t.B) B++;
    if (t.P) P++;
    if (t.Y) Y++;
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
      if (c.B || c.P || c.Y) {
        const spec: TargetCellSpec = { x, y };
        if (c.B) spec.B = true;
        if (c.P) spec.P = true;
        if (c.Y) spec.Y = true;
        specs.push(spec);
      }
    }
  }
  return specs;
}
