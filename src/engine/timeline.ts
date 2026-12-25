import {
  BoardState,
  DIR_META,
  Direction,
  DropLegalityResult,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  MAX_PIGMENT_COUNT,
  PIGMENTS,
  Pigment,
  SolventId,
  WashResult,
  pigmentSpeed,
} from './types';
import {
  cellHasAny,
  checkDropLegality,
  clampPigmentCount,
  createBoardFromLevel,
  formatIllegalDropReason,
  isLevelSolved,
  replayActions,
  simulateWash,
} from './simulator';

export type LevelBoardSpec = Pick<LevelDef, 'width' | 'height' | 'wax' | 'printed'>;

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
  hitStack: boolean;
  hitCap: boolean;
  hitMerge: boolean;
  actualSteps: number;
}

export interface DropTrace {
  drop: ProgramDrop;
  segments: DropTraceSegment[];
  finalPositions: Array<{ pigment: Pigment; x: number; y: number }>;
}

export interface ProgramValidationResult {
  valid: boolean;
  reason?: string;
  failedDrop?: { ink: InkId; x: number; y: number; legality: DropLegalityResult };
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
 * All drops originating at cell (x, y), sorted chronologically by turn then id.
 */
export function getDropsAtCell(state: ProgramState, x: number, y: number): ProgramDrop[] {
  const found = state.drops.filter((d) => d.x === x && d.y === y);
  found.sort((a, b) => a.turn - b.turn || a.id - b.id);
  return found;
}

/**
 * All drops originating at cell (x, y) in a specific timing turn.
 */
export function getDropsAtCellInTurn(
  state: ProgramState,
  x: number,
  y: number,
  turn: number
): ProgramDrop[] {
  const found = state.drops.filter((d) => d.x === x && d.y === y && d.turn === turn);
  found.sort((a, b) => a.id - b.id);
  return found;
}

/**
 * True iff `state` already contains an exact duplicate drop (same ink, same cell, same turn),
 * optionally excluding a specific drop ID (for in-place edits).
 */
export function hasExactDuplicateDrop(
  state: ProgramState,
  ink: InkId,
  x: number,
  y: number,
  turn: number,
  excludeDropId?: number
): boolean {
  return state.drops.some(
    (d) =>
      d.id !== excludeDropId &&
      d.ink === ink &&
      d.x === x &&
      d.y === y &&
      d.turn === turn
  );
}

/**
 * Convert the programme into canonical turn-by-turn GameActions up to `upToTurn` (inclusive).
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
      .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);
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
 * Validate a programme under merged-duplicate physics:
 * only forbidden drops are out-of-bounds, onto wax, or an exact duplicate
 * (same bottle, same cell, same turn).
 */
export function validateProgram(
  level: LevelBoardSpec,
  state: ProgramState
): ProgramValidationResult {
  const waxSet = new Set(level.wax.map(([wx, wy]) => `${wx},${wy}`));
  const seenExact = new Set<string>();

  for (const d of state.drops) {
    if (d.x < 0 || d.x >= level.width || d.y < 0 || d.y >= level.height) {
      const legality: DropLegalityResult = { legal: false, reason: 'out-of-bounds' };
      return {
        valid: false,
        reason: formatIllegalDropReason(d.x, d.y, legality),
        failedDrop: { ink: d.ink, x: d.x, y: d.y, legality },
      };
    }
    if (waxSet.has(`${d.x},${d.y}`)) {
      const legality: DropLegalityResult = { legal: false, reason: 'wax' };
      return {
        valid: false,
        reason: formatIllegalDropReason(d.x, d.y, legality),
        failedDrop: { ink: d.ink, x: d.x, y: d.y, legality },
      };
    }
    const key = `${d.turn}:${d.x},${d.y}:${d.ink}`;
    if (seenExact.has(key)) {
      const legality: DropLegalityResult = {
        legal: false,
        reason: 'duplicate',
        duplicateInk: d.ink,
      };
      return {
        valid: false,
        reason: formatIllegalDropReason(d.x, d.y, legality),
        failedDrop: { ink: d.ink, x: d.x, y: d.y, legality },
      };
    }
    seenExact.add(key);
  }

  return { valid: true };
}

/**
 * Pure board derivation from the programme up to `upToTurn` (default: final end-of-programme board).
 * The board can NEVER desync from the programme because it is always derived purely.
 */
export function deriveBoardAtTurn(
  level: LevelBoardSpec,
  state: ProgramState,
  upToTurn?: number
): BoardState {
  if (state.drops.length === 0 && state.washes.length === 0) {
    return createBoardFromLevel(level);
  }
  const actions = programToActions(state, upToTurn);
  return replayActions(level, actions);
}

/**
 * Pure board derivation immediately BEFORE drops placed in `turnIndex` land.
 * - turnIndex === 0: starting paper (with wax barriers & printed pigments).
 * - turnIndex > 0: board immediately after wash `turnIndex - 1` completes,
 *   before any drops scheduled in `turnIndex` are added.
 */
export function deriveBoardBeforeTurnDrops(
  level: LevelBoardSpec,
  state: ProgramState,
  turnIndex: number
): BoardState {
  const t = Math.max(0, Math.min(state.washes.length, turnIndex));
  if (t === 0) {
    return createBoardFromLevel(level);
  }
  const actions: GameAction[] = [];
  for (let i = 0; i < t; i++) {
    const turnDrops = state.drops
      .filter((d) => d.turn === i)
      .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);
    for (const d of turnDrops) {
      actions.push({ type: 'dot', ink: d.ink, x: d.x, y: d.y });
    }
    const w = state.washes[i];
    actions.push({ type: 'run', solvent: w.solvent, dir: w.dir });
  }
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
 * Forbidden ONLY on out-of-bounds, wax, or exact duplicate (same bottle, same cell, same turn).
 */
export function addDrop(
  state: ProgramState,
  ink: InkId,
  x: number,
  y: number,
  turn?: number,
  level?: LevelBoardSpec
): {
  next: ProgramState;
  drop: ProgramDrop | null;
  rejectedReason?: string;
  legality?: DropLegalityResult;
} {
  const targetTurn =
    turn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, Math.round(turn)));

  if (level) {
    const boardAtTurn = createBoardFromLevel(level);
    const sameTurnInks = getDropsAtCellInTurn(state, x, y, targetTurn).map((d) => d.ink);
    const check = checkDropLegality(boardAtTurn, ink, x, y, sameTurnInks);
    if (!check.legal) {
      return {
        next: state,
        drop: null,
        rejectedReason: formatIllegalDropReason(x, y, check),
        legality: check,
      };
    }
  } else if (hasExactDuplicateDrop(state, ink, x, y, targetTurn)) {
    const check: DropLegalityResult = { legal: false, reason: 'duplicate', duplicateInk: ink };
    return {
      next: state,
      drop: null,
      rejectedReason: formatIllegalDropReason(x, y, check),
      legality: check,
    };
  }

  const drop: ProgramDrop = {
    id: state.nextId,
    ink,
    x,
    y,
    turn: targetTurn,
  };
  const candidate: ProgramState = {
    drops: [...state.drops, drop],
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId + 1,
  };

  return { next: candidate, drop };
}

/**
 * Move an existing drop to a new cell (x, y) on the board (preserves its turn & ink).
 * Forbidden only on out-of-bounds, wax, or exact duplicate in the same turn.
 */
export function moveDropCell(
  state: ProgramState,
  dropId: number,
  x: number,
  y: number,
  level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.drops[idx];
  if (target.x === x && target.y === y) return { next: state, changed: false };

  const nextDrops = state.drops.map((d) => (d.id === dropId ? { ...d, x, y } : { ...d }));
  const candidate: ProgramState = {
    drops: nextDrops,
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId,
  };

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  } else if (hasExactDuplicateDrop(state, target.ink, x, y, target.turn, dropId)) {
    return {
      next: state,
      changed: false,
      rejectedReason: formatIllegalDropReason(x, y, {
        legal: false,
        reason: 'duplicate',
        duplicateInk: target.ink,
      }),
    };
  }

  return { next: candidate, changed: true };
}

/**
 * Shift an existing drop horizontally across wash boundaries to `targetTurn`.
 * Always legal unless it would create an exact duplicate (same bottle, same cell, same turn).
 */
export function moveDropTurn(
  state: ProgramState,
  dropId: number,
  targetTurn: number,
  level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.drops[idx];
  const clamped = Math.max(0, Math.min(state.washes.length, Math.round(targetTurn)));
  if (target.turn === clamped) return { next: state, changed: false };

  if (hasExactDuplicateDrop(state, target.ink, target.x, target.y, clamped, dropId)) {
    return {
      next: state,
      changed: false,
      rejectedReason: formatIllegalDropReason(target.x, target.y, {
        legal: false,
        reason: 'duplicate',
        duplicateInk: target.ink,
      }),
    };
  }

  const nextDrops = state.drops.map((d) =>
    d.id === dropId ? { ...d, turn: clamped } : { ...d }
  );
  const candidate: ProgramState = {
    drops: nextDrops,
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId,
  };

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  }

  return { next: candidate, changed: true };
}

/**
 * Change a drop's ink bottle in-place.
 * Always legal unless it would create an exact duplicate (same bottle, same cell, same turn).
 */
export function changeDropInk(
  state: ProgramState,
  dropId: number,
  newInk: InkId,
  level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const target = state.drops[idx];
  if (target.ink === newInk) return { next: state, changed: false };

  if (hasExactDuplicateDrop(state, newInk, target.x, target.y, target.turn, dropId)) {
    return {
      next: state,
      changed: false,
      rejectedReason: formatIllegalDropReason(target.x, target.y, {
        legal: false,
        reason: 'duplicate',
        duplicateInk: newInk,
      }),
    };
  }

  const nextDrops = state.drops.map((d) =>
    d.id === dropId ? { ...d, ink: newInk } : { ...d }
  );
  const candidate: ProgramState = {
    drops: nextDrops,
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId,
  };

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  }

  return { next: candidate, changed: true };
}

/**
 * Remove a drop row from the programme. Always legal.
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
 * Always legal (splitting turns can never create an exact duplicate drop).
 */
export function addWash(
  state: ProgramState,
  solvent: SolventId,
  dir: Direction,
  afterTurn?: number,
  _level?: LevelBoardSpec
): { next: ProgramState; wash: ProgramWash | null; insertedIndex: number; rejectedReason?: string } {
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
  const candidate: ProgramState = {
    drops: nextDrops,
    washes: nextWashes,
    nextId: state.nextId + 1,
  };

  return { next: candidate, wash, insertedIndex: idx };
}

/**
 * Update a wash divider's solvent and/or direction in-place. Always legal.
 */
export function updateWash(
  state: ProgramState,
  washId: number,
  patch: { solvent?: SolventId; dir?: Direction },
  _level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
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
  const candidate: ProgramState = {
    drops: state.drops.map((d) => ({ ...d })),
    washes: nextWashes,
    nextId: state.nextId,
  };

  return { next: candidate, changed: true };
}

/**
 * Swap two washes in-place (keeps drops anchored to their turn indices). Always legal.
 */
export function swapWashes(
  state: ProgramState,
  indexA: number,
  indexB: number,
  _level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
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
  const candidate: ProgramState = {
    drops: state.drops.map((d) => ({ ...d })),
    washes: nextWashes,
    nextId: state.nextId,
  };

  return { next: candidate, changed: true };
}

/**
 * Reorder a wash bar from `fromIndex` to `toIndex` while keeping every drop anchored to its
 * exact turn index. Always legal.
 */
export function reorderWash(
  state: ProgramState,
  fromIndex: number,
  toIndex: number,
  _level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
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
  const candidate: ProgramState = {
    drops: state.drops.map((d) => ({ ...d })),
    washes: nextWashes,
    nextId: state.nextId,
  };

  return { next: candidate, changed: true };
}

/**
 * Preview is enabled ONLY on 1-1 and 1-2 (`level.preview === true`).
 */
export function isSingleDirectionPreviewLevel(
  level: Pick<LevelDef, 'directions' | 'preview'>
): boolean {
  return Boolean(level.preview) && level.directions.length === 1;
}

/**
 * Compute the 1-wash landing preview for a preview-enabled opening level from the current live board.
 * Returns null on every non-preview level or when no solid pigment is on the board.
 */
export function computeSingleDirectionPreview(
  level: Pick<LevelDef, 'directions' | 'preview'>,
  board: BoardState,
  solvent: SolventId
): WashResult | null {
  if (!isSingleDirectionPreviewLevel(level)) return null;
  const hasPigment = board.cells.some((c) => cellHasAny(c));
  if (!hasPigment) return null;
  const dir = level.directions[0];
  return simulateWash(board, { type: 'run', solvent, dir });
}

/**
 * Remove a solvent wash divider, merging the turn after it into the turn before it.
 * Refused ONLY if merging those turns would create an exact duplicate drop (same bottle, same cell, same turn).
 */
export function deleteWash(
  state: ProgramState,
  washId: number,
  level?: LevelBoardSpec
): { next: ProgramState; removed: boolean; rejectedReason?: string } {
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
  const candidate: ProgramState = {
    drops: nextDrops,
    washes: nextWashes,
    nextId: state.nextId,
  };

  const seenExact = new Set<string>();
  for (const d of nextDrops) {
    const key = `${d.turn}:${d.x},${d.y}:${d.ink}`;
    if (seenExact.has(key)) {
      return {
        next: state,
        removed: false,
        rejectedReason: formatIllegalDropReason(d.x, d.y, {
          legal: false,
          reason: 'duplicate',
          duplicateInk: d.ink,
        }),
      };
    }
    seenExact.add(key);
  }

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, removed: false, rejectedReason: check.reason };
    }
  }

  return { next: candidate, removed: true };
}

/**
 * Drag a wash gate horizontally across an adjacent turn column without reordering washes.
 * Refused ONLY if moving those drops creates an exact duplicate (same bottle, same cell, same turn).
 */
export function shiftWashGate(
  state: ProgramState,
  washIndex: number,
  delta: -1 | 1,
  level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; movedDropIds: number[]; rejectedReason?: string } {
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

  const candidate: ProgramState = {
    drops: nextDrops,
    washes: state.washes.map((w) => ({ ...w })),
    nextId: state.nextId,
  };

  const seenExact = new Set<string>();
  for (const d of nextDrops) {
    const key = `${d.turn}:${d.x},${d.y}:${d.ink}`;
    if (seenExact.has(key)) {
      return {
        next: state,
        changed: false,
        movedDropIds: [],
        rejectedReason: formatIllegalDropReason(d.x, d.y, {
          legal: false,
          reason: 'duplicate',
          duplicateInk: d.ink,
        }),
      };
    }
    seenExact.add(key);
  }

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return {
        next: state,
        changed: false,
        movedDropIds: [],
        rejectedReason: check.reason,
      };
    }
  }

  return { next: candidate, changed: true, movedDropIds };
}

interface CellContributorSlot {
  count: number;
  dropIds: Set<number>;
}

type CellOwnerMap = {
  B: CellContributorSlot;
  P: CellContributorSlot;
  Y: CellContributorSlot;
};

function makeEmptyOwnerMap(): CellOwnerMap {
  return {
    B: { count: 0, dropIds: new Set<number>() },
    P: { count: 0, dropIds: new Set<number>() },
    Y: { count: 0, dropIds: new Set<number>() },
  };
}

function simulateOwnersUpToTurn(
  level: LevelBoardSpec,
  state: ProgramState,
  maxTurn: number,
  trackDropId?: number
): {
  owners: CellOwnerMap[];
  trackedSegments: DropTraceSegment[];
} {
  const { width, height } = level;
  const len = width * height;
  const wax = new Uint8Array(len);
  for (const [wx, wy] of level.wax) {
    if (wx >= 0 && wx < width && wy >= 0 && wy < height) {
      wax[wy * width + wx] = 1;
    }
  }

  let owners: CellOwnerMap[] = Array.from({ length: len }, makeEmptyOwnerMap);

  // Stamp printed pigments (present with no player drop ID)
  for (const spec of level.printed ?? []) {
    if (spec.x >= 0 && spec.x < width && spec.y >= 0 && spec.y < height) {
      const idx = spec.y * width + spec.x;
      if (!wax[idx]) {
        owners[idx].B.count = clampPigmentCount(spec.B);
        owners[idx].P.count = clampPigmentCount(spec.P);
        owners[idx].Y.count = clampPigmentCount(spec.Y);
      }
    }
  }

  const trackedSegments: DropTraceSegment[] = [];

  for (let t = 0; t <= maxTurn; t++) {
    const turnDrops = state.drops
      .filter((d) => d.turn === t)
      .sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);

    for (const d of turnDrops) {
      const idx = d.y * width + d.x;
      if (wax[idx]) continue;
      for (const p of INK_META[d.ink].pigments) {
        owners[idx][p].count = Math.min(MAX_PIGMENT_COUNT, owners[idx][p].count + 1);
        owners[idx][p].dropIds.add(d.id);
      }
    }

    if (t < maxTurn) {
      const w = state.washes[t];
      const { dx, dy } = DIR_META[w.dir];
      const nextOwners: CellOwnerMap[] = Array.from({ length: len }, makeEmptyOwnerMap);

      for (const p of PIGMENTS) {
        const intended = pigmentSpeed(w.solvent, p);
        const destSources = new Uint8Array(len);
        const destRawSum = new Uint16Array(len);
        const pendingSegs: Array<{ seg: DropTraceSegment; destIdx: number }> = [];

        for (let y = 0; y < height; y++) {
          for (let x = 0; x < width; x++) {
            const idx = y * width + x;
            if (wax[idx]) continue;
            const slot = owners[idx][p];
            if (slot.count <= 0) continue;

            let cx = x;
            let cy = y;
            let actualSteps = 0;
            let hitWax = false;
            let hitEdge = false;

            for (let s = 0; s < intended; s++) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= width || ny < 0 || ny >= height) {
                hitEdge = true;
                break;
              }
              const nIdx = ny * width + nx;
              if (wax[nIdx]) {
                hitWax = true;
                break;
              }
              cx = nx;
              cy = ny;
              actualSteps++;
            }

            const destIdx = cy * width + cx;
            destSources[destIdx]++;
            destRawSum[destIdx] += slot.count;
            const dst = nextOwners[destIdx][p];
            dst.count = Math.min(MAX_PIGMENT_COUNT, destRawSum[destIdx]);
            for (const id of slot.dropIds) {
              dst.dropIds.add(id);
            }

            if (trackDropId !== undefined && slot.dropIds.has(trackDropId)) {
              pendingSegs.push({
                destIdx,
                seg: {
                  washIndex: t,
                  solvent: w.solvent,
                  dir: w.dir,
                  pigment: p,
                  fromX: x,
                  fromY: y,
                  toX: cx,
                  toY: cy,
                  hitWax,
                  hitEdge,
                  hitStack: false,
                  hitCap: false,
                  hitMerge: false,
                  actualSteps,
                },
              });
            }
          }
        }

        for (const item of pendingSegs) {
          if (destSources[item.destIdx] > 1) {
            item.seg.hitStack = true;
          }
          if (destRawSum[item.destIdx] > MAX_PIGMENT_COUNT) {
            item.seg.hitCap = true;
          }
          if (item.seg.hitStack || item.seg.hitCap) {
            item.seg.hitMerge = true;
          }
          trackedSegments.push(item.seg);
        }
      }

      owners = nextOwners;
    }
  }

  return { owners, trackedSegments };
}

/**
 * Find all player drops in `state` that contribute at least one pigment currently resting on `(x, y)`
 * at `upToTurn` (preserving all contributors across merges).
 */
export function getDropsContributingToCell(
  level: LevelBoardSpec,
  state: ProgramState,
  x: number,
  y: number,
  upToTurn?: number
): ProgramDrop[] {
  const maxTurn =
    upToTurn === undefined
      ? state.washes.length
      : Math.max(0, Math.min(state.washes.length, upToTurn));
  const { owners } = simulateOwnersUpToTurn(level, state, maxTurn);
  const cell = owners[y * level.width + x];
  if (!cell) return [];

  const ids = new Set<number>();
  for (const p of PIGMENTS) {
    for (const id of cell[p].dropIds) {
      ids.add(id);
    }
  }

  const contributors = state.drops.filter((d) => ids.has(d.id));
  contributors.sort((a, b) => a.turn - b.turn || a.id - b.id);
  return contributors;
}

/**
 * Trace a single drop's constituent pigments through the merged-duplicate simulation up to `upToTurn`.
 */
export function traceDropThroughProgram(
  level: LevelBoardSpec,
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

  const { owners, trackedSegments } = simulateOwnersUpToTurn(level, state, maxTurn, dropId);
  const finalPositions: Array<{ pigment: Pigment; x: number; y: number }> = [];

  for (let y = 0; y < level.height; y++) {
    for (let x = 0; x < level.width; x++) {
      const cell = owners[y * level.width + x];
      for (const p of PIGMENTS) {
        if (cell[p].dropIds.has(dropId)) {
          finalPositions.push({ pigment: p, x, y });
        }
      }
    }
  }

  return { drop, segments: trackedSegments, finalPositions };
}
