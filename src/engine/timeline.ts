import {
  BoardState,
  CORNER_INK_ORDER,
  DIR_META,
  Direction,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  Pigment,
  SolventId,
  WashResult,
  pigmentSpeed,
} from './types';
import {
  cellTotal,
  createBoardFromLevel,
  isLevelSolved,
  replayActions,
  simulateWash,
} from './simulator';

export interface ProgramDrop {
  id: number;
  ink: InkId;
  x: number;
  y: number;
  /** Timing turn index in [0 .. washes.length]: 0 = before wash 0, k = after wash k-1 */
  turn: number;
}

export interface ProgramWash {
  id: number;
  solvent: SolventId;
  dir: Direction;
}

export interface ProgramState {
  drops: ProgramDrop[];
  washes: ProgramWash[];
  nextId: number;
}

export interface DropTraceSegment {
  washIndex: number;
  solvent: SolventId;
  dir: Direction;
  pigment: Pigment;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  hitWax: boolean;
  hitEdge: boolean;
  actualSteps: number;
}

export interface DropTrace {
  drop: ProgramDrop;
  segments: DropTraceSegment[];
  finalPositions: Array<{ pigment: Pigment; x: number; y: number }>;
}

export function createInitialProgram(): ProgramState {
  return {
    drops: [],
    washes: [],
    nextId: 1,
  };
}

export function cloneProgram(state: ProgramState): ProgramState {
  return {
    drops: state.drops.map((d) => ({ ...d })),
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId,
  };
}

/** Par / move count = drops + washes. Turns are free structural slots between washes. */
export function getProgramMoveCount(state: ProgramState): number {
  return state.drops.length + state.washes.length;
}

/** Number of timing turns = washes + 1 (turn 0 .. washes.length). */
export function getTurnCount(state: ProgramState): number {
  return state.washes.length + 1;
}

/**
 * Enforces the same-ink-same-cell rule: returns true if another drop of the same ink
 * already occupies (x, y) in ANY turn of the programme.
 */
export function hasSameInkAtCell(
  state: ProgramState,
  ink: InkId,
  x: number,
  y: number,
  excludeDropId?: number
): boolean {
  return state.drops.some(
    (d) => d.id !== excludeDropId && d.ink === ink && d.x === x && d.y === y
  );
}

/**
 * All drops originating at cell (x, y), sorted in fixed canonical corner order (G, V, O, K).
 */
export function getDropsAtCell(state: ProgramState, x: number, y: number): ProgramDrop[] {
  const found = state.drops.filter((d) => d.x === x && d.y === y);
  found.sort(
    (a, b) => CORNER_INK_ORDER.indexOf(a.ink) - CORNER_INK_ORDER.indexOf(b.ink)
  );
  return found;
}

/**
 * Convert the programme into canonical turn-by-turn GameActions up to `upToTurn` (inclusive).
 * Order of drops within the same turn does not affect simulation; we sort deterministically.
 */
export function programToActions(state: ProgramState, upToTurn?: number): GameAction[] {
  const maxTurn =
    upToTurn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, upToTurn));

  const actions: GameAction[] = [];
  for (let t = 0; t <= maxTurn; t++) {
    const turnDrops = state.drops
      .filter((d) => d.turn === t)
      .sort(
        (a, b) =>
          a.y - b.y ||
          a.x - b.x ||
          CORNER_INK_ORDER.indexOf(a.ink) - CORNER_INK_ORDER.indexOf(b.ink)
      );
    for (const d of turnDrops) {
      actions.push({ type: 'dot', ink: d.ink, x: d.x, y: d.y });
    }
    if (t < maxTurn) {
      const w = state.washes[t];
      actions.push({ type: 'run', solvent: w.solvent, dir: w.dir });
    }
  }
  return actions;
}

/**
 * Pure board derivation from the programme up to `upToTurn` (default: final end-of-programme board).
 * The board can NEVER desync from the programme because it is always derived purely.
 */
export function deriveBoardAtTurn(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  state: ProgramState,
  upToTurn?: number
): BoardState {
  if (state.drops.length === 0 && state.washes.length === 0) {
    return createBoardFromLevel(level as LevelDef);
  }
  const actions = programToActions(state, upToTurn);
  return replayActions(level, actions);
}

/**
 * Pure solved check derived directly from the programme at `upToTurn` (default: end of programme).
 */
export function isProgramSolved(
  level: LevelDef,
  state: ProgramState,
  upToTurn?: number
): boolean {
  if (getProgramMoveCount(state) === 0) return false;
  return isLevelSolved(deriveBoardAtTurn(level, state, upToTurn), level);
}

/**
 * Add a new ink drop to the programme at (x, y) in `turn` (defaults to the latest turn).
 * Rejects same-ink-same-cell across ALL turns so every drop row is uniquely (ink, cell).
 */
export function addDrop(
  state: ProgramState,
  ink: InkId,
  x: number,
  y: number,
  turn?: number
): { next: ProgramState; drop: ProgramDrop | null; rejectedReason?: 'same-ink-same-cell' } {
  if (hasSameInkAtCell(state, ink, x, y)) {
    return { next: state, drop: null, rejectedReason: 'same-ink-same-cell' };
  }
  const targetTurn =
    turn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, Math.round(turn)));
  const drop: ProgramDrop = {
    id: state.nextId,
    ink,
    x,
    y,
    turn: targetTurn,
  };
  return {
    next: {
      drops: [...state.drops, drop],
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId + 1,
    },
    drop,
  };
}

/**
 * Move an existing drop to a new cell (x, y) on the board (preserves its turn & ink).
 * Rejects moves that would collide with another drop of the same ink at (x, y).
 */
export function moveDropCell(
  state: ProgramState,
  dropId: number,
  x: number,
  y: number
): { next: ProgramState; changed: boolean; rejectedReason?: 'same-ink-same-cell' } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.drops[idx];
  if (target.x === x && target.y === y) return { next: state, changed: false };
  if (hasSameInkAtCell(state, target.ink, x, y, dropId)) {
    return { next: state, changed: false, rejectedReason: 'same-ink-same-cell' };
  }
  const nextDrops = state.drops.map((d) => (d.id === dropId ? { ...d, x, y } : { ...d }));
  return {
    next: {
      drops: nextDrops,
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Shift an existing drop horizontally across wash boundaries to `targetTurn`.
 */
export function moveDropTurn(
  state: ProgramState,
  dropId: number,
  targetTurn: number
): { next: ProgramState; changed: boolean } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const clamped = Math.max(0, Math.min(state.washes.length, Math.round(targetTurn)));
  if (state.drops[idx].turn === clamped) return { next: state, changed: false };
  const nextDrops = state.drops.map((d) =>
    d.id === dropId ? { ...d, turn: clamped } : { ...d }
  );
  return {
    next: {
      drops: nextDrops,
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Change a drop's ink bottle in-place (rejects same-ink-same-cell collision).
 */
export function changeDropInk(
  state: ProgramState,
  dropId: number,
  newInk: InkId
): { next: ProgramState; changed: boolean; rejectedReason?: 'same-ink-same-cell' } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.drops[idx];
  if (target.ink === newInk) return { next: state, changed: false };
  if (hasSameInkAtCell(state, newInk, target.x, target.y, dropId)) {
    return { next: state, changed: false, rejectedReason: 'same-ink-same-cell' };
  }
  const nextDrops = state.drops.map((d) =>
    d.id === dropId ? { ...d, ink: newInk } : { ...d }
  );
  return {
    next: {
      drops: nextDrops,
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Remove a drop row from the programme.
 */
export function deleteDrop(
  state: ProgramState,
  dropId: number
): { next: ProgramState; removed: boolean } {
  const nextDrops = state.drops.filter((d) => d.id !== dropId).map((d) => ({ ...d }));
  if (nextDrops.length === state.drops.length) return { next: state, removed: false };
  return {
    next: {
      drops: nextDrops,
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId,
    },
    removed: true,
  };
}

/**
 * Insert a solvent wash immediately after `afterTurn` (defaults to appending at the end).
 * Drops placed in turns > afterTurn shift right by +1 so they remain after the new wash.
 */
export function addWash(
  state: ProgramState,
  solvent: SolventId,
  dir: Direction,
  afterTurn?: number
): { next: ProgramState; wash: ProgramWash; insertedIndex: number } {
  const idx =
    afterTurn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, Math.round(afterTurn)));
  const wash: ProgramWash = {
    id: state.nextId,
    solvent,
    dir,
  };
  const nextWashes = [
    ...state.washes.slice(0, idx).map((w) => ({ ...w })),
    wash,
    ...state.washes.slice(idx).map((w) => ({ ...w })),
  ];
  const nextDrops = state.drops.map((d) => ({
    ...d,
    turn: d.turn > idx ? d.turn + 1 : d.turn,
  }));
  return {
    next: {
      drops: nextDrops,
      washes: nextWashes,
      nextId: state.nextId + 1,
    },
    wash,
    insertedIndex: idx,
  };
}

/**
 * Update a wash divider's solvent and/or direction in-place.
 */
export function updateWash(
  state: ProgramState,
  washId: number,
  patch: { solvent?: SolventId; dir?: Direction }
): { next: ProgramState; changed: boolean } {
  const idx = state.washes.findIndex((w) => w.id === washId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.washes[idx];
  const nextSolvent = patch.solvent ?? target.solvent;
  const nextDir = patch.dir ?? target.dir;
  if (nextSolvent === target.solvent && nextDir === target.dir) {
    return { next: state, changed: false };
  }
  const nextWashes = state.washes.map((w) =>
    w.id === washId ? { ...w, solvent: nextSolvent, dir: nextDir } : { ...w }
  );
  return {
    next: {
      drops: state.drops.map((d) => ({ ...d })),
      washes: nextWashes,
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Swap two washes in-place (keeps drops anchored to their turn indices).
 */
export function swapWashes(
  state: ProgramState,
  indexA: number,
  indexB: number
): { next: ProgramState; changed: boolean } {
  if (
    indexA === indexB ||
    indexA < 0 ||
    indexB < 0 ||
    indexA >= state.washes.length ||
    indexB >= state.washes.length
  ) {
    return { next: state, changed: false };
  }
  const nextWashes = state.washes.map((w) => ({ ...w }));
  const tmp = nextWashes[indexA];
  nextWashes[indexA] = nextWashes[indexB];
  nextWashes[indexB] = tmp;
  return {
    next: {
      drops: state.drops.map((d) => ({ ...d })),
      washes: nextWashes,
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Reorder a wash bar from `fromIndex` to `toIndex` while keeping every drop anchored to its
 * exact turn index. For adjacent indices (`|fromIndex - toIndex| === 1`), identical to swapWashes.
 */
export function reorderWash(
  state: ProgramState,
  fromIndex: number,
  toIndex: number
): { next: ProgramState; changed: boolean } {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= state.washes.length ||
    toIndex >= state.washes.length
  ) {
    return { next: state, changed: false };
  }
  const nextWashes = state.washes.map((w) => ({ ...w }));
  const [moved] = nextWashes.splice(fromIndex, 1);
  nextWashes.splice(toIndex, 0, moved);
  return {
    next: {
      drops: state.drops.map((d) => ({ ...d })),
      washes: nextWashes,
      nextId: state.nextId,
    },
    changed: true,
  };
}

/**
 * Preview training wheels are enabled ONLY on single-direction opening levels (e.g. Ch. 1 1-1 & 1-2),
 * where a single direction leaks nothing and teaches the 1·2·3 speed ladder on both touch & desktop.
 * From the first multi-direction level onward: zero preview, zero toggle.
 */
export function isSingleDirectionPreviewLevel(
  level: Pick<LevelDef, 'directions'>
): boolean {
  return level.directions.length === 1;
}

/**
 * Compute the 1-wash landing preview for a single-direction level from the current live board.
 * Returns null on every multi-direction level or when no solid pigment is on the board.
 */
export function computeSingleDirectionPreview(
  level: Pick<LevelDef, 'directions'>,
  board: BoardState,
  solvent: SolventId
): WashResult | null {
  if (!isSingleDirectionPreviewLevel(level)) return null;
  const hasPigment = board.cells.some((c) => cellTotal(c) > 0);
  if (!hasPigment) return null;
  const dir = level.directions[0];
  return simulateWash(board, { type: 'run', solvent, dir });
}

/**
 * Remove a solvent wash divider, cleanly merging the turn after it into the turn before it.
 * Safe against duplicates because same-ink-same-cell is banned across all turns.
 */
export function deleteWash(
  state: ProgramState,
  washId: number
): { next: ProgramState; removed: boolean } {
  const idx = state.washes.findIndex((w) => w.id === washId);
  if (idx < 0) return { next: state, removed: false };
  const nextWashes = [
    ...state.washes.slice(0, idx).map((w) => ({ ...w })),
    ...state.washes.slice(idx + 1).map((w) => ({ ...w })),
  ];
  const nextDrops = state.drops.map((d) => ({
    ...d,
    turn: d.turn > idx ? d.turn - 1 : d.turn,
  }));
  return {
    next: {
      drops: nextDrops,
      washes: nextWashes,
      nextId: state.nextId,
    },
    removed: true,
  };
}

/**
 * Drag a wash gate horizontally across an adjacent turn column without reordering washes.
 * - delta === +1 (drag bar right across turn `washIndex + 1`): moves all drops in turn
 *   `washIndex + 1` into turn `washIndex` (before this wash), leaving turn `washIndex + 1` empty.
 * - delta === -1 (drag bar left across turn `washIndex`): moves all drops in turn
 *   `washIndex` into turn `washIndex + 1` (after this wash), leaving turn `washIndex` empty.
 * Bars always preserve their relative order and never cross another bar.
 */
export function shiftWashGate(
  state: ProgramState,
  washIndex: number,
  delta: -1 | 1
): { next: ProgramState; changed: boolean; movedDropIds: number[] } {
  if (washIndex < 0 || washIndex >= state.washes.length) {
    return { next: state, changed: false, movedDropIds: [] };
  }
  const sourceTurn = delta === 1 ? washIndex + 1 : washIndex;
  const destTurn = delta === 1 ? washIndex : washIndex + 1;
  const movedDropIds: number[] = [];

  const nextDrops = state.drops.map((d) => {
    if (d.turn === sourceTurn) {
      movedDropIds.push(d.id);
      return { ...d, turn: destTurn };
    }
    return { ...d };
  });

  if (movedDropIds.length === 0) {
    return { next: state, changed: false, movedDropIds: [] };
  }

  return {
    next: {
      drops: nextDrops,
      washes: state.washes.map((w) => ({ ...w })),
      nextId: state.nextId,
    },
    changed: true,
    movedDropIds,
  };
}

/**
 * Pure board derivation immediately BEFORE drops placed in `turnIndex` land.
 * - turnIndex === 0: blank filter paper (with wax barriers).
 * - turnIndex > 0: board immediately after wash `turnIndex - 1` completes,
 *   before any drops scheduled in `turnIndex` are added.
 */
export function deriveBoardBeforeTurnDrops(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  state: ProgramState,
  turnIndex: number
): BoardState {
  const t = Math.max(0, Math.min(state.washes.length, turnIndex));
  if (t === 0) {
    return createBoardFromLevel(level as LevelDef);
  }
  const actions: GameAction[] = [];
  for (let i = 0; i < t; i++) {
    const turnDrops = state.drops
      .filter((d) => d.turn === i)
      .sort(
        (a, b) =>
          a.y - b.y ||
          a.x - b.x ||
          CORNER_INK_ORDER.indexOf(a.ink) - CORNER_INK_ORDER.indexOf(b.ink)
      );
    for (const d of turnDrops) {
      actions.push({ type: 'dot', ink: d.ink, x: d.x, y: d.y });
    }
    const w = state.washes[i];
    actions.push({ type: 'run', solvent: w.solvent, dir: w.dir });
  }
  return replayActions(level, actions);
}

/**
 * Find all drops in `state` that contribute at least one pigment currently resting on `(x, y)`
 * at `upToTurn` (defaults to final turn). Used so tapping a separated pigment on the board
 * reveals and selects its source drop's timeline row.
 */
export function getDropsContributingToCell(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  state: ProgramState,
  x: number,
  y: number,
  upToTurn?: number
): ProgramDrop[] {
  const maxTurn =
    upToTurn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, upToTurn));
  const contributors: ProgramDrop[] = [];
  for (const drop of state.drops) {
    if (drop.turn > maxTurn) continue;
    const trace = traceDropThroughProgram(level, state, drop.id, maxTurn);
    if (!trace) continue;
    if (trace.finalPositions.some((pos) => pos.x === x && pos.y === y)) {
      contributors.push(drop);
    }
  }
  contributors.sort(
    (a, b) =>
      a.turn - b.turn ||
      CORNER_INK_ORDER.indexOf(a.ink) - CORNER_INK_ORDER.indexOf(b.ink) ||
      a.id - b.id
  );
  return contributors;
}

/**
 * Trace a single drop's constituent pigments from its origin cell across every wash
 * that occurs after its entry turn (up to `upToTurn`, default end of programme).
 */
export function traceDropThroughProgram(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  state: ProgramState,
  dropId: number,
  upToTurn?: number
): DropTrace | null {
  const drop = state.drops.find((d) => d.id === dropId);
  if (!drop) return null;

  const maxTurn =
    upToTurn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, upToTurn));

  if (drop.turn > maxTurn) return null;

  const { width, height } = level;
  const wax = new Uint8Array(width * height);
  for (const [wx, wy] of level.wax) {
    if (wx >= 0 && wx < width && wy >= 0 && wy < height) {
      wax[wy * width + wx] = 1;
    }
  }

  const segments: DropTraceSegment[] = [];
  const finalPositions: Array<{ pigment: Pigment; x: number; y: number }> = [];

  for (const pigment of INK_META[drop.ink].pigments) {
    let cx = drop.x;
    let cy = drop.y;

    for (let wIdx = drop.turn; wIdx < maxTurn; wIdx++) {
      const w = state.washes[wIdx];
      const { dx, dy } = DIR_META[w.dir];
      const steps = pigmentSpeed(w.solvent, pigment);
      const fromX = cx;
      const fromY = cy;
      let actualSteps = 0;
      let hitWax = false;
      let hitEdge = false;

      for (let s = 0; s < steps; s++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
          hitEdge = true;
          break;
        }
        if (wax[ny * width + nx]) {
          hitWax = true;
          break;
        }
        cx = nx;
        cy = ny;
        actualSteps++;
      }

      segments.push({
        washIndex: wIdx,
        solvent: w.solvent,
        dir: w.dir,
        pigment,
        fromX,
        fromY,
        toX: cx,
        toY: cy,
        hitWax,
        hitEdge,
        actualSteps,
      });
    }

    finalPositions.push({ pigment, x: cx, y: cy });
  }

  return { drop, segments, finalPositions };
}
