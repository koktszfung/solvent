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
  PIGMENT_SPEED,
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
  deriveFinalBoard,
  insertActionAtPlayhead,
  isTimelineSolved,
  scrubPlayhead,
  updateDotNode,
  updateRunNode,
} from './engine/timeline';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActiveWashAnimation,
  BoardGeometry,
  DotRipple,
  GhostPin,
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
  getHighestUnlockedChapter,
  getInterludeAfterChapter,
  isChapterUnlocked,
  isLevelUnlocked,
  isPreviewLockedOff,
  requiredClearsForChapter,
} from './ui/progression';
import { loadSave, recordCompletion, writeSave } from './ui/storage';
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

const movesValueEl = $('moves-value');
const parPillEl = $('par-pill');
const movesValueMobileEl = $('moves-value-mobile');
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

// Timeline, Ghost Pin & Lab Notes DOM
const timelineEmptyMsgEl = $('timeline-empty-msg');
const timelineControlsEl = $('timeline-controls');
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
const notesToggleLabelEl = $('notes-toggle-label');
const notesPanelEl = $('notes-panel');
const notesChipsRowEl = $('notes-chips-row');
const notesFormEl = $<HTMLFormElement>('notes-form');
const noteInputEl = $<HTMLInputElement>('note-input');
const btnQuickRecord = $<HTMLButtonElement>('btn-quick-record');

const cellInspectorEl = $('cell-inspector');

const pigmentBudgetEl = $('pigment-budget');
const pigmentBudgetMobileEl = $('pigment-budget-mobile');
const legendSpeedB = $('legend-speed-B');
const legendSpeedP = $('legend-speed-P');
const legendSpeedY = $('legend-speed-Y');
const legendDivider = $('legend-divider');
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
const btnFreeplayConfirm = $<HTMLButtonElement>('btn-freeplay-confirm');
const btnFreeplayCancel = $<HTMLButtonElement>('btn-freeplay-cancel');

const guideModal = $('guide-modal');
const btnCloseGuide = $<HTMLButtonElement>('btn-close-guide');
const guideProgressSummaryEl = $('guide-progress-summary');
const guideEntriesContainerEl = $('guide-entries-container');
const guideShortcutsRowEl = $('guide-shortcuts-row');

// ============================================================================
// APPLICATION STATE
// ============================================================================
const saveState = loadSave();
sound.enabled = saveState.soundEnabled;

interface DiscoveryNote {
  id: number;
  text: string;
}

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
let discoveryNotes: DiscoveryNote[] = [];
let nextNoteId = 1;

// Interactive timeline node editor state
let editingNodeIndex: number | null = null;
let statusFlashText: string | null = null;
let statusFlashUntil = 0;

let levelHints: HintStage[] = [];
let revealedHintStage = 0;
let solvedCurrentRun = false;
let solvedPulseAt: number | null = null;
let lastUnlockedChapterNotice: number | null = null;

let activeAnimation: ActiveWashAnimation | null = null;
let ripples: DotRipple[] = [];
let lastGeom: BoardGeometry | null = null;
let rafId: number | null = null;

let pendingDotTap: PendingDotTap | null = null;
const activePointerIds = new Set<number>();
let lastScrollAt = 0;

// ============================================================================
// DERIVED BOARD & RENDER LOOP
// ============================================================================
function syncDerivedBoard(): void {
  board = deriveBoardAt(currentLevel, timeline.nodes, timeline.playhead);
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

function flashStatus(msg: string, durationMs = 2800): void {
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
    // Chapter 9 Mastery: record coordinates + speed order without leaking wash simulation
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
  return `${im.shortName} ${origin} ${sm.formula}${dm.arrow} → ${dests}`;
}

function scheduleRender(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(renderFrame);
}

function renderFrame(now: number): void {
  rafId = null;
  let needsMoreFrames = false;

  if (activeAnimation) {
    const totalDur = activeAnimation.sweepDurationMs + activeAnimation.fadeDurationMs;
    if (now - activeAnimation.startTime >= totalDur) {
      activeAnimation = null;
      syncDerivedBoard();
      afterProgramChanged();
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

  const lockedOff = isPreviewLockedOff(currentLevel);
  const effectivePreviewOn = !lockedOff && showFullLandingPreview;
  const previewRun = !activeAnimation && !solvedCurrentRun ? getEffectivePreviewRun() : null;
  const hasPigment = boardHasAnyPigment(board);
  const previewResult =
    previewRun && effectivePreviewOn && hasPigment ? simulateWash(board, previewRun) : null;

  const ghostWashResult =
    !activeAnimation && !solvedCurrentRun && ghostPin && previewRun
      ? computeGhostWashResult(ghostPin, previewRun)
      : null;

  const editingNode =
    editingNodeIndex !== null ? timeline.nodes[editingNodeIndex] ?? null : null;
  const editingDotCell =
    editingNode && editingNode.action.type === 'dot'
      ? { x: editingNode.action.x, y: editingNode.action.y, ink: editingNode.action.ink }
      : null;

  lastGeom = renderPaperCanvas(paperCanvas, {
    board,
    targetBoard,
    hoverCell: solvedCurrentRun ? null : hoverCell,
    selectedInk,
    previewRun,
    previewResult,
    showFullLandingPreview: effectivePreviewOn,
    showLetterLabels,
    animation: activeAnimation,
    ripples,
    now,
    solvedPulseAt,
    isSolved: solvedCurrentRun,
    ghostPin: solvedCurrentRun ? null : ghostPin,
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
  solvedCurrentRun = false;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  hoverCell = null;
  hoveredDir = null;
  pendingDotTap = null;

  ghostPinMode = false;
  ghostPin = null;
  editingNodeIndex = null;
  discoveryNotes = [];
  notesDrawerOpen = false;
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
  undoStack.push(cloneTimeline(timeline));
}

function resetLevel(): void {
  if (activeAnimation) return;
  if (timeline.nodes.length === 0) return;
  sound.playUndo();
  pushUndoSnapshot();
  timeline = createInitialTimeline();
  editingNodeIndex = null;
  solvedCurrentRun = false;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  ripples = [];
  pendingDotTap = null;
  winBanner.classList.add('hidden');
  syncDerivedBoard();
  syncDynamicUI();
  scheduleRender();
}

function undoMove(): void {
  if (activeAnimation) return;
  const prev = undoStack.pop();
  if (!prev) return;
  sound.playUndo();
  timeline = prev;
  editingNodeIndex = null;
  syncDerivedBoard();
  solvedCurrentRun = isTimelineSolved(currentLevel, timeline);
  if (!solvedCurrentRun) {
    winBanner.classList.add('hidden');
  }
  syncDynamicUI();
  scheduleRender();
}

// ============================================================================
// GAME ACTIONS & TIMELINE MUTATIONS
// ============================================================================
function performDot(x: number, y: number): void {
  if (activeAnimation || solvedCurrentRun) return;
  if (board.wax[y * board.width + x]) return;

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
      afterProgramChanged();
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

  afterProgramChanged();
  scheduleRender();
}

function performWash(dirOverride?: Direction): void {
  if (activeAnimation || solvedCurrentRun) return;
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
    // Mid-program wash insertion: immediately derive full re-simulated board cleanly
    syncDerivedBoard();
    flashStatus(
      `Inserted ${SOLVENT_META[runAction.solvent].formula}${DIR_META[runAction.dir].arrow} at #${
        insertedIndex + 1
      } · re-simulated ${reSimulatedCount} later ${reSimulatedCount === 1 ? 'step' : 'steps'}`
    );
    afterProgramChanged();
    scheduleRender();
    return;
  }

  activeAnimation = {
    run: runAction,
    motions: result.motions,
    nextBoard: result.nextBoard,
    startTime: performance.now(),
    sweepDurationMs: 620,
    fadeDurationMs: 320,
  };

  syncDynamicUI();
  scheduleRender();
}

function afterProgramChanged(): void {
  const finalBoard = deriveFinalBoard(currentLevel, timeline.nodes);
  const solved = timeline.nodes.length > 0 && isLevelSolved(finalBoard, currentLevel);

  if (solved && !solvedCurrentRun) {
    const prevHighestChapter = getHighestUnlockedChapter(saveState);
    solvedCurrentRun = true;
    solvedPulseAt = performance.now();
    timeline = scrubPlayhead(timeline, timeline.nodes.length);
    syncDerivedBoard();

    hoverCell = null;
    hoveredDir = null;
    pendingDotTap = null;
    editingNodeIndex = null;
    ghostPinMode = false;
    ghostPin = null;
    hintBanner.classList.add('hidden');

    const moves = timeline.nodes.length;
    const par = currentLevel.canonicalSolution.length;
    recordCompletion(saveState, currentLevel.id, moves);

    const newHighestChapter = getHighestUnlockedChapter(saveState);
    lastUnlockedChapterNotice =
      newHighestChapter > prevHighestChapter ? newHighestChapter : null;

    sound.playWin();

    winHeadline.textContent = `Solved in ${moves} ${moves === 1 ? 'move' : 'moves'}`;
    const unlockSuffix = lastUnlockedChapterNotice
      ? ` · Chapter ${lastUnlockedChapterNotice} & Field Guide unlocked!`
      : '';
    if (moves <= par) {
      winBadge.textContent = 'Optimal ★';
      winSubline.textContent = `Par ${par} ★ · Clean separation${unlockSuffix}`;
    } else {
      winBadge.textContent = 'Sheet Matched';
      winSubline.textContent = `Par ${par} · You can trim ${moves - par} ${
        moves - par === 1 ? 'move' : 'moves'
      }${unlockSuffix}`;
    }

    const isLast = currentLevelIndex === CAMPAIGN_LEVELS.length - 1;
    const nextIdx = findNextPlayableLevelIndex();
    if (isLast) {
      btnNextLevel.textContent = 'Campaign Complete ★';
    } else if (nextIdx !== null && nextIdx === currentLevelIndex + 1) {
      btnNextLevel.textContent = 'Next Level →';
    } else if (nextIdx !== null) {
      btnNextLevel.textContent = `Continue Ch.${currentLevel.chapter} →`;
    } else {
      btnNextLevel.textContent = 'Open Map';
    }
    winBanner.classList.remove('hidden');
  } else if (!solved) {
    solvedCurrentRun = false;
    winBanner.classList.add('hidden');
  }

  syncDynamicUI();
}

// ============================================================================
// TIMELINE SCRUBBING, EDITING & DISCOVERY NOTES
// ============================================================================
function setPlayhead(targetStep: number, keepEditing = false): void {
  if (activeAnimation) return;
  if (!keepEditing) editingNodeIndex = null;
  timeline = scrubPlayhead(timeline, targetStep);
  syncDerivedBoard();
  syncDynamicUI();
  scheduleRender();
}

function openNodeEditor(index: number): void {
  if (activeAnimation || solvedCurrentRun) return;
  if (index < 0 || index >= timeline.nodes.length) return;
  if (editingNodeIndex === index) {
    editingNodeIndex = null;
    syncDynamicUI();
    scheduleRender();
    return;
  }
  editingNodeIndex = index;
  ghostPinMode = false;
  // Rewind paper cleanly to immediately after this step (spots un-separate, late drops vanish)
  timeline = scrubPlayhead(timeline, index + 1);
  syncDerivedBoard();
  syncDynamicUI();
  scheduleRender();
}

function addDiscoveryNote(text: string): void {
  const clean = text.trim().slice(0, 64);
  if (!clean) return;
  if (discoveryNotes.some((n) => n.text === clean)) {
    flashStatus('Note already pinned.');
    return;
  }
  discoveryNotes.push({ id: nextNoteId++, text: clean });
  renderNotesPanel();
  syncLabToolPills();
}

function removeDiscoveryNote(id: number): void {
  discoveryNotes = discoveryNotes.filter((n) => n.id !== id);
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

  for (const inkId of currentLevel.inks) {
    const meta = INK_META[inkId];
    const isActive = inkId === selectedInk;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `btn-ink-${inkId}`;
    btn.className = `ink-bottle-btn${isActive ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    btn.disabled = solvedCurrentRun || activeAnimation !== null;

    // Plain integer speeds (●1 ◆2 ▲3) sorted slow → fast for the active solvent
    const orderedPigments = solventOrder.filter((p) => meta.pigments.includes(p));
    const pipsHtml = orderedPigments
      .map((p) => {
        const pm = PIGMENT_META[p];
        const speed = pigmentSpeed(selectedSolvent, p);
        return `<span class="recipe-pip pip-${p}" title="${pm.name} moves ${speed} ${
          speed === 1 ? 'cell' : 'cells'
        }">${pm.symbol}${speed}</span>`;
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
      if (solvedCurrentRun || activeAnimation) return;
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

function renderSpeedLegend(): void {
  legendSpeedB.textContent = String(PIGMENT_SPEED[selectedSolvent].B);
  legendSpeedP.textContent = String(PIGMENT_SPEED[selectedSolvent].P);
  legendSpeedY.textContent = String(PIGMENT_SPEED[selectedSolvent].Y);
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

  btnStepBack.disabled = playhead <= 0 || activeAnimation !== null;
  btnStepFwd.disabled = playhead >= count || activeAnimation !== null;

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

    chip.addEventListener('click', () => {
      if (solvedCurrentRun) {
        setPlayhead(stepNum);
      } else {
        openNodeEditor(idx);
      }
    });

    timelineNodesEl.appendChild(chip);
  });

  // Ensure the active playhead node stays visible inside the horizontal track
  const activeHead = timelineNodesEl.querySelector<HTMLElement>('.tl-node.is-head');
  if (activeHead && timelineNodesEl.scrollWidth > timelineNodesEl.clientWidth) {
    activeHead.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }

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
    solvedCurrentRun ||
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
          afterProgramChanged();
          scheduleRender();
        });
        editNodeControlsEl.appendChild(b);
      }
    }
  } else {
    const sm = SOLVENT_META[act.solvent];
    const dm = DIR_META[act.dir];
    editNodeTitleEl.textContent = `#${idx + 1} · ${sm.name} ${dm.arrow}`;
    editHintInlineEl.textContent = 'Change wash & re-simulate';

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
          afterProgramChanged();
          scheduleRender();
        });
        editNodeControlsEl.appendChild(b);
      }
    }

    if (currentLevel.directions.length > 1) {
      for (const d of ['W', 'N', 'S', 'E'] as Direction[]) {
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
          afterProgramChanged();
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
  if (solvedCurrentRun || (!ghostPinMode && !ghostPin)) {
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
    ghostPinCopyEl.textContent = `Pin mode · Tap any open cell to test ${INK_META[selectedInk].name} without committing`;
    btnSavePinNote.classList.add('hidden');
    btnCommitPin.classList.add('hidden');
    btnClearPin.textContent = 'Done';
  }
}

function renderNotesPanel(): void {
  const hasNotes = discoveryNotes.length > 0;
  const shouldShow = notesDrawerOpen || hasNotes;
  notesPanelEl.classList.toggle('hidden', !shouldShow);
  notesFormEl.classList.toggle('hidden', !notesDrawerOpen);

  notesChipsRowEl.innerHTML = '';
  for (const note of discoveryNotes) {
    const chip = document.createElement('span');
    chip.className = 'discovery-chip';
    const textSpan = document.createElement('span');
    textSpan.textContent = note.text;
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'chip-remove-btn';
    delBtn.setAttribute('aria-label', `Remove note: ${note.text}`);
    delBtn.textContent = '×';
    delBtn.addEventListener('click', () => removeDiscoveryNote(note.id));
    chip.appendChild(textSpan);
    chip.appendChild(delBtn);
    notesChipsRowEl.appendChild(chip);
  }
}

function syncLabToolPills(): void {
  btnGhostPin.setAttribute('aria-pressed', String(ghostPinMode || ghostPin !== null));
  btnGhostPin.classList.toggle('active', ghostPinMode || ghostPin !== null);
  btnGhostPin.disabled = solvedCurrentRun || activeAnimation !== null;

  btnNotesToggle.setAttribute('aria-expanded', String(notesDrawerOpen));
  btnNotesToggle.classList.toggle('active', notesDrawerOpen || discoveryNotes.length > 0);
  notesToggleLabelEl.textContent =
    discoveryNotes.length > 0 ? `Notes (${discoveryNotes.length})` : 'Notes';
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
  // Details on demand: stay cleanly hidden unless hovering a cell or flashing feedback!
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

  if (solvedCurrentRun) {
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
  const movesStr = String(timeline.nodes.length);
  movesValueEl.textContent = movesStr;
  movesValueMobileEl.textContent = movesStr;

  const prog = saveState.levels[currentLevel.id];
  const par = currentLevel.canonicalSolution.length;
  if (prog?.completed) {
    const parText = `Best ${prog.bestMoves} · Par ${par}${prog.bestMoves <= par ? ' ★' : ''}`;
    parPillEl.classList.remove('hidden');
    parPillEl.textContent = parText;
    parPillMobileEl.classList.remove('hidden');
    parPillMobileEl.textContent = `Par ${par}${prog.bestMoves <= par ? ' ★' : ''}`;
  } else {
    parPillEl.classList.add('hidden');
    parPillMobileEl.classList.add('hidden');
  }

  paperSheetEl.classList.toggle('is-solved', solvedCurrentRun);
  paperSheetEl.classList.toggle('is-pin-mode', ghostPinMode && !solvedCurrentRun);
  controlsColumnEl.classList.toggle('is-solved', solvedCurrentRun);

  btnUndo.disabled = undoStack.length === 0 || activeAnimation !== null;
  btnReset.disabled = timeline.nodes.length === 0 || activeAnimation !== null;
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

  if (solvedCurrentRun) {
    inkPanelHintEl.textContent = 'Sheet complete';
    washPreviewStatusEl.textContent = 'Sheet complete';
  } else if (ghostPinMode) {
    inkPanelHintEl.textContent = 'Pin mode (non-committing)';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Preview locked'
      : 'Pin shows single drop';
  } else {
    inkPanelHintEl.textContent = 'Tap paper to place';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Preview locked'
      : showFullLandingPreview
        ? 'Preview ON'
        : 'Intuition mode';
  }

  const controlsDisabled = solvedCurrentRun || activeAnimation !== null;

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
  if (solvedCurrentRun) {
    runWashLabelEl.textContent = 'Sheet Matched ✓';
    runWashSubEl.textContent = 'Undo to revise or Next Level';
    btnRunWash.disabled = true;
  } else {
    runWashLabelEl.textContent = `Run ${sMeta.name} ${dMeta.arrow}`;
    runWashSubEl.textContent = `Soak from ${dMeta.fromEdge} edge · Space`;
    btnRunWash.disabled = activeAnimation !== null || !boardHasAnyPigment(board);
  }

  renderInkTray();
  renderSpeedLegend();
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
  chapterKickerEl.textContent = currentLevel.isInterlude
    ? 'Interlude · After Timing'
    : `Chapter ${currentLevel.chapter} · ${currentLevel.chapterTitle}`;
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
  legendDivider.classList.toggle('hidden', !hasDeepInChapter && !hasWax);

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
// CAMPAIGN LEVEL MAP MODAL (CHAPTER-GATED + INTERLUDE + FREE PLAY)
// ============================================================================
function renderLevelsModal(): void {
  const solvedCount = CAMPAIGN_LEVELS.filter((l) => saveState.levels[l.id]?.completed).length;
  const highestCh = getHighestUnlockedChapter(saveState);
  campaignProgressSummary.textContent = `${solvedCount} / ${CAMPAIGN_LEVELS.length} sheets matched · ${highestCh} / ${TOTAL_CHAPTERS} chapters unlocked${
    saveState.freePlayUnlocked ? ' (Free Play)' : ''
  }`;

  levelsGridContainer.innerHTML = '';

  for (let chNum = 1; chNum <= TOTAL_CHAPTERS; chNum++) {
    const levels = getChapterLevels(chNum);
    if (levels.length === 0) continue;

    const unlocked = isChapterUnlocked(saveState, chNum);
    const group = document.createElement('div');
    group.className = `chapter-group${unlocked ? '' : ' is-locked'}`;
    const solvedInCh = levels.filter((l) => saveState.levels[l.id]?.completed).length;

    const title = document.createElement('h3');
    title.className = 'chapter-group-title';
    if (unlocked) {
      const masteryTag = chNum === 9 ? ' · Preview Locked' : '';
      title.innerHTML = `<span>Chapter ${chNum} · ${levels[0].chapterTitle}${masteryTag}</span><span>${solvedInCh}/${levels.length}</span>`;
    } else {
      const prevReq = requiredClearsForChapter(chNum - 1);
      const prevSolved = getChapterSolvedCount(saveState, chNum - 1);
      const prevTotal = getChapterLevels(chNum - 1).length;
      title.innerHTML = `<span>🔒 Chapter ${chNum} · Locked</span><span class="lock-req">Solve ${prevReq}/${prevTotal} in Ch.${chNum - 1} (${prevSolved}/${prevReq})</span>`;
    }
    group.appendChild(title);

    const grid = document.createElement('div');
    grid.className = 'chapter-levels-grid';

    for (const lvl of levels) {
      grid.appendChild(buildLevelTile(lvl, unlocked));
    }

    group.appendChild(grid);
    levelsGridContainer.appendChild(group);

    // Render post-Timing Interlude cleanly right after Chapter 6
    const interlude = getInterludeAfterChapter(chNum);
    if (interlude) {
      const interUnlocked = isLevelUnlocked(saveState, interlude);
      const interGroup = document.createElement('div');
      interGroup.className = `chapter-group interlude-group${interUnlocked ? '' : ' is-locked'}`;
      const interTitle = document.createElement('h3');
      interTitle.className = 'chapter-group-title';
      if (interUnlocked) {
        const done = saveState.levels[interlude.id]?.completed ? '1/1' : '0/1';
        interTitle.innerHTML = `<span>★ Interlude · After Timing</span><span>${done}</span>`;
      } else {
        const prevReq = requiredClearsForChapter(chNum);
        const prevSolved = getChapterSolvedCount(saveState, chNum);
        const prevTotal = getChapterLevels(chNum).length;
        interTitle.innerHTML = `<span>🔒 Interlude · Locked</span><span class="lock-req">Solve ${prevReq}/${prevTotal} in Ch.${chNum} (${prevSolved}/${prevReq})</span>`;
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
}

function closeLevelsModal(): void {
  freeplayConfirmEl.classList.add('hidden');
  levelsModal.classList.add('hidden');
}

// ============================================================================
// PROGRESS-GATED FIELD GUIDE MODAL
// ============================================================================
function openGuideModal(): void {
  closeToolsPopover();
  const highestCh = getHighestUnlockedChapter(saveState);
  const unlockedCount = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= highestCh).length;

  guideProgressSummaryEl.textContent = `${unlockedCount} of ${GUIDE_MECHANISMS.length} mechanisms unlocked by progress`;
  guideEntriesContainerEl.innerHTML = '';

  for (const entry of GUIDE_MECHANISMS) {
    const unlocked = entry.unlockChapter <= highestCh;
    const sec = document.createElement('div');
    sec.className = `guide-section${unlocked ? '' : ' guide-section-locked'}`;
    if (unlocked) {
      sec.innerHTML = `
        <h4>Chapter ${entry.unlockChapter} · ${entry.title}</h4>
        ${entry.bodyHtml}
      `;
    } else {
      sec.innerHTML = `
        <h4>🔒 Chapter ${entry.unlockChapter} · Locked</h4>
        <p class="guide-locked-copy">Reach Chapter ${entry.unlockChapter} to unlock this mechanism in the Field Guide.</p>
      `;
    }
    guideEntriesContainerEl.appendChild(sec);
  }

  guideShortcutsRowEl.innerHTML = buildUnlockedShortcutsHtml(highestCh);
  guideModal.classList.remove('hidden');
}

function closeGuideModal(): void {
  guideModal.classList.add('hidden');
}

// ============================================================================
// EVENT LISTENERS (SCROLL-SAFE TOUCH, MOUSE, TIMELINE, NOTES & KEYBOARD)
// ============================================================================
function getCanvasCellFromPointer(ev: PointerEvent): { x: number; y: number } | null {
  if (!lastGeom) return null;
  const rect = paperCanvas.getBoundingClientRect();
  const px = ev.clientX - rect.left;
  const py = ev.clientY - rect.top;
  return pixelToCell(px, py, lastGeom, board.width, board.height);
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
  if (solvedCurrentRun || activeAnimation) return;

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

  if (tap.canceled || solvedCurrentRun || activeAnimation) return;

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
  if (solvedCurrentRun || activeAnimation) return;
  selectedSolvent = 'water';
  syncDynamicUI();
  scheduleRender();
});

btnSolventEthanol.addEventListener('click', () => {
  if (solvedCurrentRun || activeAnimation) return;
  if (!currentLevel.solvents.includes('ethanol')) return;
  selectedSolvent = 'ethanol';
  syncDynamicUI();
  scheduleRender();
});

// Direction buttons
for (const dir of ['N', 'W', 'E', 'S'] as Direction[]) {
  const btn = $<HTMLButtonElement>(`btn-dir-${dir}`);
  btn.addEventListener('pointerenter', (ev) => {
    if (ev.pointerType === 'mouse' && !solvedCurrentRun) {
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
    if (solvedCurrentRun || activeAnimation) return;
    if (!currentLevel.directions.includes(dir)) return;
    selectedDir = dir;
    hoveredDir = null;
    syncDynamicUI();
    scheduleRender();
  });
}

btnRunWash.addEventListener('click', () => performWash());

// Timeline scrubbing & editing listeners
btnStepBack.addEventListener('click', () => setPlayhead(timeline.playhead - 1));
btnStepFwd.addEventListener('click', () => setPlayhead(timeline.playhead + 1));
btnJumpLive.addEventListener('click', () => setPlayhead(timeline.nodes.length));
timelineSliderEl.addEventListener('input', () => {
  setPlayhead(Number(timelineSliderEl.value));
});

btnDeleteNode.addEventListener('click', () => {
  if (editingNodeIndex === null || activeAnimation || solvedCurrentRun) return;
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
  afterProgramChanged();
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
  if (solvedCurrentRun || activeAnimation) return;
  editingNodeIndex = null;
  if (ghostPinMode) {
    ghostPinMode = false;
    ghostPin = null;
  } else {
    ghostPinMode = true;
  }
  syncDynamicUI();
  scheduleRender();
});

btnSavePinNote.addEventListener('click', () => {
  if (!ghostPin) return;
  const desc = describeGhostPinDiscovery(ghostPin, getEffectivePreviewRun());
  addDiscoveryNote(desc);
  flashStatus(`Saved note: ${desc}`);
});

btnCommitPin.addEventListener('click', () => {
  if (!ghostPin || solvedCurrentRun || activeAnimation) return;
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

// Discovery Notes listeners
btnNotesToggle.addEventListener('click', () => {
  notesDrawerOpen = !notesDrawerOpen;
  renderNotesPanel();
  syncLabToolPills();
  if (notesDrawerOpen) {
    noteInputEl.focus();
  }
});

btnQuickRecord.addEventListener('click', () => {
  if (ghostPin) {
    addDiscoveryNote(describeGhostPinDiscovery(ghostPin, getEffectivePreviewRun()));
    return;
  }
  const im = INK_META[selectedInk];
  const sm = SOLVENT_META[selectedSolvent];
  const dm = DIR_META[selectedDir];
  const speeds = sm.order
    .filter((p) => im.pigments.includes(p))
    .map((p) => `${PIGMENT_META[p].symbol}${pigmentSpeed(selectedSolvent, p)}`)
    .join(' ');
  addDiscoveryNote(`${im.name} ${sm.formula}${dm.arrow} = ${speeds}`);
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
    writeSave(saveState);
    if (!isLevelUnlocked(saveState, currentLevel)) {
      loadLevel(0, true);
    } else {
      updateLevelNavButtons();
    }
    renderLevelsModal();
  } else {
    btnFreeplayToggle.classList.add('hidden');
    freeplayConfirmEl.classList.remove('hidden');
  }
});

btnFreeplayConfirm.addEventListener('click', () => {
  saveState.freePlayUnlocked = true;
  writeSave(saveState);
  updateLevelNavButtons();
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

// Keyboard shortcuts
window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tag = (ev.target as HTMLElement | null)?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') {
    if (ev.key === 'Escape') {
      (ev.target as HTMLElement).blur();
    }
    return;
  }

  if (ev.key === 'Escape') {
    closeToolsPopover();
    closeLevelsModal();
    closeGuideModal();
    if (editingNodeIndex !== null) {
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
  } else if (solvedCurrentRun || activeAnimation) {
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

// Resize observer
const resizeObserver = new ResizeObserver(() => {
  renderTargetPanels();
  scheduleRender();
});
resizeObserver.observe(paperCanvas);
resizeObserver.observe(targetCanvasDesktop);
resizeObserver.observe(targetCanvasMobile);

// Boot
loadLevel(resolveInitialLevelIndex(), false);
