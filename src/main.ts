import './styles/main.css';
import {
  BoardState,
  CellState,
  DIR_META,
  Direction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENTS,
  PIGMENT_META,
  RunAction,
  SOLVENT_META,
  SolventId,
  formatCoord,
  pigmentSpeed,
} from './engine/types';
import {
  applyDot,
  cellTotal,
  cellsEqual,
  createBoardFromLevel,
  createEmptyBoard,
  createTargetBoard,
  isLevelSolved,
  simulateWash,
  targetPigmentTotals,
} from './engine/simulator';
import {
  ProgramDrop,
  ProgramState,
  addDrop,
  addWash,
  changeDropInk,
  cloneProgram,
  computeOneStepPreview,
  createInitialProgram,
  deleteDrop,
  deleteWash,
  deriveBoardAtTurn,
  getDropsAtCell,
  getProgramMoveCount,
  hasSameInkAtCell,
  moveDropCell,
  moveDropTurn,
  programToActions,
  shiftWashGate,
  swapWashes,
  updateWash,
} from './engine/timeline';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActiveWashAnimation,
  BoardDragVisual,
  DotRipple,
  GhostPin,
  HoldPickerVisual,
  cellCenterPx,
  computeBoardGeometry,
  pixelToCell,
  renderPaperCanvas,
  renderTargetMiniCanvas,
  resolveHoldPickerCorner,
} from './ui/renderer';
import { OpusTimelineView } from './ui/timelineView';
import { HintStage, buildProgressiveHints } from './ui/hints';
import {
  GUIDE_MECHANISMS,
  TOTAL_CHAPTERS,
  buildUnlockedShortcutsHtml,
  getChapterLevels,
  getChapterSolvedCount,
  getGuideUnlockedChapter,
  getHighestUnlockedChapter,
  getInterludeAfterChapter,
  getNaturalHighestUnlockedChapter,
  getNeutralChapterName,
  getTotalSolvedCount,
  isCampaignComplete,
  isChapterNameRevealed,
  isChapterUnlocked,
  isLevelNameRevealed,
  isLevelUnlocked,
  isPreviewLockedOff,
  requiredClearsForChapter,
} from './ui/progression';
import {
  addSavedNote,
  getVisibleNotesForLevel,
  loadSave,
  recordCompletion,
  removeSavedNote,
  writeSave,
} from './ui/storage';
import { sound } from './ui/sound';

// ============================================================================
// DOM HELPERS
// ============================================================================
const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing DOM element #${id}`);
  return el as T;
};

const paperSheetEl = $('paper-sheet');
const paperCanvas = $<HTMLCanvasElement>('paper-canvas');
const targetCanvasDesktop = $<HTMLCanvasElement>('target-canvas-desktop');
const targetCanvasMobile = $<HTMLCanvasElement>('target-canvas-mobile');
const playControlsWrapEl = $('play-controls-wrap');

const levelCrumbEl = $('level-crumb');
const chapterKickerEl = $('chapter-kicker');
const levelTitleEl = $('level-title');
const levelSubtitleEl = $('level-subtitle');
const teachingNoteEl = $('teaching-note');

const movesReadoutEl = $('moves-readout');
const movesTextEl = $('moves-text');
const parPillEl = $('par-pill');
const movesReadoutMobileEl = $('moves-readout-mobile');
const movesTextMobileEl = $('moves-text-mobile');
const parPillMobileEl = $('par-pill-mobile');

const btnUndo = $<HTMLButtonElement>('btn-undo');
const btnReset = $<HTMLButtonElement>('btn-reset');
const btnHint = $<HTMLButtonElement>('btn-hint');
const btnPreviewToggle = $<HTMLButtonElement>('btn-preview-toggle');
const previewToggleLabelEl = $('preview-toggle-label');
const btnNotesToggle = $<HTMLButtonElement>('btn-notes-toggle');
const notesCountBadgeEl = $('notes-count-badge');
const btnToolsMenu = $<HTMLButtonElement>('btn-tools-menu');
const toolsPopoverEl = $('tools-popover');
const btnLabelsToggle = $<HTMLButtonElement>('btn-labels-toggle');
const labelsMenuBadgeEl = $('labels-menu-badge');
const btnSoundToggle = $<HTMLButtonElement>('btn-sound-toggle');
const soundMenuBadgeEl = $('sound-menu-badge');
const btnGuide = $<HTMLButtonElement>('btn-guide');
const btnLevels = $<HTMLButtonElement>('btn-levels');
const btnPrevLevel = $<HTMLButtonElement>('btn-prev-level');
const btnNextLevelTop = $<HTMLButtonElement>('btn-next-level-top');

const hintBanner = $('hint-banner');
const hintStageBadge = $('hint-stage-badge');
const hintTextEl = $('hint-text');
const btnMoreHint = $<HTMLButtonElement>('btn-more-hint');
const btnCloseHint = $<HTMLButtonElement>('btn-close-hint');

const winBanner = $('win-banner');
const winBadge = $('win-badge');
const winHeadline = $('win-headline');
const winSubline = $('win-subline');
const btnReplayLevel = $<HTMLButtonElement>('btn-replay-level');
const btnNextLevel = $<HTMLButtonElement>('btn-next-level');

const opusTimelineHostEl = $('opus-timeline');
const cellInspectorEl = $('cell-inspector');
const ghostPinFloatEl = $('ghost-pin-float');
const ghostPinCopyEl = $('ghost-pin-copy');
const btnCommitPin = $<HTMLButtonElement>('btn-commit-pin');
const btnClearPin = $<HTMLButtonElement>('btn-clear-pin');

const pigmentBudgetEl = $('pigment-budget');
const pigmentBudgetMobileEl = $('pigment-budget-mobile');
const legendDeepNote = $('legend-deep-note');
const legendWaxNote = $('legend-wax-note');

const btnSelectTool = $<HTMLButtonElement>('btn-select-tool');
const btnGhostPin = $<HTMLButtonElement>('btn-ghost-pin');
const inkTrayEl = $('ink-tray');
const inkPanelHintEl = $('ink-panel-hint');
const washCardEl = document.querySelector<HTMLElement>('.wash-card')!;
const washPreviewStatusEl = $('wash-preview-status');
const waterSpeedStripEl = $('water-speed-strip');
const solventBlockEl = $('solvent-block');
const btnSolventWater = $<HTMLButtonElement>('btn-solvent-water');
const btnSolventEthanol = $<HTMLButtonElement>('btn-solvent-ethanol');
const dirPadEl = $('dir-pad');
const btnRunWash = $<HTMLButtonElement>('btn-run-wash');
const runWashLabelEl = $('run-wash-label');
const runWashSubEl = $('run-wash-sub');

// Notes Overlay Modal DOM
const notesModal = $('notes-modal');
const btnCloseNotes = $<HTMLButtonElement>('btn-close-notes');
const btnNoteScopeGlobal = $<HTMLButtonElement>('btn-note-scope-global');
const btnNoteScopeLevel = $<HTMLButtonElement>('btn-note-scope-level');
const notesChipsRowEl = $('notes-chips-row');
const notesFormEl = $<HTMLFormElement>('notes-form');
const noteInputEl = $<HTMLInputElement>('note-input');
const btnQuickRecord = $<HTMLButtonElement>('btn-quick-record');

// Campaign Map Modal DOM
const levelsModal = $('levels-modal');
const btnCloseLevels = $<HTMLButtonElement>('btn-close-levels');
const levelsScrollWrapEl = $('levels-scroll-wrap');
const levelsGridContainer = $('levels-grid-container');
const btnMapScrollMore = $<HTMLButtonElement>('btn-map-scroll-more');
const campaignProgressSummary = $('campaign-progress-summary');
const btnFreeplayToggle = $<HTMLButtonElement>('btn-freeplay-toggle');
const freeplayConfirmEl = $('freeplay-confirm');
const chkFreeplaySpoilers = $<HTMLInputElement>('chk-freeplay-spoilers');
const btnFreeplayConfirm = $<HTMLButtonElement>('btn-freeplay-confirm');
const btnFreeplayCancel = $<HTMLButtonElement>('btn-freeplay-cancel');

// Field Guide Modal DOM
const guideModal = $('guide-modal');
const btnCloseGuide = $<HTMLButtonElement>('btn-close-guide');
const guideProgressSummaryEl = $('guide-progress-summary');
const guideEntriesContainerEl = $('guide-entries-container');
const guideShortcutsRowEl = $('guide-shortcuts-row');
const guideSpoilersBarEl = $('guide-spoilers-bar');
const guideSpoilersIdleEl = $('guide-spoilers-idle');
const guideSpoilersCopyEl = $('guide-spoilers-copy');
const btnGuideSpoilersReveal = $<HTMLButtonElement>('btn-guide-spoilers-reveal');
const guideSpoilersConfirmEl = $('guide-spoilers-confirm');
const btnGuideSpoilersConfirm = $<HTMLButtonElement>('btn-guide-spoilers-confirm');
const btnGuideSpoilersCancel = $<HTMLButtonElement>('btn-guide-spoilers-cancel');
const guideSpoilersRevealedEl = $('guide-spoilers-revealed');
const btnGuideSpoilersHide = $<HTMLButtonElement>('btn-guide-spoilers-hide');

// ============================================================================
// APPLICATION STATE
// ============================================================================
const saveState = loadSave();
sound.enabled = saveState.soundEnabled;

interface ManagedWashAnimation extends ActiveWashAnimation {
  settled: boolean;
  arrivalTurn: number;
}

interface UndoSnapshot {
  program: ProgramState;
  playheadTurn: number;
}

interface BoardGesture {
  pointerId: number;
  pointerType: string;
  startClientX: number;
  startClientY: number;
  startTime: number;
  cell: { x: number; y: number };
  dropsAtCell: ProgramDrop[];
  kind: 'pending' | 'dragging-drop' | 'dragging-pin' | 'hold-expanded';
  dragDrop: ProgramDrop | null;
  lastValidCell: { x: number; y: number } | null;
  holdTimer: number | null;
}

const DRAG_THRESHOLD_PX = 8;
const HOLD_VISUAL_START_MS = 75;
const HOLD_TRIGGER_MS = 350;

let currentLevelIndex = 0;
let currentLevel: LevelDef = CAMPAIGN_LEVELS[0];
let program: ProgramState = createInitialProgram();
let dragPreviewProgram: ProgramState | null = null;
let washDragOriginProgram: ProgramState | null = null;
let undoStack: UndoSnapshot[] = [];
let board: BoardState = createBoardFromLevel(currentLevel);
let targetBoard: BoardState = createTargetBoard(
  currentLevel.width,
  currentLevel.height,
  currentLevel.target,
  currentLevel.wax
);

let selectedInk: InkId = 'K';
let selectToolActive = false;
let selectedSolvent: SolventId = 'water';
let selectedDir: Direction = 'E';

let selectedDropId: number | null = null;
/** Explicit playhead turn index in [0..program.washes.length]. The board ALWAYS renders this single moment. */
let playheadTurn = 0;
let playbackTargetTurn: number | null = null;
let playbackTimerId: number | null = null;

let hoveredDir: Direction | null = null;
let hoverCell: { x: number; y: number } | null = null;
let showFullLandingPreview = true;
let showLetterLabels = saveState.showLetterLabels;

// Non-committing zero-panel Ghost Pin & Overlay Lab Notes state
let ghostPinMode = false;
let ghostPin: GhostPin | null = null;
let noteSaveScope: 'global' | 'level' = 'global';

// Interactive gesture visuals
let boardGesture: BoardGesture | null = null;
let boardDragVisual: BoardDragVisual | null = null;
let holdPickerVisual: HoldPickerVisual | null = null;

let statusFlashText: string | null = null;
let statusFlashUntil = 0;

let levelHints: HintStage[] = [];
let revealedHintStage = 0;

// Derived solved state (NEVER latched across edits/turn stepping!)
let celebratedSignature: string | null = null;
let solvedPulseAt: number | null = null;
let lastUnlockedChapterNotice: number | null = null;

let activeAnimation: ManagedWashAnimation | null = null;
let ripples: DotRipple[] = [];
let rafId: number | null = null;

// ============================================================================
// PLAYHEAD & ANIMATED WASH PLAYBACK ENGINE
// ============================================================================
function cancelPlayback(): void {
  playbackTargetTurn = null;
  if (playbackTimerId !== null) {
    window.clearTimeout(playbackTimerId);
    playbackTimerId = null;
  }
}

function isPlaybackActive(): boolean {
  return isWashSweeping() || playbackTargetTurn !== null || playbackTimerId !== null;
}

function clampPlayhead(): void {
  playheadTurn = Math.max(0, Math.min(program.washes.length, playheadTurn));
}

function triggerArrivalDropRipples(turnIndex: number): void {
  const arriving = program.drops.filter((d) => d.turn === turnIndex);
  if (arriving.length === 0) return;
  const now = performance.now();
  for (const d of arriving) {
    ripples.push({
      x: d.x,
      y: d.y,
      color: INK_META[d.ink].swatchColor,
      startTime: now,
      durationMs: 360,
    });
  }
  sound.playDot(false);
}

/**
 * Animate the wash at `washIndex` sweeping from `turn = washIndex` to `turn = washIndex + 1`.
 */
function launchWashStepAnimation(washIndex: number): void {
  if (washIndex < 0 || washIndex >= program.washes.length) {
    cancelPlayback();
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
    return;
  }

  const w = program.washes[washIndex];
  const runAction: RunAction = { type: 'run', solvent: w.solvent, dir: w.dir };
  const preBoard = deriveBoardAtTurn(currentLevel, program, washIndex);
  const result = simulateWash(preBoard, runAction);
  const postTurnBoard = deriveBoardAtTurn(currentLevel, program, washIndex + 1);
  const hasDeepResult = result.nextBoard.cells.some((c) => c.B >= 2 || c.P >= 2 || c.Y >= 2);

  board = preBoard;
  sound.playWash(runAction.solvent === 'ethanol', result.hitAnyWax, hasDeepResult);

  activeAnimation = {
    run: runAction,
    motions: result.motions,
    nextBoard: result.nextBoard,
    postTurnBoard,
    startTime: performance.now(),
    sweepDurationMs: 400,
    fadeDurationMs: 190,
    settled: false,
    arrivalTurn: washIndex + 1,
  };

  syncDynamicUI();
  scheduleRender();
}

function setPlayheadTo(targetTurn: number): void {
  const clamped = Math.max(0, Math.min(program.washes.length, targetTurn));
  cancelPlayback();
  activeAnimation = null;

  if (clamped === playheadTurn) {
    timelineView.scrollToTurn(playheadTurn);
    return;
  }

  if (clamped < playheadTurn) {
    // Rewind immediately to earlier moment
    playheadTurn = clamped;
    sound.playTick(500);
    syncDerivedBoard();
    evaluateProgramSolve(false);
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
    return;
  }

  // Advancing forward across wash(es): animate each wash smear sequentially!
  playbackTargetTurn = clamped;
  launchWashStepAnimation(playheadTurn);
}

function stepBackPlayhead(): void {
  if (isWashSweeping()) return;
  if (playheadTurn <= 0) return;
  setPlayheadTo(playheadTurn - 1);
}

function stepForwardOneWash(): void {
  if (isWashSweeping()) return;
  if (playheadTurn >= program.washes.length) return;
  setPlayheadTo(playheadTurn + 1);
}

function playAllRemainingWashes(): void {
  if (isWashSweeping()) return;
  if (playheadTurn >= program.washes.length) return;
  setPlayheadTo(program.washes.length);
}

function replayFromStart(): void {
  if (isWashSweeping()) return;
  if (program.washes.length === 0) return;
  cancelPlayback();
  activeAnimation = null;
  playheadTurn = 0;
  syncDerivedBoard();
  evaluateProgramSolve(false);
  timelineView.scrollToTurn(0);
  scheduleRender();
  playbackTargetTurn = program.washes.length;
  playbackTimerId = window.setTimeout(() => {
    playbackTimerId = null;
    if (playbackTargetTurn !== null && playheadTurn < playbackTargetTurn) {
      launchWashStepAnimation(playheadTurn);
    }
  }, 180);
}

// ============================================================================
// OPUS MAGNUM TIMELINE VIEW WIRING
// ============================================================================
const timelineView = new OpusTimelineView(opusTimelineHostEl, {
  onSelectDrop: (dropId) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    selectedDropId = dropId;
    syncDynamicUI();
    if (dropId !== null) {
      timelineView.scrollToDrop(dropId);
    }
    scheduleRender();
  },
  onDeleteDrop: (dropId) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const target = program.drops.find((d) => d.id === dropId);
    if (!target) return;
    pushUndoSnapshot();
    const res = deleteDrop(program, dropId);
    if (!res.removed) {
      undoStack.pop();
      return;
    }
    program = res.next;
    if (selectedDropId === dropId) selectedDropId = null;
    // If deleting a past drop, rewind playhead to that drop's moment so downstream washes wait to run
    if (target.turn < playheadTurn) {
      playheadTurn = target.turn;
    }
    clampPlayhead();
    sound.playUndo();
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
  },
  onChangeDropInk: (dropId, newInk) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const target = program.drops.find((d) => d.id === dropId);
    if (!target) return;
    const check = changeDropInk(program, dropId, newInk);
    if (check.rejectedReason === 'same-ink-same-cell') {
      flashStatus(`${INK_META[newInk].name} is already placed in that cell.`);
      return;
    }
    if (!check.changed) return;
    pushUndoSnapshot();
    program = check.next;
    if (target.turn < playheadTurn) {
      playheadTurn = target.turn;
    }
    sound.playDot(false);
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
  },
  onDragTurnStart: (dropId) => {
    cancelPlayback();
    activeAnimation = null;
    selectedDropId = dropId;
    const target = program.drops.find((d) => d.id === dropId);
    // If retiming a drop from before the playhead, position playhead at its moment (never spoil future washes!)
    if (target && target.turn < playheadTurn) {
      playheadTurn = target.turn;
    }
    dragPreviewProgram = cloneProgram(program);
    syncDerivedBoard();
    scheduleRender();
  },
  onDragTurnPreview: (dropId, targetTurn) => {
    const base = dragPreviewProgram ?? program;
    const res = moveDropTurn(base, dropId, targetTurn);
    if (res.changed) {
      dragPreviewProgram = res.next;
      if (targetTurn < playheadTurn) {
        playheadTurn = targetTurn;
      }
      sound.playTick(560 + targetTurn * 55);
      syncDerivedBoard();
      scheduleRender();
    }
  },
  onDragTurnCommit: (dropId, originalTurn, targetTurn) => {
    dragPreviewProgram = null;
    if (targetTurn !== originalTurn) {
      const res = moveDropTurn(program, dropId, targetTurn);
      if (res.changed) {
        pushUndoSnapshot();
        program = res.next;
        const earliest = Math.min(originalTurn, targetTurn);
        if (earliest < playheadTurn) {
          playheadTurn = earliest;
        }
        const d = program.drops.find((x) => x.id === dropId);
        if (d) {
          flashStatus(
            `Shifted ${INK_META[d.ink].shortName} ${formatCoord(d.x, d.y)} to T${targetTurn + 1}`
          );
        }
      }
    }
    clampPlayhead();
    syncDerivedBoard();
    evaluateProgramSolve(true);
    timelineView.scrollToDrop(dropId);
    scheduleRender();
  },
  onClickTurnSlot: (dropId, targetTurn) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const target = program.drops.find((d) => d.id === dropId);
    if (!target) return;
    const res = moveDropTurn(program, dropId, targetTurn);
    if (!res.changed) return;
    pushUndoSnapshot();
    program = res.next;
    selectedDropId = dropId;
    const earliest = Math.min(target.turn, targetTurn);
    if (earliest < playheadTurn) {
      playheadTurn = earliest;
    }
    sound.playTick(560 + targetTurn * 55);
    syncDerivedBoard();
    evaluateProgramSolve(true);
    timelineView.scrollToDrop(dropId);
    scheduleRender();
  },
  onDragWashStart: (washIndex) => {
    cancelPlayback();
    activeAnimation = null;
    washDragOriginProgram = cloneProgram(program);
    // Position playhead at or before this wash cut so drops crossing the cut update live without spoiling downstream washes
    if (playheadTurn > washIndex) {
      playheadTurn = washIndex;
    }
    dragPreviewProgram = cloneProgram(program);
    syncDerivedBoard();
    scheduleRender();
  },
  onDragWashPreview: (washIndex, delta) => {
    const origin = washDragOriginProgram ?? program;
    if (delta === 0) {
      dragPreviewProgram = cloneProgram(origin);
    } else {
      const res = shiftWashGate(origin, washIndex, delta);
      dragPreviewProgram = res.next;
    }
    sound.playTick(delta === 0 ? 580 : delta === 1 ? 660 : 520);
    syncDerivedBoard();
    scheduleRender();
  },
  onDragWashCommit: (washIndex, delta) => {
    dragPreviewProgram = null;
    washDragOriginProgram = null;
    if (delta !== 0) {
      const res = shiftWashGate(program, washIndex, delta);
      if (res.changed) {
        pushUndoSnapshot();
        program = res.next;
        if (playheadTurn > washIndex) {
          playheadTurn = washIndex;
        }
        const w = program.washes[washIndex];
        const wLabel = w ? `${SOLVENT_META[w.solvent].formula}${DIR_META[w.dir].arrow}` : `W${washIndex + 1}`;
        const n = res.movedDropIds.length;
        flashStatus(
          `Moved ${n} ${n === 1 ? 'drop' : 'drops'} ${delta === 1 ? 'before' : 'after'} ${wLabel}`
        );
      } else {
        const emptyTurnNum = delta === 1 ? washIndex + 2 : washIndex + 1;
        flashStatus(`T${emptyTurnNum} is already empty — no drops to regroup.`, 1600);
      }
    }
    clampPlayhead();
    syncDerivedBoard();
    evaluateProgramSolve(true);
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
  },
  onSetPlayhead: (turn) => {
    if (isWashSweeping()) return;
    setPlayheadTo(turn);
  },
  onStepBack: stepBackPlayhead,
  onStepForward: stepForwardOneWash,
  onPlayAll: playAllRemainingWashes,
  onReplayFromStart: replayFromStart,
  onUpdateWash: (washId, patch) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const wIdx = program.washes.findIndex((w) => w.id === washId);
    const res = updateWash(program, washId, patch);
    if (!res.changed) return;
    pushUndoSnapshot();
    program = res.next;
    if (wIdx >= 0 && playheadTurn > wIdx) {
      playheadTurn = wIdx;
    }
    sound.playTick(680);
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
  },
  onSwapWashes: (indexA, indexB) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const res = swapWashes(program, indexA, indexB);
    if (!res.changed) return;
    pushUndoSnapshot();
    program = res.next;
    const earliest = Math.min(indexA, indexB);
    if (playheadTurn > earliest) {
      playheadTurn = earliest;
    }
    sound.playTick(680);
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
  },
  onDeleteWash: (washId) => {
    if (isWashSweeping()) return;
    cancelPlayback();
    const wIdx = program.washes.findIndex((w) => w.id === washId);
    const res = deleteWash(program, washId);
    if (!res.removed) return;
    pushUndoSnapshot();
    program = res.next;
    if (wIdx >= 0 && playheadTurn > wIdx) {
      playheadTurn = wIdx;
    }
    clampPlayhead();
    sound.playUndo();
    syncDerivedBoard();
    evaluateProgramSolve(true);
    scheduleRender();
  },
});

// ============================================================================
// PURE PROGRAM & SOLVE DERIVATION
// ============================================================================
function getEffectiveProgram(): ProgramState {
  return dragPreviewProgram ?? program;
}

function getActiveTurn(): number {
  const p = getEffectiveProgram();
  return Math.max(0, Math.min(p.washes.length, playheadTurn));
}

function syncDerivedBoard(): void {
  const p = getEffectiveProgram();
  const t = Math.max(0, Math.min(p.washes.length, playheadTurn));
  board = deriveBoardAtTurn(currentLevel, p, t);
}

/**
 * Pure programme-derived solved check: true ONLY when the playhead has reached the end
 * of the programme and the rendered board matches the level target (not mid-drag, not
 * mid-playback, and never spoiling an earlier turn!).
 */
function isDisplayedSolved(): boolean {
  if (dragPreviewProgram !== null) return false;
  if (playbackTargetTurn !== null) return false;
  if (getProgramMoveCount(program) === 0) return false;
  if (playheadTurn !== program.washes.length) return false;
  return isLevelSolved(board, currentLevel);
}

function isWashSweeping(): boolean {
  return activeAnimation !== null && !activeAnimation.settled;
}

function getProgramSignature(p: ProgramState): string {
  return JSON.stringify(programToActions(p, p.washes.length));
}

function getEffectivePreviewRun(): RunAction {
  return {
    type: 'run',
    solvent: selectedSolvent,
    dir: hoveredDir ?? selectedDir,
  };
}

function boardHasAnyPigment(b: BoardState): boolean {
  for (let i = 0; i < b.cells.length; i++) {
    if (cellTotal(b.cells[i]) > 0) return true;
  }
  return false;
}

function flashStatus(msg: string, durationMs = 2400): void {
  statusFlashText = msg;
  statusFlashUntil = performance.now() + durationMs;
  updateCellInspector();
}

function computeGhostWashResult(pin: GhostPin, run: RunAction) {
  if (isPreviewLockedOff(currentLevel)) return null;
  const singleBoard = createEmptyBoard(currentLevel.width, currentLevel.height, currentLevel.wax);
  const withDrop = applyDot(singleBoard, pin.ink, pin.x, pin.y);
  return simulateWash(withDrop, run);
}

function describeGhostPin(pin: GhostPin, run: RunAction): string {
  const im = INK_META[pin.ink];
  const sm = SOLVENT_META[run.solvent];
  const dm = DIR_META[run.dir];
  const origin = formatCoord(pin.x, pin.y);
  const washRes = computeGhostWashResult(pin, run);
  if (!washRes) {
    return `${im.shortName} ${origin}`;
  }
  const dests = sm.order
    .map((p) => washRes.motions.find((m) => m.pigment === p))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => `${PIGMENT_META[m.pigment].symbol}${formatCoord(m.toX, m.toY)}`)
    .join(' ');
  return `${im.shortName} ${origin} ${dm.arrow} ${dests}`;
}

function scheduleRender(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(renderFrame);
}

function renderFrame(now: number): void {
  rafId = null;
  let needsMoreFrames = false;

  if (activeAnimation) {
    const elapsed = now - activeAnimation.startTime;
    const totalDur = activeAnimation.sweepDurationMs + activeAnimation.fadeDurationMs;

    if (!activeAnimation.settled && elapsed >= activeAnimation.sweepDurationMs) {
      activeAnimation.settled = true;
      playheadTurn = Math.max(0, Math.min(program.washes.length, activeAnimation.arrivalTurn));
      syncDerivedBoard();
      triggerArrivalDropRipples(playheadTurn);
      timelineView.scrollToTurn(playheadTurn);

      if (playbackTargetTurn !== null && playheadTurn < playbackTargetTurn) {
        syncDynamicUI();
      } else {
        playbackTargetTurn = null;
        evaluateProgramSolve(true);
      }
    }

    if (elapsed >= totalDur) {
      const continuePlayback =
        playbackTargetTurn !== null && playheadTurn < playbackTargetTurn;
      activeAnimation = null;
      syncDerivedBoard();
      syncDynamicUI();

      if (continuePlayback) {
        playbackTimerId = window.setTimeout(() => {
          playbackTimerId = null;
          if (playbackTargetTurn !== null && playheadTurn < playbackTargetTurn) {
            launchWashStepAnimation(playheadTurn);
          }
        }, 110);
      }
    } else {
      needsMoreFrames = true;
    }
  }

  if (ripples.length > 0) {
    ripples = ripples.filter((r) => now - r.startTime < r.durationMs);
    if (ripples.length > 0) needsMoreFrames = true;
  }

  if (solvedPulseAt !== null) {
    if (now - solvedPulseAt < 920) {
      needsMoreFrames = true;
    } else {
      solvedPulseAt = null;
    }
  }

  // Smooth press-and-hold charging ring (75..350ms) and expand animation (135ms)
  if (boardGesture && boardGesture.kind === 'pending' && boardGesture.holdTimer !== null) {
    const heldMs = now - boardGesture.startTime;
    if (heldMs >= HOLD_VISUAL_START_MS) {
      const chargeProgress = Math.min(
        1,
        (heldMs - HOLD_VISUAL_START_MS) / (HOLD_TRIGGER_MS - HOLD_VISUAL_START_MS)
      );
      holdPickerVisual = {
        cellX: boardGesture.cell.x,
        cellY: boardGesture.cell.y,
        phase: 'charging',
        chargeProgress,
        expandedAt: 0,
        drops: boardGesture.dropsAtCell,
        hoveredInk: null,
        hoveringCancel: true,
        pointerDx: 0,
        pointerDy: 0,
      };
    }
    needsMoreFrames = true;
  } else if (holdPickerVisual && holdPickerVisual.phase === 'expanded') {
    if (now - holdPickerVisual.expandedAt < 160) {
      needsMoreFrames = true;
    }
  }

  if (statusFlashText && now >= statusFlashUntil) {
    statusFlashText = null;
    updateCellInspector();
  }

  const effProg = getEffectiveProgram();
  const activeTurn = getActiveTurn();
  const solved = isDisplayedSolved();
  const sweeping = isWashSweeping();
  const lockedOff = isPreviewLockedOff(currentLevel);
  const effectivePreviewOn = !lockedOff && showFullLandingPreview;

  // Strictly one-step preview for the playhead's CURRENT moment ONLY
  const fallbackAimed = !activeAnimation && !solved ? getEffectivePreviewRun() : null;
  const oneStep =
    !activeAnimation && !solved
      ? computeOneStepPreview(currentLevel, effProg, activeTurn, fallbackAimed)
      : { run: null, result: null };
  const previewRun = oneStep.run;
  const previewResult = effectivePreviewOn ? oneStep.result : null;
  const hasPigment = boardHasAnyPigment(board);

  const ghostWashResult =
    !activeAnimation && !solved && ghostPin && previewRun
      ? computeGhostWashResult(ghostPin, previewRun)
      : null;

  // Highlight hovered quadrant's drop while hold-picker is expanded
  let highlightDropId: number | null = selectedDropId;
  if (holdPickerVisual?.phase === 'expanded' && holdPickerVisual.hoveredInk) {
    const hoveredDrop = holdPickerVisual.drops.find(
      (d) => d.ink === holdPickerVisual!.hoveredInk
    );
    if (hoveredDrop) highlightDropId = hoveredDrop.id;
  }

  const hasQueuedWashes = activeTurn < effProg.washes.length;
  const showEdgeIndicator =
    !activeAnimation &&
    !solved &&
    !sweeping &&
    previewRun !== null &&
    (hasPigment || hasQueuedWashes || hoveredDir !== null || ghostPin !== null);

  renderPaperCanvas(paperCanvas, {
    board,
    targetBoard,
    playheadTurn: activeTurn,
    hoverCell: solved ? null : hoverCell,
    selectedInk,
    selectToolActive,
    previewRun,
    previewResult,
    showFullLandingPreview: effectivePreviewOn,
    showEdgeIndicator,
    showLetterLabels,
    animation: activeAnimation,
    ripples,
    now,
    solvedPulseAt,
    isSolved: solved,
    programDrops: effProg.drops,
    selectedDropId: highlightDropId,
    boardDrag: boardDragVisual,
    holdPicker: holdPickerVisual,
    ghostPin: solved ? null : ghostPin,
    ghostWashResult,
    ghostPinMode,
    isInspectingEarlierTurn: hasQueuedWashes,
  });

  if (needsMoreFrames) {
    scheduleRender();
  }
}

function renderTargetPanels(): void {
  renderTargetMiniCanvas(targetCanvasDesktop, targetBoard, showLetterLabels);
  renderTargetMiniCanvas(targetCanvasMobile, targetBoard, showLetterLabels);
}

// ============================================================================
// LEVEL LIFECYCLE & NAVIGATION
// ============================================================================
function resolveInitialLevelIndex(): number {
  const params = new URLSearchParams(window.location.search);
  const queryId = params.get('level');
  if (queryId) {
    const byId = CAMPAIGN_LEVELS.findIndex((l) => l.id === queryId || String(l.index) === queryId);
    if (byId >= 0 && isLevelUnlocked(saveState, CAMPAIGN_LEVELS[byId])) {
      return byId;
    }
  }
  const savedIdx = CAMPAIGN_LEVELS.findIndex((l) => l.id === saveState.lastLevelId);
  if (savedIdx >= 0 && isLevelUnlocked(saveState, CAMPAIGN_LEVELS[savedIdx])) {
    return savedIdx;
  }
  return 0;
}

function findNextPlayableLevelIndex(): number | null {
  if (currentLevelIndex < CAMPAIGN_LEVELS.length - 1) {
    const nextLvl = CAMPAIGN_LEVELS[currentLevelIndex + 1];
    if (isLevelUnlocked(saveState, nextLvl)) {
      return currentLevelIndex + 1;
    }
    const sameChapterUnsolved = getChapterLevels(currentLevel.chapter).find(
      (l) => l.id !== currentLevel.id && !saveState.levels[l.id]?.completed
    );
    if (sameChapterUnsolved) {
      return sameChapterUnsolved.index - 1;
    }
  }
  return null;
}

function clearActiveBoardGesture(): void {
  if (boardGesture?.holdTimer !== null && boardGesture?.holdTimer !== undefined) {
    window.clearTimeout(boardGesture.holdTimer);
  }
  boardGesture = null;
  boardDragVisual = null;
  holdPickerVisual = null;
  dragPreviewProgram = null;
  washDragOriginProgram = null;
}

function loadLevel(index: number, updateUrl = false): void {
  const clamped = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, index));
  const candidate = CAMPAIGN_LEVELS[clamped];
  if (!isLevelUnlocked(saveState, candidate)) return;

  currentLevelIndex = clamped;
  currentLevel = candidate;

  saveState.lastLevelId = currentLevel.id;
  writeSave(saveState);

  if (updateUrl && typeof history !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('level', currentLevel.id);
    history.replaceState(null, '', url.toString());
  }

  cancelPlayback();
  clearActiveBoardGesture();
  timelineView.closePopovers();
  program = createInitialProgram();
  undoStack = [];
  selectedDropId = null;
  playheadTurn = 0;
  syncDerivedBoard();
  targetBoard = createTargetBoard(
    currentLevel.width,
    currentLevel.height,
    currentLevel.target,
    currentLevel.wax
  );
  activeAnimation = null;
  ripples = [];
  celebratedSignature = null;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  hoverCell = null;
  hoveredDir = null;
  ghostPinMode = false;
  ghostPin = null;
  selectToolActive = false;
  statusFlashText = null;

  if (!currentLevel.inks.includes(selectedInk)) {
    selectedInk = currentLevel.inks[0];
  }
  if (!currentLevel.solvents.includes(selectedSolvent)) {
    selectedSolvent = currentLevel.solvents[0];
  }
  if (!currentLevel.directions.includes(selectedDir)) {
    selectedDir = currentLevel.directions[0];
  }

  showFullLandingPreview = isPreviewLockedOff(currentLevel) ? false : currentLevel.previewByDefault;
  levelHints = buildProgressiveHints(currentLevel);
  revealedHintStage = 0;

  closeToolsPopover();
  syncAllUI();
  renderTargetPanels();
  scheduleRender();
}

function pushUndoSnapshot(): void {
  undoStack.push({ program: cloneProgram(program), playheadTurn });
}

function resetLevel(): void {
  if (isWashSweeping()) return;
  if (getProgramMoveCount(program) === 0 && !ghostPin) return;
  sound.playUndo();

  cancelPlayback();
  clearActiveBoardGesture();
  timelineView.closePopovers();
  activeAnimation = null;
  program = createInitialProgram();
  undoStack = [];
  selectedDropId = null;
  playheadTurn = 0;
  selectedInk = currentLevel.inks[0];
  selectToolActive = false;
  selectedSolvent = currentLevel.solvents[0];
  selectedDir = currentLevel.directions[0];
  ghostPin = null;
  ghostPinMode = false;
  hoverCell = null;
  hoveredDir = null;
  celebratedSignature = null;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  ripples = [];
  statusFlashText = null;
  winBanner.classList.add('hidden');

  syncDerivedBoard();
  syncDynamicUI();
  scheduleRender();
}

function undoMove(): void {
  if (isWashSweeping()) return;
  const prev = undoStack.pop();
  if (!prev) return;
  sound.playUndo();
  cancelPlayback();
  clearActiveBoardGesture();
  timelineView.closePopovers();
  activeAnimation = null;
  program = prev.program;
  playheadTurn = prev.playheadTurn;
  if (selectedDropId !== null && !program.drops.some((d) => d.id === selectedDropId)) {
    selectedDropId = null;
  }
  clampPlayhead();
  syncDerivedBoard();
  evaluateProgramSolve(false);
  timelineView.scrollToTurn(playheadTurn);
  scheduleRender();
}

// ============================================================================
// CORE GAME ACTIONS (PLACE DROP / RUN WASH / SOLVE CHECK)
// ============================================================================
function placeNewDrop(ink: InkId, x: number, y: number): boolean {
  if (isWashSweeping()) return false;
  if (board.wax[y * board.width + x]) return false;

  cancelPlayback();
  const targetTurn = getActiveTurn();
  const prevCell = board.cells[y * board.width + x];
  const res = addDrop(program, ink, x, y, targetTurn);

  if (res.rejectedReason === 'same-ink-same-cell' || !res.drop) {
    flashStatus(`${INK_META[ink].name} is already on ${formatCoord(x, y)}.`);
    return false;
  }

  activeAnimation = null;
  pushUndoSnapshot();
  program = res.next;
  syncDerivedBoard();

  const nextCell = board.cells[y * board.width + x];
  const createdDeep =
    (nextCell.B >= 2 && prevCell.B < 2) ||
    (nextCell.P >= 2 && prevCell.P < 2) ||
    (nextCell.Y >= 2 && prevCell.Y < 2);

  sound.playDot(createdDeep);
  ripples.push({
    x,
    y,
    color: INK_META[ink].swatchColor,
    startTime: performance.now(),
    durationMs: 360,
  });

  evaluateProgramSolve(true);
  // Auto-scroll timeline to reveal the newly added drop row & turn column
  timelineView.scrollToDrop(res.drop.id);
  scheduleRender();
  return true;
}

function performWash(dirOverride?: Direction): void {
  if (isWashSweeping() || isDisplayedSolved()) return;
  const dir = dirOverride ?? selectedDir;
  if (!currentLevel.directions.includes(dir)) return;
  selectedDir = dir;

  if (!boardHasAnyPigment(board)) {
    flashStatus('Place at least one drop of ink on the paper before running solvent.');
    return;
  }

  cancelPlayback();
  const runAction: RunAction = {
    type: 'run',
    solvent: selectedSolvent,
    dir,
  };

  timelineView.closePopovers();
  const afterTurn = getActiveTurn();
  const wasInsertingMidProgram = afterTurn < program.washes.length;

  pushUndoSnapshot();
  const added = addWash(program, runAction.solvent, runAction.dir, afterTurn);
  program = added.next;

  if (wasInsertingMidProgram) {
    flashStatus(
      `Inserted ${SOLVENT_META[runAction.solvent].formula}${DIR_META[runAction.dir].arrow} after T${
        afterTurn + 1
      }`
    );
  }

  // Always animate the wash sweep and advance playhead to the newly created turn!
  launchWashStepAnimation(afterTurn);
  timelineView.scrollToTurn(afterTurn + 1);
}

/**
 * Derive solved UI strictly from the current programme & displayed board at the end turn.
 * Editing or rewinding to an earlier turn immediately unsolves and restores controls.
 */
function evaluateProgramSolve(allowFanfare: boolean): void {
  const solved = isDisplayedSolved();

  if (solved) {
    const sig = getProgramSignature(program);
    const isFreshSolve = sig !== celebratedSignature;
    const moves = getProgramMoveCount(program);
    const par = currentLevel.canonicalSolution.length;

    if (isFreshSolve) {
      const prevNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      recordCompletion(saveState, currentLevel.id, moves);
      syncLevelTitleChrome();
      const newNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      lastUnlockedChapterNotice =
        newNaturalChapter > prevNaturalChapter ? newNaturalChapter : null;
      celebratedSignature = sig;

      if (allowFanfare) {
        selectedDropId = null;
        solvedPulseAt = performance.now();
        sound.playWin();
      }
    }

    hoverCell = null;
    hoveredDir = null;
    ghostPinMode = false;
    ghostPin = null;
    hintBanner.classList.add('hidden');

    populateWinBanner(moves, par);
    winBanner.classList.remove('hidden');
  } else {
    winBanner.classList.add('hidden');
    if (playheadTurn === program.washes.length) {
      celebratedSignature = null;
    }
  }

  syncDynamicUI();
}

function populateWinBanner(moves: number, par: number): void {
  const totalSolved = getTotalSolvedCount(saveState);
  const campaignDone = isCampaignComplete(saveState);

  winHeadline.textContent = `Solved in ${moves} ${moves === 1 ? 'move' : 'moves'}`;

  const unlockSuffix = lastUnlockedChapterNotice
    ? ` · Ch.${lastUnlockedChapterNotice} unlocked`
    : campaignDone
      ? ` · All ${CAMPAIGN_LEVELS.length} sheets matched`
      : '';

  if (moves <= par) {
    winBadge.textContent = 'Optimal ★';
    winSubline.textContent = `Par ${par} ★ · Optimal match${unlockSuffix}`;
  } else {
    winBadge.textContent = 'Sheet Matched';
    const over = moves - par;
    winSubline.textContent = `Par ${par} · Trim ${over} ${over === 1 ? 'move' : 'moves'} for optimal${unlockSuffix}`;
  }

  const isLast = currentLevelIndex === CAMPAIGN_LEVELS.length - 1;
  const nextIdx = findNextPlayableLevelIndex();
  if (campaignDone) {
    btnNextLevel.textContent = 'Campaign Complete ★';
  } else if (isLast) {
    btnNextLevel.textContent = `Open Map (${totalSolved}/${CAMPAIGN_LEVELS.length})`;
  } else if (nextIdx !== null && nextIdx === currentLevelIndex + 1) {
    btnNextLevel.textContent = 'Next Level →';
  } else if (nextIdx !== null) {
    btnNextLevel.textContent = `Continue Ch.${currentLevel.chapter} →`;
  } else {
    btnNextLevel.textContent = 'Open Map';
  }
}

// ============================================================================
// UI RENDERING & SYNC
// ============================================================================
function buildBottleSVG(color: string, active: boolean): string {
  return `
    <svg class="bottle-svg" viewBox="0 0 32 40" fill="none" aria-hidden="true">
      <rect x="11" y="2" width="10" height="5" rx="1.5" fill="${active ? '#25201B' : '#6A6053'}" />
      <path d="M12 7h8v4.5l5.5 6.5a4 4 0 0 1 1 2.6V33a4 4 0 0 1-4 4H9.5a4 4 0 0 1-4-4V20.6a4 4 0 0 1 1-2.6L12 11.5V7Z" fill="#FAF7F0" stroke="${active ? '#25201B' : '#8C806E'}" stroke-width="1.6"/>
      <path d="M7.3 21.5h17.4V33a2.4 2.4 0 0 1-2.4 2.4H9.7A2.4 2.4 0 0 1 7.3 33V21.5Z" fill="${color}" />
      <ellipse cx="16" cy="21.5" rx="8.7" ry="1.8" fill="${color}" opacity="0.82"/>
      <path d="M10.5 23.5v8.5" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" opacity="0.34"/>
    </svg>
  `;
}

function renderInkTray(): void {
  inkTrayEl.innerHTML = '';
  inkTrayEl.classList.toggle('single-ink', currentLevel.inks.length === 1);
  btnSelectTool.classList.toggle('hidden', currentLevel.inks.length <= 1);

  const solventOrder = SOLVENT_META[selectedSolvent].order;
  const disabled = isDisplayedSolved() || isWashSweeping();

  btnSelectTool.disabled = disabled;
  btnSelectTool.setAttribute('aria-pressed', String(selectToolActive && !ghostPinMode));

  btnGhostPin.disabled = disabled;
  btnGhostPin.setAttribute('aria-pressed', String(ghostPinMode || ghostPin !== null));

  for (const inkId of currentLevel.inks) {
    const meta = INK_META[inkId];
    const isActive = inkId === selectedInk && !selectToolActive && !ghostPinMode;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `btn-ink-${inkId}`;
    btn.className = `ink-bottle-btn${isActive ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    btn.disabled = disabled;

    const orderedPigments = solventOrder.filter((p) => meta.pigments.includes(p));
    const pipsHtml = orderedPigments
      .map((p) => {
        const pm = PIGMENT_META[p];
        const label = showLetterLabels ? `${pm.symbol}${p}` : pm.symbol;
        return `<span class="recipe-pip pip-${p}" title="${pm.name}">${label}</span>`;
      })
      .join('');

    btn.innerHTML = `
      ${buildBottleSVG(meta.bottleColor, isActive)}
      <div class="bottle-info">
        <div class="bottle-top-row">
          <span class="bottle-name-wrap">
            <span class="bottle-swatch-dot" style="background:${meta.bottleColor}" aria-hidden="true"></span>
            <span class="bottle-name">${meta.name}</span>
          </span>
          <span class="bottle-key">${meta.keyHint}</span>
        </div>
        <div class="bottle-recipe">${pipsHtml}</div>
      </div>
    `;

    btn.addEventListener('click', () => {
      if (isDisplayedSolved() || isWashSweeping()) return;
      selectedInk = inkId;
      selectToolActive = false;
      selectedDropId = null; // Clear drop selection so tapping an occupied cell stacks this freshly chosen ink cleanly!
      if (ghostPin) {
        ghostPin = { ...ghostPin, ink: inkId };
      }
      syncDynamicUI();
      scheduleRender();
    });

    inkTrayEl.appendChild(btn);
  }
}

function renderPigmentBudget(): void {
  const totals = targetPigmentTotals(currentLevel.target);
  const items = PIGMENTS.filter((p) => totals[p] > 0)
    .map(
      (p) =>
        `<span class="budget-pip glyph-${p.toLowerCase()}" title="${PIGMENT_META[p].name} total in target">${PIGMENT_META[p].symbol}${totals[p]}</span>`
    )
    .join('');
  pigmentBudgetEl.innerHTML = items;
  pigmentBudgetMobileEl.innerHTML = items;
}

function renderGhostPinFloat(): void {
  if (isDisplayedSolved() || !ghostPin) {
    ghostPinFloatEl.classList.add('hidden');
    return;
  }
  ghostPinFloatEl.classList.remove('hidden');
  ghostPinCopyEl.textContent = `Pin: ${describeGhostPin(ghostPin, getEffectivePreviewRun())}`;
}

function describeCellState(c: CellState): string {
  const parts: string[] = [];
  for (const p of PIGMENTS) {
    if (c[p] === 1) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name}`);
    else if (c[p] >= 2) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name} ×${c[p]}`);
  }
  return parts.length > 0 ? parts.join(' + ') : 'Empty';
}

function updateCellInspector(): void {
  if (boardDragVisual) {
    const im = INK_META[boardDragVisual.ink];
    const dest = formatCoord(boardDragVisual.toX, boardDragVisual.toY);
    cellInspectorEl.textContent = boardDragVisual.blocked
      ? `Blocked: cannot place ${im.shortName} at ${dest}`
      : `Moving ${im.name} → ${dest}`;
    cellInspectorEl.classList.remove('hidden');
    return;
  }

  if (statusFlashText && performance.now() < statusFlashUntil) {
    cellInspectorEl.textContent = statusFlashText;
    cellInspectorEl.classList.remove('hidden');
    return;
  }

  if (!hoverCell) {
    cellInspectorEl.classList.add('hidden');
    return;
  }

  cellInspectorEl.classList.remove('hidden');
  const { x, y } = hoverCell;
  const idx = y * board.width + x;
  const coord = formatCoord(x, y);

  if (board.wax[idx]) {
    cellInspectorEl.textContent = `${coord} · Wax barrier — pigments stop dead`;
    return;
  }

  const live = board.cells[idx];
  const target = targetBoard.cells[idx];
  const hasTarget = cellTotal(target) > 0;
  const isMatch = hasTarget && cellsEqual(live, target);
  const activeTurn = getActiveTurn();
  const drops = getDropsAtCell(program, x, y);
  const dropPrefix =
    drops.length > 0
      ? `Drops: ${drops
          .map((d) => {
            const phase =
              d.turn === activeTurn ? 'now' : d.turn < activeTurn ? 'past' : 'next';
            return `${INK_META[d.ink].shortName}(T${d.turn + 1} ${phase})`;
          })
          .join('+')} · `
      : '';

  if (isDisplayedSolved()) {
    cellInspectorEl.textContent = `${coord} · ${dropPrefix}Matched: ${describeCellState(live)}`;
  } else if (hasTarget) {
    cellInspectorEl.textContent = `${coord} · ${dropPrefix}Paper: ${describeCellState(live)} · Target: ${describeCellState(target)}${isMatch ? ' ✓' : ''}`;
  } else {
    cellInspectorEl.textContent = `${coord} · ${dropPrefix}${describeCellState(live)}`;
  }
}

function updateLevelNavButtons(): void {
  btnPrevLevel.disabled = currentLevelIndex === 0;
  if (currentLevelIndex >= CAMPAIGN_LEVELS.length - 1) {
    btnNextLevelTop.disabled = true;
    btnNextLevelTop.title = 'Final sheet';
    return;
  }
  const nextLvl = CAMPAIGN_LEVELS[currentLevelIndex + 1];
  const unlocked = isLevelUnlocked(saveState, nextLvl);
  btnNextLevelTop.disabled = !unlocked;
  if (unlocked) {
    btnNextLevelTop.title = `Next level (${nextLvl.id})`;
  } else {
    const req = requiredClearsForChapter(currentLevel.chapter);
    const solved = getChapterSolvedCount(saveState, currentLevel.chapter);
    btnNextLevelTop.title = `Solve ${req} sheets in Chapter ${currentLevel.chapter} (${solved}/${req}) to unlock Chapter ${nextLvl.chapter}`;
  }
}

function syncNotesBadge(): void {
  const visibleCount = getVisibleNotesForLevel(saveState, currentLevel.id).length;
  notesCountBadgeEl.textContent = String(visibleCount);
  notesCountBadgeEl.classList.toggle('hidden', visibleCount === 0);
  btnNotesToggle.setAttribute('aria-expanded', String(!notesModal.classList.contains('hidden')));
}

function syncDynamicUI(): void {
  const moveCount = getProgramMoveCount(program);
  const solved = isDisplayedSolved();
  const sweeping = isWashSweeping();
  const playing = isPlaybackActive();
  const activeTurn = getActiveTurn();
  const hasQueuedWashes = activeTurn < program.washes.length;

  const movesHtml = hasQueuedWashes
    ? `T<strong>${activeTurn + 1}</strong>/${program.washes.length + 1} · <strong>${moveCount}</strong>`
    : `Moves <strong>${moveCount}</strong>`;
  movesTextEl.innerHTML = movesHtml;
  movesTextMobileEl.innerHTML = movesHtml;
  movesReadoutEl.classList.toggle('is-inspecting', hasQueuedWashes);
  movesReadoutMobileEl.classList.toggle('is-inspecting', hasQueuedWashes);

  const prog = saveState.levels[currentLevel.id];
  const par = currentLevel.canonicalSolution.length;
  if (prog?.completed) {
    const parText = `Par ${par}${prog.bestMoves <= par ? ' ★' : ''}`;
    parPillEl.classList.remove('hidden');
    parPillEl.textContent = parText;
    parPillMobileEl.classList.remove('hidden');
    parPillMobileEl.textContent = parText;
  } else {
    parPillEl.classList.add('hidden');
    parPillMobileEl.classList.add('hidden');
  }

  paperSheetEl.classList.toggle('is-solved', solved);
  paperSheetEl.classList.toggle('is-pin-mode', ghostPinMode && !solved);
  paperSheetEl.classList.toggle('is-select-mode', selectToolActive && !ghostPinMode && !solved);
  playControlsWrapEl.classList.toggle('hidden', solved);

  // Reset stays strictly disabled at 0 moves unless a ghost pin is actually placed!
  btnUndo.disabled = undoStack.length === 0 || sweeping;
  btnReset.disabled = (moveCount === 0 && !ghostPin) || sweeping;
  updateLevelNavButtons();

  const previewLocked = isPreviewLockedOff(currentLevel);
  btnPreviewToggle.disabled = previewLocked;
  btnPreviewToggle.classList.toggle('is-locked', previewLocked);
  btnPreviewToggle.setAttribute(
    'aria-pressed',
    String(!previewLocked && showFullLandingPreview)
  );
  if (previewLocked) {
    previewToggleLabelEl.textContent = 'Locked';
    btnPreviewToggle.title = 'Landing preview is locked off during Chapter 6 Mastery';
  } else {
    previewToggleLabelEl.textContent = 'Preview';
    btnPreviewToggle.title = 'Toggle 1-step landing preview (P)';
  }

  if (ghostPinMode) {
    inkPanelHintEl.textContent = 'Pin mode · tap cell to test';
    washPreviewStatusEl.textContent = previewLocked ? 'Mastery · Locked' : 'Pin tests drop';
  } else if (selectToolActive) {
    inkPanelHintEl.textContent = 'Select · tap/hold cells, drag to move';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Locked'
      : showFullLandingPreview
        ? '1-step Preview ON'
        : 'Intuition mode';
  } else {
    inkPanelHintEl.textContent = 'Tap to place · drag drop to move';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Locked'
      : showFullLandingPreview
        ? '1-step Preview ON'
        : 'Intuition mode';
  }

  const controlsDisabled = solved || sweeping;
  washCardEl.classList.toggle('is-ethanol', selectedSolvent === 'ethanol');
  btnSolventWater.classList.toggle('active', selectedSolvent === 'water');
  btnSolventWater.setAttribute('aria-checked', String(selectedSolvent === 'water'));
  btnSolventWater.disabled = controlsDisabled;
  btnSolventEthanol.classList.toggle('active', selectedSolvent === 'ethanol');
  btnSolventEthanol.setAttribute('aria-checked', String(selectedSolvent === 'ethanol'));
  btnSolventEthanol.disabled = controlsDisabled;

  const dirButtons: Direction[] = ['W', 'N', 'S', 'E'];
  const singleDir = currentLevel.directions.length === 1;
  dirPadEl.classList.toggle('single-dir', singleDir);
  for (const d of dirButtons) {
    const b = $<HTMLButtonElement>(`btn-dir-${d}`);
    const unlocked = currentLevel.directions.includes(d);
    b.classList.toggle('hidden', !unlocked);
    b.classList.toggle('active', d === selectedDir);
    b.setAttribute('aria-checked', String(d === selectedDir));
    b.disabled = controlsDisabled;
  }

  const sMeta = SOLVENT_META[selectedSolvent];
  const dMeta = DIR_META[selectedDir];
  if (sweeping) {
    const animDir = activeAnimation ? DIR_META[activeAnimation.run.dir].arrow : dMeta.arrow;
    runWashLabelEl.textContent = `Washing ${animDir}…`;
    runWashSubEl.textContent = 'Separating pigments';
    btnRunWash.disabled = true;
  } else if (hasQueuedWashes) {
    runWashLabelEl.textContent = `Insert ${sMeta.name} ${dMeta.arrow}`;
    runWashSubEl.textContent = `After T${activeTurn + 1} · Space`;
    btnRunWash.disabled = controlsDisabled || !boardHasAnyPigment(board);
  } else {
    runWashLabelEl.textContent = `Run ${sMeta.name} ${dMeta.arrow}`;
    runWashSubEl.textContent = `Soak from ${dMeta.fromEdge} edge · Space`;
    btnRunWash.disabled = controlsDisabled || !boardHasAnyPigment(board);
  }

  renderInkTray();
  timelineView.render({
    program,
    level: currentLevel,
    selectedDropId,
    playheadTurn: activeTurn,
    isPlaying: playing,
    disabled: sweeping,
  });
  renderGhostPinFloat();
  syncNotesBadge();
  updateCellInspector();
}

function syncToolsPopoverState(): void {
  btnLabelsToggle.setAttribute('aria-checked', String(showLetterLabels));
  labelsMenuBadgeEl.textContent = showLetterLabels ? 'ON' : 'OFF';
  labelsMenuBadgeEl.classList.toggle('is-on', showLetterLabels);

  btnSoundToggle.setAttribute('aria-checked', String(sound.enabled));
  soundMenuBadgeEl.textContent = sound.enabled ? 'ON' : 'OFF';
  soundMenuBadgeEl.classList.toggle('is-on', sound.enabled);
}

function closeToolsPopover(): void {
  toolsPopoverEl.classList.add('hidden');
  btnToolsMenu.setAttribute('aria-expanded', 'false');
}

function syncLevelTitleChrome(): void {
  const levelNameVisible = isLevelNameRevealed(saveState, currentLevel);
  const displayTitle = levelNameVisible ? currentLevel.title : `Sheet ${currentLevel.id}`;
  levelCrumbEl.textContent = `${currentLevel.id} · ${displayTitle}`;

  if (currentLevel.isInterlude) {
    chapterKickerEl.textContent = isChapterNameRevealed(saveState, currentLevel.chapter + 1)
      ? 'Interlude'
      : 'Interlude';
  } else {
    const chLabel = isChapterNameRevealed(saveState, currentLevel.chapter)
      ? currentLevel.chapterTitle
      : getNeutralChapterName(currentLevel.chapter);
    chapterKickerEl.textContent = `Chapter ${currentLevel.chapter} · ${chLabel}`;
  }
  levelTitleEl.textContent = displayTitle;
}

function syncAllUI(): void {
  syncLevelTitleChrome();
  levelSubtitleEl.textContent = currentLevel.subtitle;

  if (currentLevel.teachingNote) {
    teachingNoteEl.textContent = currentLevel.teachingNote;
    teachingNoteEl.classList.remove('hidden');
  } else {
    teachingNoteEl.classList.add('hidden');
  }

  const showSolvent = currentLevel.solvents.length > 1;
  solventBlockEl.classList.toggle('hidden', !showSolvent);
  waterSpeedStripEl.classList.toggle('hidden', showSolvent);

  const hasDeepInChapter =
    currentLevel.chapter >= 2 ||
    currentLevel.target.some((t) => (t.B ?? 0) >= 2 || (t.P ?? 0) >= 2 || (t.Y ?? 0) >= 2);
  const hasWax = currentLevel.wax.length > 0;
  legendDeepNote.classList.toggle('hidden', !hasDeepInChapter);
  legendWaxNote.classList.toggle('hidden', !hasWax);

  hintBanner.classList.add('hidden');
  winBanner.classList.add('hidden');

  syncToolsPopoverState();
  renderPigmentBudget();
  syncDynamicUI();
}

// ============================================================================
// PROGRESSIVE HINTS (FLOATING OVERLAY — ZERO BOARD SHRINKAGE, ZERO RESET SIDE EFFECT)
// ============================================================================
function showHintStage(stage: number): void {
  const clamped = Math.max(1, Math.min(levelHints.length, stage));
  revealedHintStage = clamped;
  const h = levelHints[clamped - 1];
  hintStageBadge.textContent = h.label;
  hintTextEl.textContent = h.text;
  btnMoreHint.classList.toggle('hidden', clamped >= levelHints.length);
  hintBanner.classList.remove('hidden');
}

// ============================================================================
// PERSISTENT LAB NOTES OVERLAY MODAL (NO SPACE DROPPING, NO BOARD SHRINKAGE)
// ============================================================================
function renderNotesModal(): void {
  btnNoteScopeGlobal.classList.toggle('active', noteSaveScope === 'global');
  btnNoteScopeGlobal.setAttribute('aria-checked', String(noteSaveScope === 'global'));
  btnNoteScopeLevel.classList.toggle('active', noteSaveScope === 'level');
  btnNoteScopeLevel.setAttribute('aria-checked', String(noteSaveScope === 'level'));
  btnNoteScopeLevel.textContent = `Sheet ${currentLevel.id}`;

  const visibleNotes = getVisibleNotesForLevel(saveState, currentLevel.id);
  notesChipsRowEl.innerHTML = '';

  if (visibleNotes.length === 0) {
    const empty = document.createElement('span');
    empty.className = 'notes-empty-hint';
    empty.textContent = 'No notes yet. Notes persist across sheets & reloads.';
    notesChipsRowEl.appendChild(empty);
    return;
  }

  for (const entry of visibleNotes) {
    const chip = document.createElement('span');
    chip.className = `discovery-chip${entry.scope === 'level' ? ' is-level-scope' : ''}`;

    if (entry.scope === 'level') {
      const tag = document.createElement('span');
      tag.className = 'chip-scope-tag';
      tag.textContent = currentLevel.id;
      chip.appendChild(tag);
    }

    const textSpan = document.createElement('span');
    textSpan.className = 'chip-text';
    textSpan.textContent = entry.note.text;

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'chip-remove-btn';
    delBtn.setAttribute('aria-label', `Remove note: ${entry.note.text}`);
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => {
      removeSavedNote(saveState, entry.note.id, entry.scope, currentLevel.id);
      renderNotesModal();
      syncNotesBadge();
    });

    chip.appendChild(textSpan);
    chip.appendChild(delBtn);
    notesChipsRowEl.appendChild(chip);
  }
}

function openNotesModal(): void {
  closeToolsPopover();
  timelineView.closePopovers();
  renderNotesModal();
  notesModal.classList.remove('hidden');
  syncNotesBadge();
  requestAnimationFrame(() => noteInputEl.focus());
}

function closeNotesModal(): void {
  notesModal.classList.add('hidden');
  syncNotesBadge();
}

function addDiscoveryNote(rawText: string): void {
  const res = addSavedNote(saveState, rawText, noteSaveScope, currentLevel.id);
  if (!res.added) {
    if (rawText.trim()) flashStatus('Note already saved.');
    return;
  }
  renderNotesModal();
  syncNotesBadge();
}

// ============================================================================
// CAMPAIGN MAP MODAL (SCROLL FADE + ARROW CUE + SPOILER-SAFE LEVEL NAMES)
// ============================================================================
function updateMapScrollAffordance(): void {
  const el = levelsGridContainer;
  const maxScroll = el.scrollHeight - el.clientHeight;
  const hasTop = el.scrollTop > 8;
  const hasBottom = maxScroll > 12 && el.scrollTop < maxScroll - 12;
  levelsScrollWrapEl.classList.toggle('has-scroll-top', hasTop);
  levelsScrollWrapEl.classList.toggle('has-scroll-bottom', hasBottom);
  btnMapScrollMore.classList.toggle('hidden', !hasBottom);
}

function renderLevelsModal(): void {
  const solvedCount = getTotalSolvedCount(saveState);
  const highestCh = getHighestUnlockedChapter(saveState);
  campaignProgressSummary.textContent = `${solvedCount} / ${CAMPAIGN_LEVELS.length} sheets matched · ${highestCh} / ${TOTAL_CHAPTERS} chapters unlocked${
    saveState.freePlayUnlocked ? ' (Free Play)' : ''
  }`;

  levelsGridContainer.innerHTML = '';

  for (let chNum = 1; chNum <= TOTAL_CHAPTERS; chNum++) {
    const levels = getChapterLevels(chNum);
    if (levels.length === 0) continue;

    const unlocked = isChapterUnlocked(saveState, chNum);
    const nameRevealed = isChapterNameRevealed(saveState, chNum);
    const group = document.createElement('div');
    group.className = `chapter-group${unlocked ? '' : ' is-locked'}`;
    const solvedInCh = levels.filter((l) => saveState.levels[l.id]?.completed).length;

    const title = document.createElement('h3');
    title.className = 'chapter-group-title';
    if (unlocked) {
      const displayTitle = nameRevealed ? levels[0].chapterTitle : getNeutralChapterName(chNum);
      const masteryTag = chNum === TOTAL_CHAPTERS && nameRevealed ? ' · Preview Locked' : '';
      title.innerHTML = `<span>Chapter ${chNum} · ${displayTitle}${masteryTag}</span><span>${solvedInCh}/${levels.length}</span>`;
    } else {
      const prevReq = requiredClearsForChapter(chNum - 1);
      const prevSolved = getChapterSolvedCount(saveState, chNum - 1);
      const prevTotal = getChapterLevels(chNum - 1).length;
      title.innerHTML = `<span>🔒 Chapter ${chNum} · ${getNeutralChapterName(chNum)}</span><span class="lock-req">Solve ${prevReq}/${prevTotal} in Ch.${chNum - 1} (${prevSolved}/${prevReq})</span>`;
    }
    group.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'chapter-levels-grid';
    for (const lvl of levels) {
      grid.appendChild(buildLevelTile(lvl, unlocked));
    }
    group.appendChild(grid);
    levelsGridContainer.appendChild(group);

    const interlude = getInterludeAfterChapter(chNum);
    if (interlude) {
      const interUnlocked = isLevelUnlocked(saveState, interlude);
      const interNameRevealed = isChapterNameRevealed(saveState, chNum + 1);
      const interGroup = document.createElement('div');
      interGroup.className = `chapter-group interlude-group${interUnlocked ? '' : ' is-locked'}`;
      const interTitle = document.createElement('h3');
      interTitle.className = 'chapter-group-title';
      if (interUnlocked) {
        const done = saveState.levels[interlude.id]?.completed ? '1/1' : '0/1';
        const label = interNameRevealed ? '★ Interlude · After Timing' : '★ Interlude';
        interTitle.innerHTML = `<span>${label}</span><span>${done}</span>`;
      } else {
        const prevReq = requiredClearsForChapter(chNum);
        const prevSolved = getChapterSolvedCount(saveState, chNum);
        const prevTotal = getChapterLevels(chNum).length;
        interTitle.innerHTML = `<span>🔒 Interlude</span><span class="lock-req">Solve ${prevReq}/${prevTotal} in Ch.${chNum} (${prevSolved}/${prevReq})</span>`;
      }
      interGroup.appendChild(interTitle);
      const interGrid = document.createElement('div');
      interGrid.className = 'chapter-levels-grid';
      interGrid.appendChild(buildLevelTile(interlude, interUnlocked));
      interGroup.appendChild(interGrid);
      levelsGridContainer.appendChild(interGroup);
    }
  }

  freeplayConfirmEl.classList.add('hidden');
  chkFreeplaySpoilers.checked = false;
  btnFreeplayToggle.classList.remove('hidden');
  btnFreeplayToggle.textContent = saveState.freePlayUnlocked
    ? 'Restore chapter progression lock'
    : 'Unlock all chapters (Free Play)';

  requestAnimationFrame(updateMapScrollAffordance);
}

function buildLevelTile(lvl: LevelDef, unlocked: boolean): HTMLButtonElement {
  const prog = saveState.levels[lvl.id];
  const par = lvl.canonicalSolution.length;
  const tile = document.createElement('button');
  tile.type = 'button';

  if (unlocked) {
    const nameRevealed = isLevelNameRevealed(saveState, lvl);
    const tileLabel = nameRevealed ? lvl.title : `Sheet ${lvl.id}`;
    tile.className = `level-tile${lvl.id === currentLevel.id ? ' current' : ''}${
      prog?.completed ? ' solved' : ''
    }${lvl.isInterlude ? ' is-interlude' : ''}${nameRevealed ? '' : ' is-unrevealed'}`;
    const statusHtml = prog?.completed
      ? `<span class="tile-status">${prog.bestMoves}/${par}${prog.bestMoves <= par ? ' ★' : ' ✓'}</span>`
      : `<span></span>`;
    tile.innerHTML = `
      <div class="tile-top"><span>${lvl.id}</span>${statusHtml}</div>
      <div class="tile-title">${tileLabel}</div>
    `;
    tile.addEventListener('click', () => {
      closeLevelsModal();
      loadLevel(lvl.index - 1, true);
    });
  } else {
    tile.className = 'level-tile locked';
    tile.disabled = true;
    tile.innerHTML = `
      <div class="tile-top"><span>${lvl.id}</span><span class="tile-lock-icon" aria-hidden="true">🔒</span></div>
      <div class="tile-title">Locked</div>
    `;
  }
  return tile;
}

function openLevelsModal(): void {
  closeToolsPopover();
  timelineView.closePopovers();
  renderLevelsModal();
  levelsModal.classList.remove('hidden');

  requestAnimationFrame(() => {
    const currentTile = levelsGridContainer.querySelector<HTMLElement>('.level-tile.current');
    if (currentTile) {
      currentTile.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
    updateMapScrollAffordance();
  });
}

function closeLevelsModal(): void {
  freeplayConfirmEl.classList.add('hidden');
  levelsModal.classList.add('hidden');
}

// ============================================================================
// PROGRESS-GATED FIELD GUIDE MODAL (STICKY FOOTER SPOILER REVEAL)
// ============================================================================
function renderGuideModalContent(): void {
  const guideCh = getGuideUnlockedChapter(saveState);
  const naturalCh = getNaturalHighestUnlockedChapter(saveState);
  const unlockedCount = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= guideCh).length;

  guideProgressSummaryEl.textContent = saveState.freePlaySpoilersUnlocked
    ? `${unlockedCount} of ${GUIDE_MECHANISMS.length} mechanisms unlocked (spoilers revealed)`
    : `${unlockedCount} of ${GUIDE_MECHANISMS.length} mechanisms unlocked by progress`;
  guideEntriesContainerEl.innerHTML = '';

  for (const entry of GUIDE_MECHANISMS) {
    const unlocked = entry.unlockChapter <= guideCh;
    const sec = document.createElement('div');
    sec.className = `guide-section${unlocked ? '' : ' guide-section-locked'}`;
    if (unlocked) {
      sec.innerHTML = `
        <h4>Chapter ${entry.unlockChapter} · ${entry.title}</h4>
        ${entry.bodyHtml}
      `;
    } else {
      sec.innerHTML = `
        <h4>🔒 Chapter ${entry.unlockChapter} · ${getNeutralChapterName(entry.unlockChapter)}</h4>
        <p class="guide-locked-copy">Reach Chapter ${entry.unlockChapter} in campaign play to unlock this entry.</p>
      `;
    }
    guideEntriesContainerEl.appendChild(sec);
  }

  // Sticky footer spoiler controls: always accessible whenever natural progress < Ch.9
  const hasUnreachedEntries = naturalCh < TOTAL_CHAPTERS;
  guideSpoilersBarEl.classList.toggle('hidden', !hasUnreachedEntries);
  if (hasUnreachedEntries) {
    const revealed = saveState.freePlaySpoilersUnlocked;
    guideSpoilersIdleEl.classList.toggle('hidden', revealed);
    guideSpoilersConfirmEl.classList.add('hidden');
    guideSpoilersRevealedEl.classList.toggle('hidden', !revealed);
    guideSpoilersCopyEl.textContent = saveState.freePlayUnlocked
      ? 'Free Play active; locked entries stay hidden.'
      : 'Locked entries stay hidden to avoid spoilers.';
  }

  guideShortcutsRowEl.innerHTML = buildUnlockedShortcutsHtml(guideCh);
}

function openGuideModal(): void {
  closeToolsPopover();
  timelineView.closePopovers();
  renderGuideModalContent();
  guideModal.classList.remove('hidden');
}

function closeGuideModal(): void {
  guideSpoilersConfirmEl.classList.add('hidden');
  guideModal.classList.add('hidden');
}

// ============================================================================
// UNIFIED BOARD POINTER STATE MACHINE (TAP / DRAG / STACKED HOLD-EXPAND)
// ============================================================================
function getCanvasLocalPoint(ev: PointerEvent): { px: number; py: number; rect: DOMRect } | null {
  const rect = paperCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  return { px: ev.clientX - rect.left, py: ev.clientY - rect.top, rect };
}

function getCanvasCellFromPointer(ev: PointerEvent): { x: number; y: number } | null {
  const pt = getCanvasLocalPoint(ev);
  if (!pt) return null;
  const geom = computeBoardGeometry(pt.rect.width, pt.rect.height, board.width, board.height);
  return pixelToCell(pt.px, pt.py, geom, board.width, board.height);
}

paperCanvas.addEventListener('contextmenu', (ev) => ev.preventDefault());

paperCanvas.addEventListener('pointerdown', (ev) => {
  closeToolsPopover();
  timelineView.closePopovers();

  if (ev.button !== 0 && ev.pointerType === 'mouse') return;
  if (isWashSweeping()) return;
  if (boardGesture !== null) return; // Single primary pointer owns gesture

  ev.preventDefault();

  const cell = getCanvasCellFromPointer(ev);
  if (!cell) return;
  if (board.wax[cell.y * board.width + cell.x]) {
    flashStatus(`${formatCoord(cell.x, cell.y)} is wax — cannot drop ink here.`, 1600);
    return;
  }

  const activeTurn = getActiveTurn();
  // Include ALL drops at this cell (past ghosts, present solid, AND future ghosts) in fixed corner order
  const dropsAtCell = getDropsAtCell(program, cell.x, cell.y);

  // Determine which drop would move if the user starts dragging from this cell
  const dragDrop =
    dropsAtCell.find((d) => d.id === selectedDropId) ??
    dropsAtCell.find((d) => d.turn === activeTurn) ??
    dropsAtCell[0] ??
    null;

  try {
    paperCanvas.setPointerCapture(ev.pointerId);
  } catch {
    // Synthetic events in tests may omit active pointer capture
  }

  const gesture: BoardGesture = {
    pointerId: ev.pointerId,
    pointerType: ev.pointerType,
    startClientX: ev.clientX,
    startClientY: ev.clientY,
    startTime: performance.now(),
    cell,
    dropsAtCell,
    kind: 'pending',
    dragDrop,
    lastValidCell: cell,
    holdTimer: null,
  };

  // Stacked cell (2+ drops): arm press-and-hold quadrant selector (~350ms)!
  if (!ghostPinMode && dropsAtCell.length >= 2) {
    gesture.holdTimer = window.setTimeout(() => {
      if (!boardGesture || boardGesture.pointerId !== ev.pointerId) return;
      if (boardGesture.kind !== 'pending') return;

      boardGesture.holdTimer = null;
      boardGesture.kind = 'hold-expanded';
      holdPickerVisual = {
        cellX: cell.x,
        cellY: cell.y,
        phase: 'expanded',
        chargeProgress: 1,
        expandedAt: performance.now(),
        drops: dropsAtCell,
        hoveredInk: null,
        hoveringCancel: true,
        pointerDx: 0,
        pointerDy: 0,
      };
      sound.playTick(540);
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate(10);
        } catch {
          // Ignore unsupported haptics
        }
      }
      scheduleRender();
    }, HOLD_TRIGGER_MS);
    scheduleRender();
  }

  boardGesture = gesture;
});

paperCanvas.addEventListener('pointermove', (ev) => {
  // Desktop idle hover reticle
  if (!boardGesture) {
    if (ev.pointerType === 'touch') return;
    const cell = getCanvasCellFromPointer(ev);
    const changed = cell?.x !== hoverCell?.x || cell?.y !== hoverCell?.y;
    if (changed) {
      hoverCell = cell;
      updateCellInspector();
      scheduleRender();
    }
    return;
  }

  if (ev.pointerId !== boardGesture.pointerId) return;
  ev.preventDefault();

  // 1. Expanded hold-picker: track finger slide into TL/TR/BL/BR quadrants or centre cancel!
  if (boardGesture.kind === 'hold-expanded' && holdPickerVisual) {
    const pt = getCanvasLocalPoint(ev);
    if (!pt) return;
    const geom = computeBoardGeometry(pt.rect.width, pt.rect.height, board.width, board.height);
    const { cx, cy } = cellCenterPx(boardGesture.cell.x, boardGesture.cell.y, geom);
    const dx = pt.px - cx;
    const dy = pt.py - cy;
    const resolved = resolveHoldPickerCorner(dx, dy, geom.cellSize, holdPickerVisual.drops);
    const prevInk = holdPickerVisual.hoveredInk;
    holdPickerVisual = {
      ...holdPickerVisual,
      hoveredInk: resolved.hoveredInk,
      hoveringCancel: resolved.hoveringCancel,
      pointerDx: dx,
      pointerDy: dy,
    };
    if (resolved.hoveredInk !== prevInk && resolved.hoveredInk !== null) {
      sound.playTick(760);
    }
    scheduleRender();
    return;
  }

  const movedPx = Math.hypot(
    ev.clientX - boardGesture.startClientX,
    ev.clientY - boardGesture.startClientY
  );

  // 2. Pending gesture crosses drag threshold BEFORE hold triggers -> cancel hold & start drag!
  if (boardGesture.kind === 'pending' && movedPx > DRAG_THRESHOLD_PX) {
    if (boardGesture.holdTimer !== null) {
      window.clearTimeout(boardGesture.holdTimer);
      boardGesture.holdTimer = null;
    }
    holdPickerVisual = null;

    if (
      ghostPinMode &&
      ghostPin &&
      ghostPin.x === boardGesture.cell.x &&
      ghostPin.y === boardGesture.cell.y
    ) {
      boardGesture.kind = 'dragging-pin';
    } else if (!ghostPinMode && boardGesture.dragDrop) {
      cancelPlayback();
      boardGesture.kind = 'dragging-drop';
      activeAnimation = null;
      const d = boardGesture.dragDrop;
      selectedDropId = d.id;
      // Moving a past drop rewinds playhead to its own moment so downstream washes wait to reveal!
      // Moving a future ghost keeps playhead unchanged (zero future leakage!).
      if (d.turn < playheadTurn) {
        playheadTurn = d.turn;
      }
      dragPreviewProgram = cloneProgram(program);
      syncDerivedBoard();
      boardDragVisual = {
        dropId: d.id,
        ink: d.ink,
        fromX: d.x,
        fromY: d.y,
        toX: d.x,
        toY: d.y,
        blocked: false,
        isGhost: d.turn > playheadTurn,
      };
      timelineView.scrollToDrop(d.id);
      sound.playTick(500);
      scheduleRender();
    } else {
      // Dragged from an empty cell -> cancel gesture cleanly so stray touches don't drop ink
      clearActiveBoardGesture();
      scheduleRender();
      return;
    }
  }

  // 3. Active Ghost Pin drag
  if (boardGesture.kind === 'dragging-pin' && ghostPin) {
    const cell = getCanvasCellFromPointer(ev);
    if (cell && !board.wax[cell.y * board.width + cell.x]) {
      if (cell.x !== ghostPin.x || cell.y !== ghostPin.y) {
        ghostPin = { ...ghostPin, x: cell.x, y: cell.y };
        sound.playTick(600);
        renderGhostPinFloat();
        scheduleRender();
      }
    }
    return;
  }

  // 4. Active Board Drop drag: snap to grid + live update at current playhead moment (no future trails!)
  if (boardGesture.kind === 'dragging-drop' && boardGesture.dragDrop) {
    const drop = boardGesture.dragDrop;
    const cell = getCanvasCellFromPointer(ev);
    if (!cell) return;

    const isWaxCell = board.wax[cell.y * board.width + cell.x];
    const sameInkCollision = hasSameInkAtCell(program, drop.ink, cell.x, cell.y, drop.id);
    const blocked = isWaxCell || sameInkCollision;
    const isGhost = drop.turn > playheadTurn;

    if (blocked) {
      boardDragVisual = {
        dropId: drop.id,
        ink: drop.ink,
        fromX: drop.x,
        fromY: drop.y,
        toX: cell.x,
        toY: cell.y,
        blocked: true,
        isGhost,
      };
      if (sameInkCollision) {
        flashStatus(`${INK_META[drop.ink].name} already occupies ${formatCoord(cell.x, cell.y)}`, 1200);
      }
      updateCellInspector();
      scheduleRender();
      return;
    }

    const prevValid = boardGesture.lastValidCell;
    const changedCell = !prevValid || prevValid.x !== cell.x || prevValid.y !== cell.y;
    boardGesture.lastValidCell = cell;
    boardDragVisual = {
      dropId: drop.id,
      ink: drop.ink,
      fromX: drop.x,
      fromY: drop.y,
      toX: cell.x,
      toY: cell.y,
      blocked: false,
      isGhost,
    };

    if (changedCell) {
      const moved = moveDropCell(program, drop.id, cell.x, cell.y);
      dragPreviewProgram = moved.next;
      sound.playTick(640);
      syncDerivedBoard();
    }
    updateCellInspector();
    scheduleRender();
  }
});

function handleBoardPointerFinish(ev: PointerEvent, canceled: boolean): void {
  if (!boardGesture || ev.pointerId !== boardGesture.pointerId) return;

  const gesture = boardGesture;
  if (gesture.holdTimer !== null) {
    window.clearTimeout(gesture.holdTimer);
    gesture.holdTimer = null;
  }

  // 1. Release from Expanded Hold-Picker
  if (gesture.kind === 'hold-expanded') {
    const picker = holdPickerVisual;
    clearActiveBoardGesture();
    if (!canceled && picker && picker.hoveredInk !== null) {
      const chosen = picker.drops.find((d) => d.ink === picker.hoveredInk);
      if (chosen) {
        selectedDropId = chosen.id;
        sound.playTick(840);
        const phase =
          chosen.turn === playheadTurn ? 'Now' : chosen.turn < playheadTurn ? 'Past' : 'Next';
        flashStatus(
          `Selected ${INK_META[chosen.ink].name} ${formatCoord(chosen.x, chosen.y)} (T${chosen.turn + 1} · ${phase})`,
          1800
        );
      }
    }
    syncDynamicUI();
    if (selectedDropId !== null) {
      timelineView.scrollToDrop(selectedDropId);
    }
    scheduleRender();
    return;
  }

  // 2. Release from Board Drop Drag
  if (gesture.kind === 'dragging-drop' && gesture.dragDrop) {
    const drop = gesture.dragDrop;
    const finalCell = gesture.lastValidCell;
    const wasBlocked = boardDragVisual?.blocked ?? false;
    clearActiveBoardGesture();

    if (!canceled && !wasBlocked && finalCell && (finalCell.x !== drop.x || finalCell.y !== drop.y)) {
      const moved = moveDropCell(program, drop.id, finalCell.x, finalCell.y);
      if (moved.changed) {
        pushUndoSnapshot();
        program = moved.next;
        if (drop.turn < playheadTurn) {
          playheadTurn = drop.turn;
        }
        sound.playDot(false);
        ripples.push({
          x: finalCell.x,
          y: finalCell.y,
          color: INK_META[drop.ink].swatchColor,
          startTime: performance.now(),
          durationMs: 320,
        });
        flashStatus(
          `Moved ${INK_META[drop.ink].shortName} to ${formatCoord(finalCell.x, finalCell.y)}`,
          1800
        );
      }
    }

    syncDerivedBoard();
    evaluateProgramSolve(true);
    if (selectedDropId !== null) {
      timelineView.scrollToDrop(selectedDropId);
    }
    scheduleRender();
    return;
  }

  // 3. Release from Ghost Pin Drag
  if (gesture.kind === 'dragging-pin') {
    clearActiveBoardGesture();
    syncDynamicUI();
    scheduleRender();
    return;
  }

  // 4. Clean Tap (< 8px move, < 350ms hold)
  clearActiveBoardGesture();
  if (canceled || isWashSweeping()) {
    scheduleRender();
    return;
  }

  const endCell = getCanvasCellFromPointer(ev) ?? gesture.cell;
  if (endCell.x !== gesture.cell.x || endCell.y !== gesture.cell.y) {
    scheduleRender();
    return;
  }

  const { x, y } = endCell;
  hoverCell = ev.pointerType === 'mouse' ? endCell : null;

  // 4a. Ghost Pin placement tap
  if (ghostPinMode && !isDisplayedSolved()) {
    if (ghostPin && ghostPin.x === x && ghostPin.y === y && ghostPin.ink === selectedInk) {
      ghostPin = null;
      sound.playUndo();
    } else {
      ghostPin = { ink: selectedInk, x, y };
      sound.playDot(false);
    }
    syncDynamicUI();
    scheduleRender();
    return;
  }

  const dropsAtCell = gesture.dropsAtCell;

  // 4b. Empty cell tap
  if (dropsAtCell.length === 0) {
    if (selectToolActive || isDisplayedSolved()) {
      if (selectedDropId !== null) {
        selectedDropId = null;
        syncDynamicUI();
        scheduleRender();
      }
      return;
    }
    placeNewDrop(selectedInk, x, y);
    return;
  }

  // 4c. Occupied cell tap (1+ drops, including past & future ghosts!)
  const selectedIdx = dropsAtCell.findIndex((d) => d.id === selectedDropId);
  const alreadyHasSelectedInk = dropsAtCell.some((d) => d.ink === selectedInk);

  // Stack a DIFFERENT ink when an ink bottle is armed and this cell isn't currently being cycled
  if (!selectToolActive && !isDisplayedSolved() && !alreadyHasSelectedInk && selectedIdx < 0) {
    placeNewDrop(selectedInk, x, y);
    return;
  }

  // Otherwise: select or cycle through the drops in this cell (fixed corner order G -> V -> O -> K)!
  if (dropsAtCell.length === 1) {
    selectedDropId = selectedIdx === 0 ? null : dropsAtCell[0].id;
    sound.playTick(720);
  } else {
    const nextIdx = selectedIdx < 0 ? 0 : (selectedIdx + 1) % dropsAtCell.length;
    selectedDropId = dropsAtCell[nextIdx].id;
    const chosen = dropsAtCell[nextIdx];
    sound.playTick(720 + nextIdx * 55);
    const phase =
      chosen.turn === playheadTurn ? 'Now' : chosen.turn < playheadTurn ? 'Past' : 'Next';
    flashStatus(
      `${INK_META[chosen.ink].name} ${formatCoord(chosen.x, chosen.y)} (T${chosen.turn + 1} ${phase} · ${nextIdx + 1}/${dropsAtCell.length} · hold to pick)`,
      1800
    );
  }
  syncDynamicUI();
  if (selectedDropId !== null) {
    timelineView.scrollToDrop(selectedDropId);
  }
  scheduleRender();
}

paperCanvas.addEventListener('pointerup', (ev) => handleBoardPointerFinish(ev, false));
paperCanvas.addEventListener('pointercancel', (ev) => handleBoardPointerFinish(ev, true));
window.addEventListener('pointerup', (ev) => handleBoardPointerFinish(ev, false));
window.addEventListener('pointercancel', (ev) => handleBoardPointerFinish(ev, true));

paperCanvas.addEventListener('pointerleave', () => {
  if (!boardGesture && hoverCell !== null) {
    hoverCell = null;
    updateCellInspector();
    scheduleRender();
  }
});

// ============================================================================
// TOOL, WASH, NOTES, MAP, GUIDE & KEYBOARD LISTENERS
// ============================================================================
btnSelectTool.addEventListener('click', () => {
  if (isDisplayedSolved() || isWashSweeping()) return;
  ghostPinMode = false;
  selectToolActive = !selectToolActive;
  syncDynamicUI();
  scheduleRender();
});

btnGhostPin.addEventListener('click', () => {
  if (isDisplayedSolved() || isWashSweeping()) return;
  if (ghostPinMode || ghostPin) {
    ghostPinMode = false;
    ghostPin = null;
  } else {
    ghostPinMode = true;
    selectToolActive = false;
  }
  syncDynamicUI();
  scheduleRender();
});

btnCommitPin.addEventListener('click', () => {
  if (!ghostPin || isDisplayedSolved() || isWashSweeping()) return;
  const { ink, x, y } = ghostPin;
  ghostPin = null;
  ghostPinMode = false;
  selectToolActive = false;
  selectedInk = ink;
  placeNewDrop(ink, x, y);
});

btnClearPin.addEventListener('click', () => {
  ghostPin = null;
  ghostPinMode = false;
  syncDynamicUI();
  scheduleRender();
});

// Solvent switching
btnSolventWater.addEventListener('click', () => {
  if (isDisplayedSolved() || isWashSweeping()) return;
  selectedSolvent = 'water';
  syncDynamicUI();
  scheduleRender();
});

btnSolventEthanol.addEventListener('click', () => {
  if (isDisplayedSolved() || isWashSweeping()) return;
  if (!currentLevel.solvents.includes('ethanol')) return;
  selectedSolvent = 'ethanol';
  syncDynamicUI();
  scheduleRender();
});

// Direction buttons
for (const dir of ['N', 'W', 'E', 'S'] as Direction[]) {
  const btn = $<HTMLButtonElement>(`btn-dir-${dir}`);
  btn.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'mouse' && !isDisplayedSolved()) {
      hoveredDir = dir;
      scheduleRender();
    }
  });
  btn.addEventListener('pointerleave', () => {
    if (hoveredDir === dir) {
      hoveredDir = null;
      scheduleRender();
    }
  });
  btn.addEventListener('click', () => {
    if (isDisplayedSolved() || isWashSweeping()) return;
    if (!currentLevel.directions.includes(dir)) return;
    selectedDir = dir;
    hoveredDir = null;
    syncDynamicUI();
    scheduleRender();
  });
}

btnRunWash.addEventListener('click', () => performWash());

// Topbar actions
btnUndo.addEventListener('click', undoMove);
btnReset.addEventListener('click', resetLevel);

btnHint.addEventListener('click', () => {
  if (revealedHintStage === 0) {
    showHintStage(1);
  } else if (revealedHintStage < levelHints.length) {
    showHintStage(revealedHintStage + 1);
  } else {
    hintBanner.classList.toggle('hidden');
  }
});

btnMoreHint.addEventListener('click', () => {
  if (revealedHintStage < levelHints.length) {
    showHintStage(revealedHintStage + 1);
  }
});

btnCloseHint.addEventListener('click', () => {
  hintBanner.classList.add('hidden');
});

btnPreviewToggle.addEventListener('click', () => {
  if (isPreviewLockedOff(currentLevel)) {
    flashStatus('Landing preview is locked off during Chapter 6 Mastery.');
    return;
  }
  showFullLandingPreview = !showFullLandingPreview;
  syncDynamicUI();
  scheduleRender();
});

btnNotesToggle.addEventListener('click', () => {
  if (notesModal.classList.contains('hidden')) {
    openNotesModal();
  } else {
    closeNotesModal();
  }
});

btnCloseNotes.addEventListener('click', closeNotesModal);
notesModal.addEventListener('click', (ev) => {
  if (ev.target === notesModal) closeNotesModal();
});

btnNoteScopeGlobal.addEventListener('click', () => {
  noteSaveScope = 'global';
  renderNotesModal();
});

btnNoteScopeLevel.addEventListener('click', () => {
  noteSaveScope = 'level';
  renderNotesModal();
});

btnQuickRecord.addEventListener('click', () => {
  if (ghostPin) {
    addDiscoveryNote(describeGhostPin(ghostPin, getEffectivePreviewRun()));
    return;
  }
  const im = INK_META[selectedInk];
  const sm = SOLVENT_META[selectedSolvent];
  const speeds = sm.order
    .filter((p) => im.pigments.includes(p))
    .map((p) => `${PIGMENT_META[p].symbol}${pigmentSpeed(selectedSolvent, p)}`)
    .join(' ');
  addDiscoveryNote(`${im.name} (${sm.formula}): ${speeds}`);
});

notesFormEl.addEventListener('submit', (ev) => {
  ev.preventDefault();
  if (!noteInputEl.value.trim()) return;
  addDiscoveryNote(noteInputEl.value);
  noteInputEl.value = '';
});

btnToolsMenu.addEventListener('click', (ev) => {
  ev.stopPropagation();
  const willOpen = toolsPopoverEl.classList.contains('hidden');
  toolsPopoverEl.classList.toggle('hidden', !willOpen);
  btnToolsMenu.setAttribute('aria-expanded', String(willOpen));
});

document.addEventListener('click', (ev) => {
  if (
    !toolsPopoverEl.classList.contains('hidden') &&
    !toolsPopoverEl.contains(ev.target as Node) &&
    ev.target !== btnToolsMenu
  ) {
    closeToolsPopover();
  }
});

btnLabelsToggle.addEventListener('click', () => {
  showLetterLabels = !showLetterLabels;
  saveState.showLetterLabels = showLetterLabels;
  writeSave(saveState);
  syncToolsPopoverState();
  renderInkTray();
  renderTargetPanels();
  scheduleRender();
});

btnSoundToggle.addEventListener('click', () => {
  sound.enabled = !sound.enabled;
  saveState.soundEnabled = sound.enabled;
  writeSave(saveState);
  syncToolsPopoverState();
});

btnPrevLevel.addEventListener('click', () => {
  if (currentLevelIndex > 0) loadLevel(currentLevelIndex - 1, true);
});

btnNextLevelTop.addEventListener('click', () => {
  if (currentLevelIndex < CAMPAIGN_LEVELS.length - 1) {
    loadLevel(currentLevelIndex + 1, true);
  }
});

btnReplayLevel.addEventListener('click', () => loadLevel(currentLevelIndex, false));
btnNextLevel.addEventListener('click', () => {
  if (isCampaignComplete(saveState)) {
    openLevelsModal();
    return;
  }
  const nextIdx = findNextPlayableLevelIndex();
  if (nextIdx !== null) {
    loadLevel(nextIdx, true);
  } else {
    openLevelsModal();
  }
});

// Map Modal & Scroll Affordance Listeners
btnLevels.addEventListener('click', openLevelsModal);
btnCloseLevels.addEventListener('click', closeLevelsModal);
levelsModal.addEventListener('click', (ev) => {
  if (ev.target === levelsModal) closeLevelsModal();
});
levelsGridContainer.addEventListener('scroll', updateMapScrollAffordance, { passive: true });
btnMapScrollMore.addEventListener('click', () => {
  levelsGridContainer.scrollBy({ top: 240, behavior: 'smooth' });
});

btnFreeplayToggle.addEventListener('click', () => {
  if (saveState.freePlayUnlocked) {
    saveState.freePlayUnlocked = false;
    saveState.freePlaySpoilersUnlocked = false;
    writeSave(saveState);
    if (!isLevelUnlocked(saveState, currentLevel)) {
      loadLevel(0, true);
    } else {
      syncAllUI();
    }
    renderLevelsModal();
  } else {
    chkFreeplaySpoilers.checked = false;
    btnFreeplayToggle.classList.add('hidden');
    freeplayConfirmEl.classList.remove('hidden');
  }
});

btnFreeplayConfirm.addEventListener('click', () => {
  saveState.freePlayUnlocked = true;
  saveState.freePlaySpoilersUnlocked = chkFreeplaySpoilers.checked;
  writeSave(saveState);
  syncAllUI();
  renderLevelsModal();
});

btnFreeplayCancel.addEventListener('click', () => {
  freeplayConfirmEl.classList.add('hidden');
  btnFreeplayToggle.classList.remove('hidden');
});

// Field Guide Modal & Sticky Spoiler Reveal Listeners
btnGuide.addEventListener('click', openGuideModal);
btnCloseGuide.addEventListener('click', closeGuideModal);
guideModal.addEventListener('click', (ev) => {
  if (ev.target === guideModal) closeGuideModal();
});

btnGuideSpoilersReveal.addEventListener('click', () => {
  guideSpoilersIdleEl.classList.add('hidden');
  guideSpoilersConfirmEl.classList.remove('hidden');
});

btnGuideSpoilersCancel.addEventListener('click', () => {
  guideSpoilersConfirmEl.classList.add('hidden');
  guideSpoilersIdleEl.classList.remove('hidden');
});

btnGuideSpoilersConfirm.addEventListener('click', () => {
  saveState.freePlaySpoilersUnlocked = true;
  writeSave(saveState);
  syncAllUI();
  renderGuideModalContent();
});

btnGuideSpoilersHide.addEventListener('click', () => {
  saveState.freePlaySpoilersUnlocked = false;
  writeSave(saveState);
  syncAllUI();
  renderGuideModalContent();
});

// Keyboard shortcuts (strictly bypasses all INPUT / TEXTAREA so spaces never drop!)
window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const targetEl = ev.target as HTMLElement | null;
  const tag = targetEl?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || targetEl?.isContentEditable) {
    if (ev.key === 'Escape') {
      targetEl?.blur();
      closeNotesModal();
    }
    return;
  }

  if (ev.key === 'Escape') {
    closeToolsPopover();
    timelineView.closePopovers();
    closeLevelsModal();
    closeGuideModal();
    closeNotesModal();
    hintBanner.classList.add('hidden');
    if (ghostPinMode || ghostPin) {
      ghostPinMode = false;
      ghostPin = null;
      syncDynamicUI();
      scheduleRender();
    } else if (selectedDropId !== null) {
      selectedDropId = null;
      syncDynamicUI();
      scheduleRender();
    }
    return;
  }

  if (
    !levelsModal.classList.contains('hidden') ||
    !guideModal.classList.contains('hidden') ||
    !notesModal.classList.contains('hidden')
  ) {
    return;
  }

  const key = ev.key.toLowerCase();
  if (key === 'z') {
    ev.preventDefault();
    undoMove();
  } else if (key === 'r') {
    ev.preventDefault();
    resetLevel();
  } else if (ev.key === '[') {
    ev.preventDefault();
    stepBackPlayhead();
  } else if (ev.key === ']') {
    ev.preventDefault();
    stepForwardOneWash();
  } else if (key === 'h') {
    ev.preventDefault();
    btnHint.click();
  } else if (key === 'l') {
    ev.preventDefault();
    btnNotesToggle.click();
  } else if (key === 'p') {
    ev.preventDefault();
    if (isPreviewLockedOff(currentLevel)) {
      flashStatus('Landing preview is locked off during Chapter 6 Mastery.');
      return;
    }
    btnPreviewToggle.click();
  } else if (key === 'n') {
    ev.preventDefault();
    btnGhostPin.click();
  } else if (key === 's' && currentLevel.inks.length > 1) {
    ev.preventDefault();
    btnSelectTool.click();
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedDropId !== null) {
    ev.preventDefault();
    cancelPlayback();
    const id = selectedDropId;
    const target = program.drops.find((d) => d.id === id);
    pushUndoSnapshot();
    const res = deleteDrop(program, id);
    if (res.removed) {
      program = res.next;
      selectedDropId = null;
      if (target && target.turn < playheadTurn) {
        playheadTurn = target.turn;
      }
      clampPlayhead();
      sound.playUndo();
      syncDerivedBoard();
      evaluateProgramSolve(true);
      scheduleRender();
    } else {
      undoStack.pop();
    }
  } else if (isDisplayedSolved() || isWashSweeping()) {
    return;
  } else if (key === '1' && currentLevel.inks.includes('K')) {
    selectedInk = 'K';
    selectToolActive = false;
    selectedDropId = null;
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'K' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '2' && currentLevel.inks.includes('G')) {
    selectedInk = 'G';
    selectToolActive = false;
    selectedDropId = null;
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'G' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '3' && currentLevel.inks.includes('V')) {
    selectedInk = 'V';
    selectToolActive = false;
    selectedDropId = null;
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'V' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '4' && currentLevel.inks.includes('O')) {
    selectedInk = 'O';
    selectToolActive = false;
    selectedDropId = null;
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'O' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === 'w' && currentLevel.solvents.includes('water')) {
    selectedSolvent = 'water';
    syncDynamicUI();
    scheduleRender();
  } else if (key === 'e' && currentLevel.solvents.includes('ethanol')) {
    selectedSolvent = 'ethanol';
    syncDynamicUI();
    scheduleRender();
  } else if (ev.key === 'ArrowRight' && currentLevel.directions.includes('E')) {
    ev.preventDefault();
    selectedDir = 'E';
    syncDynamicUI();
    scheduleRender();
  } else if (ev.key === 'ArrowLeft' && currentLevel.directions.includes('W')) {
    ev.preventDefault();
    selectedDir = 'W';
    syncDynamicUI();
    scheduleRender();
  } else if (ev.key === 'ArrowDown' && currentLevel.directions.includes('S')) {
    ev.preventDefault();
    selectedDir = 'S';
    syncDynamicUI();
    scheduleRender();
  } else if (ev.key === 'ArrowUp' && currentLevel.directions.includes('N')) {
    ev.preventDefault();
    selectedDir = 'N';
    syncDynamicUI();
    scheduleRender();
  } else if (ev.key === ' ' || ev.key === 'Enter') {
    if (document.activeElement?.tagName === 'BUTTON') return;
    ev.preventDefault();
    performWash();
  }
});

// Resize observer keeps canvas & map scroll affordances razor-sharp
const resizeObserver = new ResizeObserver(() => {
  renderTargetPanels();
  updateMapScrollAffordance();
  scheduleRender();
});
resizeObserver.observe(paperCanvas);
resizeObserver.observe(targetCanvasDesktop);
resizeObserver.observe(targetCanvasMobile);
resizeObserver.observe(levelsGridContainer);

// Boot
loadLevel(resolveInitialLevelIndex(), false);
