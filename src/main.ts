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
  TimelineState,
  annotateTimelineNode,
  cloneTimeline,
  createInitialTimeline,
  deleteTimelineNode,
  deriveBoardAt,
  insertActionAtPlayhead,
  scrubPlayhead,
  updateDotNode,
  updateRunNode,
} from './engine/timeline';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActiveWashAnimation,
  DotRipple,
  GhostPin,
  computeBoardGeometry,
  pixelToCell,
  renderPaperCanvas,
  renderTargetMiniCanvas,
} from './ui/renderer';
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
const controlsColumnEl = $('controls-column');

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

// Timeline, Ghost Pin & Persistent Lab Notebook DOM
const timelineEmptyMsgEl = $('timeline-empty-msg');
const timelineControlsEl = $('timeline-controls');
const timelineTrackWrapEl = $('timeline-track-wrap');
const timelineNodesEl = $('timeline-nodes');
const btnStepBack = $<HTMLButtonElement>('btn-step-back');
const btnStepFwd = $<HTMLButtonElement>('btn-step-fwd');
const timelineScrubberRowEl = $('timeline-scrubber-row');
const scrubberStatusEl = $('scrubber-status');
const timelineSliderEl = $<HTMLInputElement>('timeline-slider');
const btnJumpLive = $<HTMLButtonElement>('btn-jump-live');

const btnGhostPin = $<HTMLButtonElement>('btn-ghost-pin');
const ghostPinBarEl = $('ghost-pin-bar');
const ghostPinCopyEl = $('ghost-pin-copy');
const btnSavePinNote = $<HTMLButtonElement>('btn-save-pin-note');
const btnCommitPin = $<HTMLButtonElement>('btn-commit-pin');
const btnClearPin = $<HTMLButtonElement>('btn-clear-pin');

const timelineEditBarEl = $('timeline-edit-bar');
const editNodeTitleEl = $('edit-node-title');
const editNodeControlsEl = $('edit-node-controls');
const btnDeleteNode = $<HTMLButtonElement>('btn-delete-node');
const btnCloseEdit = $<HTMLButtonElement>('btn-close-edit');
const editNodeNoteInputEl = $<HTMLInputElement>('edit-node-note-input');
const editHintInlineEl = $('edit-hint-inline');

const btnNotesToggle = $<HTMLButtonElement>('btn-notes-toggle');
const notesCountBadgeEl = $('notes-count-badge');
const notesPanelEl = $('notes-panel');
const btnNoteScopeGlobal = $<HTMLButtonElement>('btn-note-scope-global');
const btnNoteScopeLevel = $<HTMLButtonElement>('btn-note-scope-level');
const btnCloseNotes = $<HTMLButtonElement>('btn-close-notes');
const notesChipsRowEl = $('notes-chips-row');
const notesFormEl = $<HTMLFormElement>('notes-form');
const noteInputEl = $<HTMLInputElement>('note-input');
const btnQuickRecord = $<HTMLButtonElement>('btn-quick-record');

const cellInspectorEl = $('cell-inspector');

const pigmentBudgetEl = $('pigment-budget');
const pigmentBudgetMobileEl = $('pigment-budget-mobile');
const legendDeepNote = $('legend-deep-note');
const legendWaxNote = $('legend-wax-note');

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

const levelsModal = $('levels-modal');
const btnCloseLevels = $<HTMLButtonElement>('btn-close-levels');
const levelsGridContainer = $('levels-grid-container');
const campaignProgressSummary = $('campaign-progress-summary');
const btnFreeplayToggle = $<HTMLButtonElement>('btn-freeplay-toggle');
const freeplayConfirmEl = $('freeplay-confirm');
const chkFreeplaySpoilers = $<HTMLInputElement>('chk-freeplay-spoilers');
const btnFreeplayConfirm = $<HTMLButtonElement>('btn-freeplay-confirm');
const btnFreeplayCancel = $<HTMLButtonElement>('btn-freeplay-cancel');

const guideModal = $('guide-modal');
const btnCloseGuide = $<HTMLButtonElement>('btn-close-guide');
const guideProgressSummaryEl = $('guide-progress-summary');
const guideEntriesContainerEl = $('guide-entries-container');
const guideShortcutsRowEl = $('guide-shortcuts-row');
const guideSpoilersBarEl = $('guide-spoilers-bar');
const btnGuideSpoilersReveal = $<HTMLButtonElement>('btn-guide-spoilers-reveal');
const guideSpoilersConfirmEl = $('guide-spoilers-confirm');
const btnGuideSpoilersConfirm = $<HTMLButtonElement>('btn-guide-spoilers-confirm');
const btnGuideSpoilersCancel = $<HTMLButtonElement>('btn-guide-spoilers-cancel');

// ============================================================================
// APPLICATION STATE
// ============================================================================
const saveState = loadSave();
sound.enabled = saveState.soundEnabled;

interface PendingDotTap {
  pointerId: number;
  pointerType: string;
  startX: number;
  startY: number;
  startScrollX: number;
  startScrollY: number;
  cell: { x: number; y: number };
  canceled: boolean;
}

interface ManagedWashAnimation extends ActiveWashAnimation {
  settled: boolean;
}

const TAP_MOVE_THRESHOLD_PX = 8;

let currentLevelIndex = 0;
let currentLevel: LevelDef = CAMPAIGN_LEVELS[0];
let timeline: TimelineState = createInitialTimeline();
let undoStack: TimelineState[] = [];
let board: BoardState = createBoardFromLevel(currentLevel);
let targetBoard: BoardState = createTargetBoard(
  currentLevel.width,
  currentLevel.height,
  currentLevel.target,
  currentLevel.wax
);

let selectedInk: InkId = 'K';
let selectedSolvent: SolventId = 'water';
let selectedDir: Direction = 'E';

let hoveredDir: Direction | null = null;
let hoverCell: { x: number; y: number } | null = null;
let showFullLandingPreview = true;
let showLetterLabels = saveState.showLetterLabels;

// Non-committing lab notebook & ghost-pin state (NEVER touches timeline, par, or solve!)
let ghostPinMode = false;
let ghostPin: GhostPin | null = null;
let notesDrawerOpen = false;
let noteSaveScope: 'global' | 'level' = 'global';

// Interactive timeline node editor state
let editingNodeIndex: number | null = null;
let statusFlashText: string | null = null;
let statusFlashUntil = 0;

let levelHints: HintStage[] = [];
let revealedHintStage = 0;

// Derived solved tracking (NEVER latched across rewinds!)
let celebratedSignature: string | null = null;
let solvedPulseAt: number | null = null;
let lastUnlockedChapterNotice: number | null = null;

let activeAnimation: ManagedWashAnimation | null = null;
let ripples: DotRipple[] = [];
let rafId: number | null = null;

let pendingDotTap: PendingDotTap | null = null;
const activePointerIds = new Set<number>();
let lastScrollAt = 0;

// ============================================================================
// DERIVED BOARD & PLAYHEAD SOLVED STATE
// ============================================================================
function syncDerivedBoard(): void {
  board = deriveBoardAt(currentLevel, timeline.nodes, timeline.playhead);
}

/**
 * Pure playhead-derived solved check: true ONLY when the currently displayed
 * playhead board exactly matches the level target (never latched when rewound!).
 */
function isPlayheadSolved(): boolean {
  return timeline.playhead > 0 && isLevelSolved(board, currentLevel);
}

/**
 * True when the sheet is in its clean solved presentation (playhead matches target
 * and the player is not actively editing a timeline node).
 */
function isSheetLockedSolved(): boolean {
  return isPlayheadSolved() && editingNodeIndex === null;
}

function isWashSweeping(): boolean {
  return activeAnimation !== null && !activeAnimation.settled;
}

function getPlayheadProgramSignature(): string {
  return JSON.stringify(timeline.nodes.slice(0, timeline.playhead).map((n) => n.action));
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

function flashStatus(msg: string, durationMs = 2600): void {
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

function describeGhostPinDiscovery(pin: GhostPin, run: RunAction): string {
  const im = INK_META[pin.ink];
  const sm = SOLVENT_META[run.solvent];
  const dm = DIR_META[run.dir];
  const origin = formatCoord(pin.x, pin.y);
  const washRes = computeGhostWashResult(pin, run);
  if (!washRes) {
    const speeds = sm.order
      .filter((p) => im.pigments.includes(p))
      .map((p) => `${PIGMENT_META[p].symbol}${pigmentSpeed(run.solvent, p)}`)
      .join(' ');
    return `${im.shortName} ${origin} (${sm.formula} ${speeds})`;
  }
  const dests = sm.order
    .map((p) => washRes.motions.find((m) => m.pigment === p))
    .filter((m): m is NonNullable<typeof m> => Boolean(m))
    .map((m) => `${PIGMENT_META[m.pigment].symbol}${formatCoord(m.toX, m.toY)}${m.hitWax ? '▪' : ''}`)
    .join(' ');
  return `${im.shortName} ${origin} · ${sm.formula}${dm.arrow} : ${dests}`;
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

    // Trigger solve & UI unlock right as spots land at sweepDurationMs (zero 320ms delay!)
    if (!activeAnimation.settled && elapsed >= activeAnimation.sweepDurationMs) {
      activeAnimation.settled = true;
      syncDerivedBoard();
      evaluatePlayheadSolve(true);
    }

    if (elapsed >= totalDur) {
      activeAnimation = null;
      syncDerivedBoard();
      syncDynamicUI();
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

  if (statusFlashText && now >= statusFlashUntil) {
    statusFlashText = null;
    updateCellInspector();
  }

  const solvedLocked = isSheetLockedSolved();
  const sweeping = isWashSweeping();
  const lockedOff = isPreviewLockedOff(currentLevel);
  const effectivePreviewOn = !lockedOff && showFullLandingPreview;
  const previewRun = !activeAnimation && !solvedLocked ? getEffectivePreviewRun() : null;
  const hasPigment = boardHasAnyPigment(board);
  const previewResult =
    previewRun && effectivePreviewOn && hasPigment ? simulateWash(board, previewRun) : null;

  const ghostWashResult =
    !activeAnimation && !solvedLocked && ghostPin && previewRun
      ? computeGhostWashResult(ghostPin, previewRun)
      : null;

  const editingNode =
    editingNodeIndex !== null ? timeline.nodes[editingNodeIndex] ?? null : null;
  const editingDotCell =
    editingNode && editingNode.action.type === 'dot'
      ? { x: editingNode.action.x, y: editingNode.action.y, ink: editingNode.action.ink }
      : null;

  const showEdgeIndicator =
    !activeAnimation &&
    !solvedLocked &&
    !sweeping &&
    (hasPigment || hoveredDir !== null || ghostPin !== null);

  renderPaperCanvas(paperCanvas, {
    board,
    targetBoard,
    hoverCell: solvedLocked ? null : hoverCell,
    selectedInk,
    previewRun,
    previewResult,
    showFullLandingPreview: effectivePreviewOn,
    showEdgeIndicator,
    showLetterLabels,
    animation: activeAnimation,
    ripples,
    now,
    solvedPulseAt,
    isSolved: solvedLocked,
    ghostPin: solvedLocked ? null : ghostPin,
    ghostWashResult,
    ghostPinMode,
    editingDotCell,
    isRewound: timeline.playhead < timeline.nodes.length,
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

function loadLevel(index: number, updateUrl = false): void {
  const clamped = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, index));
  const candidate = CAMPAIGN_LEVELS[clamped];
  if (!isLevelUnlocked(saveState, candidate)) {
    return;
  }

  currentLevelIndex = clamped;
  currentLevel = candidate;

  saveState.lastLevelId = currentLevel.id;
  writeSave(saveState);

  if (updateUrl && typeof history !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('level', currentLevel.id);
    history.replaceState(null, '', url.toString());
  }

  timeline = createInitialTimeline();
  undoStack = [];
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
  pendingDotTap = null;

  ghostPinMode = false;
  ghostPin = null;
  editingNodeIndex = null;
  notesDrawerOpen = false;
  statusFlashText = null;

  // Reset selections cleanly for the newly loaded sheet if unavailable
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
  undoStack.push(cloneTimeline(timeline));
}

function resetLevel(): void {
  if (isWashSweeping()) return;
  if (timeline.nodes.length === 0 && !ghostPin && !ghostPinMode) return;
  sound.playUndo();

  // Clean sheet: clear timeline, undo history, selections, pin & editor
  activeAnimation = null;
  timeline = createInitialTimeline();
  undoStack = [];
  selectedInk = currentLevel.inks[0];
  selectedSolvent = currentLevel.solvents[0];
  selectedDir = currentLevel.directions[0];
  editingNodeIndex = null;
  ghostPin = null;
  ghostPinMode = false;
  hoverCell = null;
  hoveredDir = null;
  celebratedSignature = null;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  ripples = [];
  pendingDotTap = null;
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
  activeAnimation = null;
  timeline = prev;
  editingNodeIndex = null;
  syncDerivedBoard();
  evaluatePlayheadSolve(false);
  scheduleRender();
}

// ============================================================================
// GAME ACTIONS & TIMELINE MUTATIONS
// ============================================================================
function performDot(x: number, y: number): void {
  if (isWashSweeping() || isSheetLockedSolved()) return;
  if (board.wax[y * board.width + x]) return;

  activeAnimation = null;

  // 1. Ghost Pin mode: place or clear translucent planning pin without committing!
  if (ghostPinMode) {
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

  // 2. Timeline dot edit mode: reposition the selected drop in-place and re-simulate later washes!
  if (editingNodeIndex !== null) {
    const node = timeline.nodes[editingNodeIndex];
    if (node && node.action.type === 'dot') {
      pushUndoSnapshot();
      const idx = editingNodeIndex;
      const { next, reSimulatedCount } = updateDotNode(timeline, idx, { x, y }, true);
      timeline = next;
      editingNodeIndex = null;
      syncDerivedBoard();
      sound.playDot(false);
      ripples.push({
        x,
        y,
        color: INK_META[node.action.ink].swatchColor,
        startTime: performance.now(),
        durationMs: 360,
      });
      if (reSimulatedCount > 0) {
        flashStatus(
          `Moved #${idx + 1} to ${formatCoord(x, y)} · re-simulated ${reSimulatedCount} later ${
            reSimulatedCount === 1 ? 'step' : 'steps'
          }`
        );
      }
      evaluatePlayheadSolve(true);
      scheduleRender();
      return;
    }
  }

  // 3. Normal drop (at end of timeline, OR inserted at rewound playhead with automatic re-simulation!)
  const prevBoard = board;
  const prevCell = prevBoard.cells[y * prevBoard.width + x];

  pushUndoSnapshot();
  const { next, insertedIndex, reSimulatedCount } = insertActionAtPlayhead(
    timeline,
    { type: 'dot', ink: selectedInk, x, y },
    true
  );
  timeline = next;
  syncDerivedBoard();

  const nextCell =
    reSimulatedCount === 0
      ? board.cells[y * board.width + x]
      : deriveBoardAt(currentLevel, timeline.nodes, insertedIndex + 1).cells[y * board.width + x];
  const createdDeep =
    (nextCell.B >= 2 && prevCell.B < 2) ||
    (nextCell.P >= 2 && prevCell.P < 2) ||
    (nextCell.Y >= 2 && prevCell.Y < 2);

  sound.playDot(createdDeep);
  ripples.push({
    x,
    y,
    color: INK_META[selectedInk].swatchColor,
    startTime: performance.now(),
    durationMs: 360,
  });

  if (reSimulatedCount > 0) {
    flashStatus(
      `Inserted ${INK_META[selectedInk].shortName} ${formatCoord(x, y)} at #${
        insertedIndex + 1
      } · re-simulated ${reSimulatedCount} later ${reSimulatedCount === 1 ? 'step' : 'steps'}`
    );
  }

  evaluatePlayheadSolve(true);
  scheduleRender();
}

function performWash(dirOverride?: Direction): void {
  if (isWashSweeping() || isSheetLockedSolved()) return;
  const dir = dirOverride ?? selectedDir;
  if (!currentLevel.directions.includes(dir)) return;
  selectedDir = dir;

  if (!boardHasAnyPigment(board)) {
    flashStatus('Place at least one drop of ink on the paper before running solvent.');
    return;
  }

  const runAction: RunAction = {
    type: 'run',
    solvent: selectedSolvent,
    dir,
  };

  editingNodeIndex = null;
  const startBoard = board;
  const wasRewound = timeline.playhead < timeline.nodes.length;

  pushUndoSnapshot();
  const { next, insertedIndex, reSimulatedCount } = insertActionAtPlayhead(
    timeline,
    runAction,
    true
  );
  timeline = next;

  const result = simulateWash(startBoard, runAction);
  const hasDeepResult = result.nextBoard.cells.some((c) => c.B >= 2 || c.P >= 2 || c.Y >= 2);
  sound.playWash(runAction.solvent === 'ethanol', result.hitAnyWax, hasDeepResult);

  if (wasRewound && reSimulatedCount > 0) {
    syncDerivedBoard();
    flashStatus(
      `Inserted ${SOLVENT_META[runAction.solvent].formula}${DIR_META[runAction.dir].arrow} at #${
        insertedIndex + 1
      } · re-simulated ${reSimulatedCount} later ${reSimulatedCount === 1 ? 'step' : 'steps'}`
    );
    evaluatePlayheadSolve(true);
    scheduleRender();
    return;
  }

  activeAnimation = {
    run: runAction,
    motions: result.motions,
    nextBoard: result.nextBoard,
    startTime: performance.now(),
    sweepDurationMs: 420,
    fadeDurationMs: 200,
    settled: false,
  };

  syncDynamicUI();
  scheduleRender();
}

/**
 * Derive solved UI strictly from the current playhead state.
 * - When playhead board matches target (and not editing a node): show Win Banner, close Notes, record completion.
 * - When rewound or modified to an unsolved board: immediately hide Win Banner & restore controls!
 */
function evaluatePlayheadSolve(allowFanfare: boolean): void {
  const solvedAtPlayhead = isPlayheadSolved();

  if (solvedAtPlayhead && editingNodeIndex === null) {
    const sig = getPlayheadProgramSignature();
    const isFreshSolve = sig !== celebratedSignature;
    const moves = timeline.playhead;
    const par = currentLevel.canonicalSolution.length;

    if (isFreshSolve) {
      const prevNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      recordCompletion(saveState, currentLevel.id, moves);
      const newNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      lastUnlockedChapterNotice =
        newNaturalChapter > prevNaturalChapter ? newNaturalChapter : null;
      celebratedSignature = sig;

      if (allowFanfare) {
        solvedPulseAt = performance.now();
        sound.playWin();
      }
    }

    // Close open auxiliary drawers cleanly on solve
    notesDrawerOpen = false;
    hoverCell = null;
    hoveredDir = null;
    pendingDotTap = null;
    ghostPinMode = false;
    ghostPin = null;
    hintBanner.classList.add('hidden');

    populateWinBanner(moves, par);
    winBanner.classList.remove('hidden');
  } else {
    winBanner.classList.add('hidden');
    if (!solvedAtPlayhead && timeline.playhead === timeline.nodes.length) {
      // Program end is no longer solved (e.g. after editing/deleting/undoing)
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
    ? ` · Chapter ${lastUnlockedChapterNotice} & Guide unlocked`
    : campaignDone
      ? ` · All ${CAMPAIGN_LEVELS.length} sheets matched`
      : '';

  // Unified consistent vocabulary across all solves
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
// TIMELINE SCRUBBING, EDITING & PERSISTENT DISCOVERY NOTES
// ============================================================================
function setPlayhead(targetStep: number, keepEditing = false): void {
  if (isWashSweeping()) return;
  activeAnimation = null;
  if (!keepEditing) editingNodeIndex = null;
  timeline = scrubPlayhead(timeline, targetStep);
  syncDerivedBoard();
  evaluatePlayheadSolve(false);
  scheduleRender();
}

function openNodeEditor(index: number): void {
  if (isWashSweeping()) return;
  if (index < 0 || index >= timeline.nodes.length) return;
  activeAnimation = null;

  if (editingNodeIndex === index) {
    editingNodeIndex = null;
    evaluatePlayheadSolve(false);
    scheduleRender();
    return;
  }

  editingNodeIndex = index;
  ghostPinMode = false;
  notesDrawerOpen = false;

  // Rewind paper cleanly to immediately after this step (spots un-separate, late drops vanish)
  timeline = scrubPlayhead(timeline, index + 1);
  syncDerivedBoard();
  evaluatePlayheadSolve(false);
  scheduleRender();
}

function addDiscoveryNote(text: string): void {
  const res = addSavedNote(saveState, text, noteSaveScope, currentLevel.id);
  if (!res.added) {
    if (text.trim()) flashStatus('Note already saved.');
    return;
  }
  renderNotesPanel();
  syncLabToolPills();
}

function removeDiscoveryNote(id: string, scope: 'global' | 'level'): void {
  removeSavedNote(saveState, id, scope, currentLevel.id);
  renderNotesPanel();
  syncLabToolPills();
}

// ============================================================================
// UI RENDERING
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

  const solventOrder = SOLVENT_META[selectedSolvent].order;
  const disabled = isSheetLockedSolved() || isWashSweeping();

  for (const inkId of currentLevel.inks) {
    const meta = INK_META[inkId];
    const isActive = inkId === selectedInk;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `btn-ink-${inkId}`;
    btn.className = `ink-bottle-btn${isActive ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    btn.disabled = disabled;

    // Clean pigment recipe pips (shapes ordered slow→fast; speeds live in the single Solvent Strip!)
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
      if (isSheetLockedSolved() || isWashSweeping()) return;
      selectedInk = inkId;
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

function updateTimelineScrollAffordance(): void {
  const maxScroll = timelineNodesEl.scrollWidth - timelineNodesEl.clientWidth;
  timelineTrackWrapEl.classList.toggle('has-overflow-left', timelineNodesEl.scrollLeft > 4);
  timelineTrackWrapEl.classList.toggle(
    'has-overflow-right',
    maxScroll > 4 && timelineNodesEl.scrollLeft < maxScroll - 4
  );
}

function renderTimelineUI(): void {
  const count = timeline.nodes.length;
  const playhead = timeline.playhead;

  if (count === 0) {
    timelineEmptyMsgEl.classList.remove('hidden');
    timelineControlsEl.classList.add('hidden');
    timelineScrubberRowEl.classList.add('hidden');
    timelineEditBarEl.classList.add('hidden');
    return;
  }

  timelineEmptyMsgEl.classList.add('hidden');
  timelineControlsEl.classList.remove('hidden');

  const sweeping = isWashSweeping();
  btnStepBack.disabled = playhead <= 0 || sweeping;
  btnStepFwd.disabled = playhead >= count || sweeping;

  timelineNodesEl.innerHTML = '';

  // Step 0 origin marker
  const startBtn = document.createElement('button');
  startBtn.type = 'button';
  startBtn.className = `tl-node tl-origin${playhead === 0 ? ' is-head' : ''}`;
  startBtn.textContent = '0';
  startBtn.title = 'Rewind to blank sheet';
  startBtn.setAttribute('aria-label', 'Rewind to step 0 (blank sheet)');
  startBtn.addEventListener('click', () => setPlayhead(0));
  timelineNodesEl.appendChild(startBtn);

  timeline.nodes.forEach((node, idx) => {
    const stepNum = idx + 1;
    const isPast = stepNum <= playhead;
    const isHead = stepNum === playhead;
    const isEditing = editingNodeIndex === idx;

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.setAttribute('role', 'listitem');
    const act = node.action;
    const typeClass = act.type === 'dot' ? 'tl-dot' : `tl-run-${act.solvent}`;
    chip.className = `tl-node ${typeClass}${isPast ? ' is-applied' : ' is-future'}${
      isHead ? ' is-head' : ''
    }${isEditing ? ' is-editing' : ''}`;

    if (act.type === 'dot') {
      const im = INK_META[act.ink];
      chip.innerHTML = `
        <span class="tl-swatch" style="background:${im.swatchColor}"></span>
        <span>${stepNum}·${im.shortName} ${formatCoord(act.x, act.y)}</span>
        ${node.note ? '<span class="tl-note-pip" title="' + escapeAttr(node.note) + '"></span>' : ''}
      `;
      chip.title = node.note
        ? `Step ${stepNum}: ${im.name} at ${formatCoord(act.x, act.y)} — "${node.note}" (tap to rewind & edit)`
        : `Step ${stepNum}: ${im.name} at ${formatCoord(act.x, act.y)} (tap to rewind & edit)`;
    } else {
      const sm = SOLVENT_META[act.solvent];
      const dm = DIR_META[act.dir];
      const shortSolv = act.solvent === 'water' ? 'W' : 'E';
      chip.innerHTML = `
        <span>${stepNum}·${shortSolv}${dm.arrow}</span>
        ${node.note ? '<span class="tl-note-pip" title="' + escapeAttr(node.note) + '"></span>' : ''}
      `;
      chip.title = node.note
        ? `Step ${stepNum}: ${sm.name} ${dm.arrow} — "${node.note}" (tap to rewind & edit)`
        : `Step ${stepNum}: ${sm.name} ${dm.arrow} (tap to rewind & edit)`;
    }

    // Always allow rewinding & editing any step (including from a solved sheet!)
    chip.addEventListener('click', () => {
      openNodeEditor(idx);
    });

    timelineNodesEl.appendChild(chip);
  });

  // Ensure the active playhead node stays visible inside the horizontal track & update edge fades
  requestAnimationFrame(() => {
    const activeHead = timelineNodesEl.querySelector<HTMLElement>('.tl-node.is-head');
    if (activeHead && timelineNodesEl.scrollWidth > timelineNodesEl.clientWidth) {
      activeHead.scrollIntoView({ inline: 'nearest', block: 'nearest' });
    }
    updateTimelineScrollAffordance();
  });

  // Scrubber slider (always shown inline once >= 1 move exists)
  timelineScrubberRowEl.classList.remove('hidden');
  timelineSliderEl.min = '0';
  timelineSliderEl.max = String(count);
  timelineSliderEl.value = String(playhead);
  const rewound = playhead < count;
  scrubberStatusEl.textContent = rewound
    ? `Rewound ${playhead}/${count}`
    : `Step ${playhead}/${count}`;
  scrubberStatusEl.classList.toggle('is-rewound', rewound);
  btnJumpLive.classList.toggle('hidden', !rewound);

  // Contextual Node Editor
  renderTimelineEditBar();
}

function escapeAttr(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

function renderTimelineEditBar(): void {
  if (
    editingNodeIndex === null ||
    editingNodeIndex < 0 ||
    editingNodeIndex >= timeline.nodes.length
  ) {
    timelineEditBarEl.classList.add('hidden');
    return;
  }

  const idx = editingNodeIndex;
  const node = timeline.nodes[idx];
  const act = node.action;
  timelineEditBarEl.classList.remove('hidden');
  editNodeControlsEl.innerHTML = '';

  if (act.type === 'dot') {
    const im = INK_META[act.ink];
    editNodeTitleEl.textContent = `#${idx + 1} ${im.shortName} ${formatCoord(act.x, act.y)}`;
    editHintInlineEl.textContent = 'Tap paper to move';

    if (currentLevel.inks.length > 1) {
      for (const inkId of currentLevel.inks) {
        const meta = INK_META[inkId];
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `edit-choice-btn${inkId === act.ink ? ' active' : ''}`;
        b.innerHTML = `<span class="tl-swatch" style="background:${meta.swatchColor}"></span>${meta.shortName}`;
        b.addEventListener('click', () => {
          if (inkId === act.ink) return;
          pushUndoSnapshot();
          const { next, reSimulatedCount } = updateDotNode(timeline, idx, { ink: inkId }, true);
          timeline = next;
          editingNodeIndex = null;
          syncDerivedBoard();
          sound.playDot(false);
          if (reSimulatedCount > 0) {
            flashStatus(
              `Swapped #${idx + 1} to ${meta.name} · re-simulated ${reSimulatedCount} later ${
                reSimulatedCount === 1 ? 'step' : 'steps'
              }`
            );
          }
          evaluatePlayheadSolve(true);
          scheduleRender();
        });
        editNodeControlsEl.appendChild(b);
      }
    }
  } else {
    const sm = SOLVENT_META[act.solvent];
    const dm = DIR_META[act.dir];
    editNodeTitleEl.textContent = `#${idx + 1} · ${sm.name} ${dm.arrow}`;
    editHintInlineEl.textContent = 'Edit wash & re-simulate';

    if (currentLevel.solvents.length > 1) {
      for (const solv of currentLevel.solvents) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `edit-choice-btn${solv === act.solvent ? ' active' : ''}`;
        b.textContent = SOLVENT_META[solv].formula;
        b.addEventListener('click', () => {
          if (solv === act.solvent) return;
          pushUndoSnapshot();
          const { next, reSimulatedCount } = updateRunNode(timeline, idx, { solvent: solv }, true);
          timeline = next;
          editingNodeIndex = null;
          syncDerivedBoard();
          sound.playWash(solv === 'ethanol', false, false);
          if (reSimulatedCount > 0) {
            flashStatus(
              `Changed #${idx + 1} to ${SOLVENT_META[solv].name} · re-simulated ${reSimulatedCount} later ${
                reSimulatedCount === 1 ? 'step' : 'steps'
              }`
            );
          }
          evaluatePlayheadSolve(true);
          scheduleRender();
        });
        editNodeControlsEl.appendChild(b);
      }
    }

    if (currentLevel.directions.length > 1) {
      // Grouped horizontally then vertically (← → ↑ ↓) for effortless scanning
      for (const d of ['W', 'E', 'N', 'S'] as Direction[]) {
        if (!currentLevel.directions.includes(d)) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `edit-choice-btn${d === act.dir ? ' active' : ''}`;
        b.textContent = DIR_META[d].arrow;
        b.title = `Change direction to ${DIR_META[d].label}`;
        b.addEventListener('click', () => {
          if (d === act.dir) return;
          pushUndoSnapshot();
          const { next, reSimulatedCount } = updateRunNode(timeline, idx, { dir: d }, true);
          timeline = next;
          editingNodeIndex = null;
          syncDerivedBoard();
          sound.playWash(act.solvent === 'ethanol', false, false);
          if (reSimulatedCount > 0) {
            flashStatus(
              `Changed #${idx + 1} to ${DIR_META[d].arrow} · re-simulated ${reSimulatedCount} later ${
                reSimulatedCount === 1 ? 'step' : 'steps'
              }`
            );
          }
          evaluatePlayheadSolve(true);
          scheduleRender();
        });
        editNodeControlsEl.appendChild(b);
      }
    }
  }

  if (document.activeElement !== editNodeNoteInputEl) {
    editNodeNoteInputEl.value = node.note ?? '';
  }
}

function renderGhostPinBar(): void {
  if (isSheetLockedSolved() || (!ghostPinMode && !ghostPin)) {
    ghostPinBarEl.classList.add('hidden');
    return;
  }
  ghostPinBarEl.classList.remove('hidden');
  if (ghostPin) {
    const desc = describeGhostPinDiscovery(ghostPin, getEffectivePreviewRun());
    ghostPinCopyEl.textContent = `Pin: ${desc}`;
    btnSavePinNote.classList.remove('hidden');
    btnCommitPin.classList.remove('hidden');
    btnClearPin.textContent = 'Clear';
  } else {
    ghostPinCopyEl.textContent = `Pin mode · Tap an open cell to test ${INK_META[selectedInk].name}`;
    btnSavePinNote.classList.add('hidden');
    btnCommitPin.classList.add('hidden');
    btnClearPin.textContent = 'Done';
  }
}

function renderNotesPanel(): void {
  notesPanelEl.classList.toggle('hidden', !notesDrawerOpen);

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
    empty.textContent = 'Notes persist across sheets & reloads.';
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
    delBtn.addEventListener('click', () => removeDiscoveryNote(entry.note.id, entry.scope));

    chip.appendChild(textSpan);
    chip.appendChild(delBtn);
    notesChipsRowEl.appendChild(chip);
  }
}

function syncLabToolPills(): void {
  const solvedLocked = isSheetLockedSolved();
  const sweeping = isWashSweeping();

  btnGhostPin.setAttribute('aria-pressed', String(ghostPinMode || ghostPin !== null));
  btnGhostPin.classList.toggle('active', (ghostPinMode || ghostPin !== null) && !solvedLocked);
  btnGhostPin.disabled = solvedLocked || sweeping;

  const visibleCount = getVisibleNotesForLevel(saveState, currentLevel.id).length;
  btnNotesToggle.setAttribute('aria-expanded', String(notesDrawerOpen));
  btnNotesToggle.classList.toggle('active', notesDrawerOpen);
  notesCountBadgeEl.textContent = String(visibleCount);
  notesCountBadgeEl.classList.toggle('hidden', visibleCount === 0);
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
    cellInspectorEl.textContent = `${coord} · Wax barrier — pigments stop dead before wax`;
    return;
  }

  const live = board.cells[idx];
  const target = targetBoard.cells[idx];
  const hasTarget = cellTotal(target) > 0;
  const isMatch = hasTarget && cellsEqual(live, target);

  if (isSheetLockedSolved()) {
    cellInspectorEl.textContent = `${coord} · Matched: ${describeCellState(live)}`;
  } else if (hasTarget) {
    cellInspectorEl.textContent = `${coord} · Paper: ${describeCellState(live)} · Target: ${describeCellState(target)}${isMatch ? ' ✓' : ''}`;
  } else {
    cellInspectorEl.textContent = `${coord} · ${describeCellState(live)}`;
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

function syncDynamicUI(): void {
  const count = timeline.nodes.length;
  const playhead = timeline.playhead;
  const rewound = count > 0 && playhead < count;
  const solvedLocked = isSheetLockedSolved();
  const sweeping = isWashSweeping();

  // Playhead-aware Moves counter ("Step 1/2 · Moves 2" while rewound, "Moves 2" when live)
  if (rewound) {
    const html = `Step <strong>${playhead}/${count}</strong> · Moves <strong>${count}</strong>`;
    movesTextEl.innerHTML = html;
    movesTextMobileEl.innerHTML = html;
  } else {
    const html = `Moves <strong>${count}</strong>`;
    movesTextEl.innerHTML = html;
    movesTextMobileEl.innerHTML = html;
  }
  movesReadoutEl.classList.toggle('is-rewound', rewound);
  movesReadoutMobileEl.classList.toggle('is-rewound', rewound);

  const prog = saveState.levels[currentLevel.id];
  const par = currentLevel.canonicalSolution.length;
  if (prog?.completed) {
    const parText = `Best ${prog.bestMoves} · Par ${par}${prog.bestMoves <= par ? ' ★' : ''}`;
    parPillEl.classList.remove('hidden');
    parPillEl.textContent = parText;
    // Hide compact Par pill on mobile while rewound so "Step X/Y · Moves Y" never crowds header
    parPillMobileEl.classList.toggle('hidden', rewound);
    parPillMobileEl.textContent = `Par ${par}${prog.bestMoves <= par ? ' ★' : ''}`;
  } else {
    parPillEl.classList.add('hidden');
    parPillMobileEl.classList.add('hidden');
  }

  paperSheetEl.classList.toggle('is-solved', solvedLocked);
  paperSheetEl.classList.toggle('is-pin-mode', ghostPinMode && !solvedLocked);
  controlsColumnEl.classList.toggle('is-solved', solvedLocked);

  btnUndo.disabled = undoStack.length === 0 || sweeping;
  btnReset.disabled = (count === 0 && !ghostPin && !ghostPinMode) || sweeping;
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
    btnPreviewToggle.title = 'Landing preview is locked off during Chapter 9 Mastery';
  } else {
    previewToggleLabelEl.textContent = 'Preview';
    btnPreviewToggle.title = 'Toggle landing preview markers (P)';
  }

  if (solvedLocked) {
    inkPanelHintEl.textContent = 'Rewind timeline to edit';
    washPreviewStatusEl.textContent = 'Sheet matched';
  } else if (ghostPinMode) {
    inkPanelHintEl.textContent = 'Pin mode (non-committing)';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Preview locked'
      : 'Pin tests single drop';
  } else if (editingNodeIndex !== null) {
    inkPanelHintEl.textContent = `Editing step #${editingNodeIndex + 1}`;
    washPreviewStatusEl.textContent = 'Re-simulates later steps';
  } else {
    inkPanelHintEl.textContent = 'Tap paper to place';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Preview locked'
      : showFullLandingPreview
        ? 'Preview ON'
        : 'Intuition mode';
  }

  const controlsDisabled = solvedLocked || sweeping;

  washCardEl.classList.toggle('is-ethanol', selectedSolvent === 'ethanol');
  btnSolventWater.classList.toggle('active', selectedSolvent === 'water');
  btnSolventWater.setAttribute('aria-checked', String(selectedSolvent === 'water'));
  btnSolventWater.disabled = controlsDisabled;
  btnSolventEthanol.classList.toggle('active', selectedSolvent === 'ethanol');
  btnSolventEthanol.setAttribute('aria-checked', String(selectedSolvent === 'ethanol'));
  btnSolventEthanol.disabled = controlsDisabled;

  const dirButtons: Direction[] = ['N', 'W', 'E', 'S'];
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
    runWashLabelEl.textContent = `Washing ${dMeta.arrow}…`;
    runWashSubEl.textContent = 'Separating pigments';
    btnRunWash.disabled = true;
  } else if (solvedLocked) {
    runWashLabelEl.textContent = 'Sheet Matched ✓';
    runWashSubEl.textContent = 'Rewind timeline to edit or Replay';
    btnRunWash.disabled = true;
  } else {
    runWashLabelEl.textContent = `Run ${sMeta.name} ${dMeta.arrow}`;
    runWashSubEl.textContent = `Soak from ${dMeta.fromEdge} edge · Space`;
    btnRunWash.disabled = !boardHasAnyPigment(board);
  }

  renderInkTray();
  renderTimelineUI();
  renderGhostPinBar();
  renderNotesPanel();
  syncLabToolPills();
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

function syncAllUI(): void {
  levelCrumbEl.textContent = `${currentLevel.id} · ${currentLevel.title}`;
  if (currentLevel.isInterlude) {
    chapterKickerEl.textContent = isChapterNameRevealed(saveState, 7)
      ? 'Interlude · After Timing'
      : 'Interlude';
  } else {
    const chLabel = isChapterNameRevealed(saveState, currentLevel.chapter)
      ? currentLevel.chapterTitle
      : getNeutralChapterName(currentLevel.chapter);
    chapterKickerEl.textContent = `Chapter ${currentLevel.chapter} · ${chLabel}`;
  }
  levelTitleEl.textContent = currentLevel.title;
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
    currentLevel.chapter >= 4 ||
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
// PROGRESSIVE HINTS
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
// CAMPAIGN LEVEL MAP MODAL (NEUTRAL UNREACHED NAMES + SCROLL TO CURRENT + FREE PLAY)
// ============================================================================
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
      const displayTitle = nameRevealed
        ? levels[0].chapterTitle
        : getNeutralChapterName(chNum);
      const masteryTag = chNum === 9 && nameRevealed ? ' · Preview Locked' : '';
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

    // Post-Timing Interlude cleanly right after Chapter 6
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
}

function buildLevelTile(lvl: LevelDef, unlocked: boolean): HTMLButtonElement {
  const prog = saveState.levels[lvl.id];
  const par = lvl.canonicalSolution.length;
  const tile = document.createElement('button');
  tile.type = 'button';

  if (unlocked) {
    tile.className = `level-tile${lvl.id === currentLevel.id ? ' current' : ''}${
      prog?.completed ? ' solved' : ''
    }${lvl.isInterlude ? ' is-interlude' : ''}`;
    const statusHtml = prog?.completed
      ? `<span class="tile-status">${prog.bestMoves}/${par}${prog.bestMoves <= par ? ' ★' : ' ✓'}</span>`
      : `<span></span>`;
    tile.innerHTML = `
      <div class="tile-top"><span>${lvl.id}</span>${statusHtml}</div>
      <div class="tile-title">${lvl.title}</div>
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
  renderLevelsModal();
  levelsModal.classList.remove('hidden');

  // Reopen scrolled directly to the active sheet
  requestAnimationFrame(() => {
    const currentTile = levelsGridContainer.querySelector<HTMLElement>('.level-tile.current');
    if (currentTile) {
      currentTile.scrollIntoView({ block: 'center', behavior: 'auto' });
    }
  });
}

function closeLevelsModal(): void {
  freeplayConfirmEl.classList.add('hidden');
  levelsModal.classList.add('hidden');
}

// ============================================================================
// PROGRESS-GATED FIELD GUIDE MODAL (CHAPTERS 1–9, SPOILER-SAFE IN FREE PLAY)
// ============================================================================
function renderGuideModalContent(): void {
  const guideCh = getGuideUnlockedChapter(saveState);
  const unlockedCount = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= guideCh).length;

  guideProgressSummaryEl.textContent = saveState.freePlaySpoilersUnlocked
    ? `${unlockedCount} of ${GUIDE_MECHANISMS.length} mechanisms unlocked (spoilers enabled)`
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

  // Optional spoiler opt-in bar only when Free Play is active without spoilers
  const showSpoilerOptIn =
    saveState.freePlayUnlocked &&
    !saveState.freePlaySpoilersUnlocked &&
    unlockedCount < GUIDE_MECHANISMS.length;
  guideSpoilersBarEl.classList.toggle('hidden', !showSpoilerOptIn);
  guideSpoilersConfirmEl.classList.add('hidden');
  btnGuideSpoilersReveal.classList.remove('hidden');

  guideShortcutsRowEl.innerHTML = buildUnlockedShortcutsHtml(guideCh);
}

function openGuideModal(): void {
  closeToolsPopover();
  renderGuideModalContent();
  guideModal.classList.remove('hidden');
}

function closeGuideModal(): void {
  guideSpoilersConfirmEl.classList.add('hidden');
  guideModal.classList.add('hidden');
}

// ============================================================================
// EVENT LISTENERS (SCROLL-SAFE TOUCH, MOUSE, TIMELINE, NOTES & KEYBOARD)
// ============================================================================
function getCanvasCellFromPointer(ev: PointerEvent): { x: number; y: number } | null {
  const rect = paperCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const geom = computeBoardGeometry(rect.width, rect.height, board.width, board.height);
  const px = ev.clientX - rect.left;
  const py = ev.clientY - rect.top;
  return pixelToCell(px, py, geom, board.width, board.height);
}

window.addEventListener(
  'scroll',
  () => {
    lastScrollAt = performance.now();
    if (pendingDotTap) {
      pendingDotTap.canceled = true;
    }
  },
  { passive: true }
);

paperCanvas.addEventListener('pointerdown', (ev) => {
  closeToolsPopover();
  if (ev.button !== 0 && ev.pointerType === 'mouse') return;
  if (isSheetLockedSolved() || isWashSweeping()) return;

  activePointerIds.add(ev.pointerId);
  if (activePointerIds.size > 1) {
    if (pendingDotTap) pendingDotTap.canceled = true;
    pendingDotTap = null;
    return;
  }

  const cell = getCanvasCellFromPointer(ev);
  if (!cell || board.wax[cell.y * board.width + cell.x]) {
    pendingDotTap = null;
    return;
  }

  pendingDotTap = {
    pointerId: ev.pointerId,
    pointerType: ev.pointerType,
    startX: ev.clientX,
    startY: ev.clientY,
    startScrollX: window.scrollX,
    startScrollY: window.scrollY,
    cell,
    canceled: false,
  };
});

paperCanvas.addEventListener('pointermove', (ev) => {
  if (pendingDotTap && ev.pointerId === pendingDotTap.pointerId && !pendingDotTap.canceled) {
    const movedPx = Math.hypot(
      ev.clientX - pendingDotTap.startX,
      ev.clientY - pendingDotTap.startY
    );
    const scrolled =
      Math.abs(window.scrollX - pendingDotTap.startScrollX) > 1 ||
      Math.abs(window.scrollY - pendingDotTap.startScrollY) > 1;
    if (movedPx > TAP_MOVE_THRESHOLD_PX || scrolled) {
      pendingDotTap.canceled = true;
    }
  }

  if (ev.pointerType === 'touch') return;
  const cell = getCanvasCellFromPointer(ev);
  const changed = cell?.x !== hoverCell?.x || cell?.y !== hoverCell?.y;
  if (changed) {
    hoverCell = cell;
    updateCellInspector();
    scheduleRender();
  }
});

paperCanvas.addEventListener('pointercancel', (ev) => {
  activePointerIds.delete(ev.pointerId);
  if (pendingDotTap?.pointerId === ev.pointerId) {
    pendingDotTap = null;
  }
});

paperCanvas.addEventListener('pointerup', (ev) => {
  activePointerIds.delete(ev.pointerId);
  if (!pendingDotTap || pendingDotTap.pointerId !== ev.pointerId) return;

  const tap = pendingDotTap;
  pendingDotTap = null;

  if (tap.canceled || isSheetLockedSolved() || isWashSweeping()) return;

  const movedPx = Math.hypot(ev.clientX - tap.startX, ev.clientY - tap.startY);
  const scrolled =
    Math.abs(window.scrollX - tap.startScrollX) > 1 ||
    Math.abs(window.scrollY - tap.startScrollY) > 1;
  const recentScroll = performance.now() - lastScrollAt < 120;
  if (movedPx > TAP_MOVE_THRESHOLD_PX || scrolled || recentScroll) return;

  const endCell = getCanvasCellFromPointer(ev);
  if (!endCell || endCell.x !== tap.cell.x || endCell.y !== tap.cell.y) return;

  hoverCell = ev.pointerType === 'mouse' ? endCell : null;
  performDot(endCell.x, endCell.y);
});

window.addEventListener('pointerup', (ev) => {
  activePointerIds.delete(ev.pointerId);
  if (pendingDotTap?.pointerId === ev.pointerId) {
    pendingDotTap = null;
  }
});

window.addEventListener('pointercancel', (ev) => {
  activePointerIds.delete(ev.pointerId);
  if (pendingDotTap?.pointerId === ev.pointerId) {
    pendingDotTap = null;
  }
});

paperCanvas.addEventListener('pointerleave', () => {
  if (hoverCell !== null) {
    hoverCell = null;
    updateCellInspector();
    scheduleRender();
  }
});

// Solvent switching
btnSolventWater.addEventListener('click', () => {
  if (isSheetLockedSolved() || isWashSweeping()) return;
  selectedSolvent = 'water';
  syncDynamicUI();
  scheduleRender();
});

btnSolventEthanol.addEventListener('click', () => {
  if (isSheetLockedSolved() || isWashSweeping()) return;
  if (!currentLevel.solvents.includes('ethanol')) return;
  selectedSolvent = 'ethanol';
  syncDynamicUI();
  scheduleRender();
});

// Direction buttons
for (const dir of ['N', 'W', 'E', 'S'] as Direction[]) {
  const btn = $<HTMLButtonElement>(`btn-dir-${dir}`);
  btn.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'mouse' && !isSheetLockedSolved()) {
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
    if (isSheetLockedSolved() || isWashSweeping()) return;
    if (!currentLevel.directions.includes(dir)) return;
    selectedDir = dir;
    hoveredDir = null;
    syncDynamicUI();
    scheduleRender();
  });
}

btnRunWash.addEventListener('click', () => performWash());

// Timeline scrubbing, overflow affordance & editing listeners
timelineNodesEl.addEventListener('scroll', updateTimelineScrollAffordance, { passive: true });
btnStepBack.addEventListener('click', () => setPlayhead(timeline.playhead - 1));
btnStepFwd.addEventListener('click', () => setPlayhead(timeline.playhead + 1));
btnJumpLive.addEventListener('click', () => setPlayhead(timeline.nodes.length));
timelineSliderEl.addEventListener('input', () => {
  setPlayhead(Number(timelineSliderEl.value));
});

btnDeleteNode.addEventListener('click', () => {
  if (editingNodeIndex === null || isWashSweeping()) return;
  const idx = editingNodeIndex;
  pushUndoSnapshot();
  const { next, reSimulatedCount } = deleteTimelineNode(timeline, idx);
  timeline = next;
  editingNodeIndex = null;
  syncDerivedBoard();
  sound.playUndo();
  if (reSimulatedCount > 0) {
    flashStatus(
      `Removed step #${idx + 1} · re-simulated ${reSimulatedCount} remaining ${
        reSimulatedCount === 1 ? 'step' : 'steps'
      }`
    );
  }
  evaluatePlayheadSolve(true);
  scheduleRender();
});

btnCloseEdit.addEventListener('click', () => {
  editingNodeIndex = null;
  setPlayhead(timeline.nodes.length);
});

editNodeNoteInputEl.addEventListener('input', () => {
  if (editingNodeIndex === null) return;
  timeline = annotateTimelineNode(timeline, editingNodeIndex, editNodeNoteInputEl.value);
  renderTimelineUI();
});

// Ghost Pin listeners
btnGhostPin.addEventListener('click', () => {
  if (isSheetLockedSolved() || isWashSweeping()) return;
  editingNodeIndex = null;
  if (ghostPinMode || ghostPin) {
    ghostPinMode = false;
    ghostPin = null;
  } else {
    ghostPinMode = true;
    notesDrawerOpen = false;
  }
  syncDynamicUI();
  scheduleRender();
});

btnSavePinNote.addEventListener('click', () => {
  if (!ghostPin) return;
  const desc = describeGhostPinDiscovery(ghostPin, getEffectivePreviewRun());
  addDiscoveryNote(desc);
  flashStatus(
    `Saved to ${noteSaveScope === 'global' ? 'Notebook' : `Sheet ${currentLevel.id}`}: ${desc}`
  );
});

btnCommitPin.addEventListener('click', () => {
  if (!ghostPin || isSheetLockedSolved() || isWashSweeping()) return;
  const { ink, x, y } = ghostPin;
  selectedInk = ink;
  ghostPin = null;
  ghostPinMode = false;
  performDot(x, y);
});

btnClearPin.addEventListener('click', () => {
  ghostPin = null;
  ghostPinMode = false;
  syncDynamicUI();
  scheduleRender();
});

// Persistent Discovery Notes listeners
btnNotesToggle.addEventListener('click', () => {
  notesDrawerOpen = !notesDrawerOpen;
  if (notesDrawerOpen) {
    editingNodeIndex = null;
    ghostPinMode = false;
  }
  renderNotesPanel();
  renderTimelineEditBar();
  renderGhostPinBar();
  syncLabToolPills();
  if (notesDrawerOpen) {
    noteInputEl.focus();
  }
});

btnCloseNotes.addEventListener('click', () => {
  notesDrawerOpen = false;
  renderNotesPanel();
  syncLabToolPills();
});

btnNoteScopeGlobal.addEventListener('click', () => {
  noteSaveScope = 'global';
  renderNotesPanel();
});

btnNoteScopeLevel.addEventListener('click', () => {
  noteSaveScope = 'level';
  renderNotesPanel();
});

btnQuickRecord.addEventListener('click', () => {
  if (ghostPin) {
    addDiscoveryNote(describeGhostPinDiscovery(ghostPin, getEffectivePreviewRun()));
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

// Topbar & Tools Popover actions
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
    flashStatus('Landing preview is locked off during Chapter 9 Mastery.');
    return;
  }
  showFullLandingPreview = !showFullLandingPreview;
  syncDynamicUI();
  scheduleRender();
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

btnLevels.addEventListener('click', openLevelsModal);
btnCloseLevels.addEventListener('click', closeLevelsModal);
levelsModal.addEventListener('click', (ev) => {
  if (ev.target === levelsModal) closeLevelsModal();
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

btnGuide.addEventListener('click', openGuideModal);
btnCloseGuide.addEventListener('click', closeGuideModal);
guideModal.addEventListener('click', (ev) => {
  if (ev.target === guideModal) closeGuideModal();
});

btnGuideSpoilersReveal.addEventListener('click', () => {
  btnGuideSpoilersReveal.classList.add('hidden');
  guideSpoilersConfirmEl.classList.remove('hidden');
});

btnGuideSpoilersCancel.addEventListener('click', () => {
  guideSpoilersConfirmEl.classList.add('hidden');
  btnGuideSpoilersReveal.classList.remove('hidden');
});

btnGuideSpoilersConfirm.addEventListener('click', () => {
  saveState.freePlaySpoilersUnlocked = true;
  writeSave(saveState);
  syncAllUI();
  renderGuideModalContent();
});

// Keyboard shortcuts (includes timeline scrubbing [/] and Notes L!)
window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tag = (ev.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (ev.key === 'Escape') {
      (ev.target as HTMLElement).blur();
      if (ev.target === noteInputEl && notesDrawerOpen) {
        notesDrawerOpen = false;
        renderNotesPanel();
        syncLabToolPills();
      }
    }
    return;
  }

  if (ev.key === 'Escape') {
    closeToolsPopover();
    closeLevelsModal();
    closeGuideModal();
    if (notesDrawerOpen) {
      notesDrawerOpen = false;
      renderNotesPanel();
      syncLabToolPills();
    } else if (editingNodeIndex !== null) {
      editingNodeIndex = null;
      setPlayhead(timeline.nodes.length);
    } else if (ghostPinMode || ghostPin) {
      ghostPinMode = false;
      ghostPin = null;
      syncDynamicUI();
      scheduleRender();
    }
    return;
  }
  if (!levelsModal.classList.contains('hidden') || !guideModal.classList.contains('hidden')) {
    return;
  }

  const key = ev.key.toLowerCase();
  if (key === 'z') {
    ev.preventDefault();
    undoMove();
  } else if (key === 'r') {
    ev.preventDefault();
    resetLevel();
  } else if (key === 'h') {
    ev.preventDefault();
    btnHint.click();
  } else if (key === 'l') {
    ev.preventDefault();
    btnNotesToggle.click();
  } else if (ev.key === '[' && timeline.nodes.length > 0) {
    ev.preventDefault();
    setPlayhead(timeline.playhead - 1);
  } else if (ev.key === ']' && timeline.nodes.length > 0) {
    ev.preventDefault();
    setPlayhead(timeline.playhead + 1);
  } else if (ev.key === 'Home' && timeline.nodes.length > 0) {
    ev.preventDefault();
    setPlayhead(0);
  } else if (ev.key === 'End' && timeline.nodes.length > 0) {
    ev.preventDefault();
    setPlayhead(timeline.nodes.length);
  } else if (key === 'p') {
    ev.preventDefault();
    if (isPreviewLockedOff(currentLevel)) {
      flashStatus('Landing preview is locked off during Chapter 9 Mastery.');
      return;
    }
    btnPreviewToggle.click();
  } else if (key === 'n') {
    ev.preventDefault();
    btnGhostPin.click();
  } else if (isSheetLockedSolved() || isWashSweeping()) {
    return;
  } else if (key === '1' && currentLevel.inks.includes('K')) {
    selectedInk = 'K';
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'K' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '2' && currentLevel.inks.includes('G')) {
    selectedInk = 'G';
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'G' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '3' && currentLevel.inks.includes('V')) {
    selectedInk = 'V';
    if (ghostPin) ghostPin = { ...ghostPin, ink: 'V' };
    syncDynamicUI();
    scheduleRender();
  } else if (key === '4' && currentLevel.inks.includes('O')) {
    selectedInk = 'O';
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

// Resize observer (automatically re-renders canvas & timeline fades when panels resize board!)
const resizeObserver = new ResizeObserver(() => {
  renderTargetPanels();
  updateTimelineScrollAffordance();
  scheduleRender();
});
resizeObserver.observe(paperCanvas);
resizeObserver.observe(targetCanvasDesktop);
resizeObserver.observe(targetCanvasMobile);
resizeObserver.observe(timelineNodesEl);

// Boot
loadLevel(resolveInitialLevelIndex(), false);
