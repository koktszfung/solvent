import {
  BoardState,
  Direction,
  GameAction,
  InkId,
  LevelDef,
  SolventId,
} from './types';
import { createBoardFromLevel, isLevelSolved, replayActions } from './simulator';

export interface TimelineNode {
  id: number;
  action: GameAction;
  note?: string;
}

export interface TimelineState {
  nodes: TimelineNode[];
  /** Playhead in [0..nodes.length]: board shows state after nodes[0..playhead-1] */
  playhead: number;
  nextId: number;
}

export function createInitialTimeline(): TimelineState {
  return {
    nodes: [],
    playhead: 0,
    nextId: 1,
  };
}

export function cloneTimeline(state: TimelineState): TimelineState {
  return {
    nodes: state.nodes.map((n) => ({
      id: n.id,
      action: { ...n.action },
      ...(n.note !== undefined ? { note: n.note } : {}),
    })),
    playhead: state.playhead,
    nextId: state.nextId,
  };
}

/**
 * Pure board derivation from the timeline program up to `playhead`.
 * The board can NEVER desync from the move list because it is always derived from `nodes`.
 */
export function deriveBoardAt(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  nodes: readonly TimelineNode[],
  playhead: number
): BoardState {
  const clamped = Math.max(0, Math.min(nodes.length, playhead));
  if (clamped === 0) {
    return createBoardFromLevel(level as LevelDef);
  }
  const actions = nodes.slice(0, clamped).map((n) => n.action);
  return replayActions(level, actions);
}

/**
 * Derive the final end-of-program board state (used for exact solve detection & move count).
 */
export function deriveFinalBoard(
  level: Pick<LevelDef, 'width' | 'height' | 'wax'>,
  nodes: readonly TimelineNode[]
): BoardState {
  return deriveBoardAt(level, nodes, nodes.length);
}

export function isTimelineSolved(level: LevelDef, state: TimelineState): boolean {
  if (state.nodes.length === 0) return false;
  return isLevelSolved(deriveFinalBoard(level, state.nodes), level);
}

/**
 * Insert an action at the current playhead.
 * - When at the end (playhead === nodes.length), appends normally and advances playhead.
 * - When rewound (playhead < nodes.length), inserts at playhead and optionally jumps to end
 *   so later washes immediately re-simulate.
 */
export function insertActionAtPlayhead(
  state: TimelineState,
  action: GameAction,
  jumpToEndOnMiddleInsert = true
): { next: TimelineState; insertedIndex: number; reSimulatedCount: number } {
  const idx = Math.max(0, Math.min(state.nodes.length, state.playhead));
  const node: TimelineNode = { id: state.nextId, action: { ...action } };
  const nextNodes = [
    ...state.nodes.slice(0, idx),
    node,
    ...state.nodes.slice(idx),
  ];
  const reSimulatedCount = state.nodes.length - idx;
  const nextPlayhead =
    reSimulatedCount > 0 && jumpToEndOnMiddleInsert ? nextNodes.length : idx + 1;

  return {
    next: {
      nodes: nextNodes,
      playhead: nextPlayhead,
      nextId: state.nextId + 1,
    },
    insertedIndex: idx,
    reSimulatedCount,
  };
}

/**
 * Edit an existing dot node in-place (cell and/or ink) without changing node ordering.
 * Later washes automatically re-simulate when deriving the board.
 */
export function updateDotNode(
  state: TimelineState,
  index: number,
  patch: { ink?: InkId; x?: number; y?: number },
  jumpToEnd = true
): { next: TimelineState; reSimulatedCount: number } {
  if (index < 0 || index >= state.nodes.length) {
    return { next: state, reSimulatedCount: 0 };
  }
  const target = state.nodes[index];
  if (target.action.type !== 'dot') {
    return { next: state, reSimulatedCount: 0 };
  }
  const updated: TimelineNode = {
    ...target,
    action: {
      type: 'dot',
      ink: patch.ink ?? target.action.ink,
      x: patch.x ?? target.action.x,
      y: patch.y ?? target.action.y,
    },
  };
  const nextNodes = state.nodes.slice();
  nextNodes[index] = updated;
  const reSimulatedCount = nextNodes.length - 1 - index;
  return {
    next: {
      nodes: nextNodes,
      playhead: jumpToEnd ? nextNodes.length : index + 1,
      nextId: state.nextId,
    },
    reSimulatedCount,
  };
}

/**
 * Edit an existing wash node in-place (solvent and/or direction).
 * Later moves automatically re-simulate when deriving the board.
 */
export function updateRunNode(
  state: TimelineState,
  index: number,
  patch: { solvent?: SolventId; dir?: Direction },
  jumpToEnd = true
): { next: TimelineState; reSimulatedCount: number } {
  if (index < 0 || index >= state.nodes.length) {
    return { next: state, reSimulatedCount: 0 };
  }
  const target = state.nodes[index];
  if (target.action.type !== 'run') {
    return { next: state, reSimulatedCount: 0 };
  }
  const updated: TimelineNode = {
    ...target,
    action: {
      type: 'run',
      solvent: patch.solvent ?? target.action.solvent,
      dir: patch.dir ?? target.action.dir,
    },
  };
  const nextNodes = state.nodes.slice();
  nextNodes[index] = updated;
  const reSimulatedCount = nextNodes.length - 1 - index;
  return {
    next: {
      nodes: nextNodes,
      playhead: jumpToEnd ? nextNodes.length : index + 1,
      nextId: state.nextId,
    },
    reSimulatedCount,
  };
}

/**
 * Delete a node at `index`, re-simulating all remaining moves cleanly.
 */
export function deleteTimelineNode(
  state: TimelineState,
  index: number
): { next: TimelineState; reSimulatedCount: number } {
  if (index < 0 || index >= state.nodes.length) {
    return { next: state, reSimulatedCount: 0 };
  }
  const nextNodes = [...state.nodes.slice(0, index), ...state.nodes.slice(index + 1)];
  const reSimulatedCount = Math.max(0, nextNodes.length - index);
  return {
    next: {
      nodes: nextNodes,
      playhead: nextNodes.length,
      nextId: state.nextId,
    },
    reSimulatedCount,
  };
}

/**
 * Attach or clear a short player annotation on a timeline node (never affects board/par).
 */
export function annotateTimelineNode(
  state: TimelineState,
  index: number,
  note: string
): TimelineState {
  if (index < 0 || index >= state.nodes.length) return state;
  const trimmed = note.trim().slice(0, 48);
  const nextNodes = state.nodes.slice();
  const prev = nextNodes[index];
  nextNodes[index] = trimmed
    ? { ...prev, note: trimmed }
    : { id: prev.id, action: { ...prev.action } };
  return {
    ...state,
    nodes: nextNodes,
  };
}

/**
 * Scrub the playhead to any index in [0..nodes.length] without mutating the move list.
 */
export function scrubPlayhead(state: TimelineState, playhead: number): TimelineState {
  const clamped = Math.max(0, Math.min(state.nodes.length, Math.round(playhead)));
  if (clamped === state.playhead) return state;
  return {
    ...state,
    playhead: clamped,
  };
}
