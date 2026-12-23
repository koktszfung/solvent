import {
  BoardState,
  DIR_META,
  Direction,
  DropLegalityResult,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENTS,
  Pigment,
  SolventId,
  WashResult,
  pigmentSpeed,
} from './types';
import {
  cellHasAny,
  checkDropLegality,
  createBoardFromLevel,
  formatIllegalDropReason,
  isLevelSolved,
  replayActions,
  simulateWash,
  tryReplayActions,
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
  hitQueue: boolean;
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
 * Validate that every drop in the full programme obeys saturation drop legality
 * (not on wax, ink pigments disjoint from cell contents at drop time, printed pigments included).
 */
export function validateProgram(
  level: LevelBoardSpec,
  state: ProgramState
): ProgramValidationResult {
  const actions = programToActions(state);
  const res = tryReplayActions(level, actions);
  if (res.valid) return { valid: true };
  const failedAct =
    res.failedActionIndex !== undefined ? actions[res.failedActionIndex] : undefined;
  if (failedAct && failedAct.type === 'dot' && res.failedReason) {
    return {
      valid: false,
      reason: formatIllegalDropReason(failedAct.x, failedAct.y, res.failedReason),
      failedDrop: {
        ink: failedAct.ink,
        x: failedAct.x,
        y: failedAct.y,
        legality: res.failedReason,
      },
    };
  }
  return { valid: false, reason: 'Illegal pigment overlap' };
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
 * When `level` is provided, enforces saturation drop legality (no wax, disjoint pigments,
 * including printed pigments and downstream turn consistency).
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
    const boardAtTurn = deriveBoardAtTurn(level, state, targetTurn);
    const check = checkDropLegality(boardAtTurn, ink, x, y);
    if (!check.legal) {
      return {
        next: state,
        drop: null,
        rejectedReason: formatIllegalDropReason(x, y, check),
        legality: check,
      };
    }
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

  if (level) {
    const fullCheck = validateProgram(level, candidate);
    if (!fullCheck.valid) {
      return {
        next: state,
        drop: null,
        rejectedReason: fullCheck.reason ?? 'Conflicts with a later drop',
        legality: fullCheck.failedDrop?.legality,
      };
    }
  }

  return { next: candidate, drop };
}

/**
 * Move an existing drop to a new cell (x, y) on the board (preserves its turn & ink).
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
  }

  return { next: candidate, changed: true };
}

/**
 * Shift an existing drop horizontally across wash boundaries to `targetTurn`.
 */
export function moveDropTurn(
  state: ProgramState,
  dropId: number,
  targetTurn: number,
  level?: LevelBoardSpec
): { next: ProgramState; changed: boolean; rejectedReason?: string } {
  const idx = state.drops.findIndex((d) => d.id === dropId);
  if (idx < 0) return { next: state, changed: false };
  const clamped = Math.max(0, Math.min(state.washes.length, Math.round(targetTurn)));
  if (state.drops[idx].turn === clamped) return { next: state, changed: false };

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
 * Change a drop's ink bottle in-place (validating saturation disjointness when `level` provided).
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
  afterTurn?: number,
  level?: LevelBoardSpec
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

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return {
        next: state,
        wash: null,
        insertedIndex: -1,
        rejectedReason: check.reason,
      };
    }
  }

  return { next: candidate, wash, insertedIndex: idx };
}

/**
 * Update a wash divider's solvent and/or direction in-place.
 */
export function updateWash(
  state: ProgramState,
  washId: number,
  patch: { solvent?: SolventId; dir?: Direction },
  level?: LevelBoardSpec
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

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  }

  return { next: candidate, changed: true };
}

/**
 * Swap two washes in-place (keeps drops anchored to their turn indices).
 */
export function swapWashes(
  state: ProgramState,
  indexA: number,
  indexB: number,
  level?: LevelBoardSpec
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

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  }

  return { next: candidate, changed: true };
}

/**
 * Reorder a wash bar from `fromIndex` to `toIndex` while keeping every drop anchored to its
 * exact turn index.
 */
export function reorderWash(
  state: ProgramState,
  fromIndex: number,
  toIndex: number,
  level?: LevelBoardSpec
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

  if (level) {
    const check = validateProgram(level, candidate);
    if (!check.valid) {
      return { next: state, changed: false, rejectedReason: check.reason };
    }
  }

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
 * Validates saturation legality if `level` is passed.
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

type CellOwnerMap = { B: number | null | undefined; P: number | null | undefined; Y: number | null | undefined };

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

  let owners: CellOwnerMap[] = Array.from({ length: len }, () => ({
    B: undefined,
    P: undefined,
    Y: undefined,
  }));

  // Stamp printed pigments with owner `null`
  for (const spec of level.printed ?? []) {
    if (spec.x >= 0 && spec.x < width && spec.y >= 0 && spec.y < height) {
      const idx = spec.y * width + spec.x;
      if (!wax[idx]) {
        if (spec.B) owners[idx].B = null;
        if (spec.P) owners[idx].P = null;
        if (spec.Y) owners[idx].Y = null;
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
        if (owners[idx][p] === undefined) {
          owners[idx][p] = d.id;
        }
      }
    }

    if (t < maxTurn) {
      const w = state.washes[t];
      const { dx, dy } = DIR_META[w.dir];
      const nextOwners: CellOwnerMap[] = Array.from({ length: len }, () => ({
        B: undefined,
        P: undefined,
        Y: undefined,
      }));

      const yStart = dy > 0 ? height - 1 : 0;
      const yEnd = dy > 0 ? -1 : height;
      const yStep = dy > 0 ? -1 : 1;
      const xStart = dx > 0 ? width - 1 : 0;
      const xEnd = dx > 0 ? -1 : width;
      const xStep = dx > 0 ? -1 : 1;

      for (const p of PIGMENTS) {
        const intended = pigmentSpeed(w.solvent, p);
        for (let y = yStart; y !== yEnd; y += yStep) {
          for (let x = xStart; x !== xEnd; x += xStep) {
            const idx = y * width + x;
            if (wax[idx]) continue;
            const owner = owners[idx][p];
            if (owner === undefined) continue;

            let cx = x;
            let cy = y;
            let actualSteps = 0;
            let hitWax = false;
            let hitEdge = false;
            let hitQueue = false;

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
              if (nextOwners[nIdx][p] !== undefined) {
                hitQueue = true;
                break;
              }
              cx = nx;
              cy = ny;
              actualSteps++;
            }

            nextOwners[cy * width + cx][p] = owner;
            if (trackDropId !== undefined && owner === trackDropId) {
              trackedSegments.push({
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
                hitQueue,
                actualSteps,
              });
            }
          }
        }
      }

      owners = nextOwners;
    }
  }

  return { owners, trackedSegments };
}

/**
 * Find all player drops in `state` that contribute at least one pigment currently resting on `(x, y)`
 * at `upToTurn` (accounting for saturation queuing and printed pigments).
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
    const id = cell[p];
    if (typeof id === 'number') ids.add(id);
  }

  const contributors = state.drops.filter((d) => ids.has(d.id));
  contributors.sort((a, b) => a.turn - b.turn || a.id - b.id);
  return contributors;
}

/**
 * Trace a single drop's constituent pigments through the full saturation simulation
 * (including queuing against other drops and printed pigments) up to `upToTurn`.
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
        if (cell[p] === dropId) {
          finalPositions.push({ pigment: p, x, y });
        }
      }
    }
  }

  return { drop, segments: trackedSegments, finalPositions };
}
