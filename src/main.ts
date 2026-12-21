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
  SOLVENT_META,
  SolventId,
  formatCoord,
  pigmentSpeed,
} from './engine/types';
import {
  cellTotal,
  cellsEqual,
  createBoardFromLevel,
  createTargetBoard,
  isLevelSolved,
  targetPigmentTotals,
} from './engine/simulator';
import {
  ProgramDrop,
  ProgramState,
  addDrop,
  addWash,
  changeDropInk,
  cloneProgram,
  createInitialProgram,
  deleteDrop,
  deleteWash,
  deriveBoardAtTurn,
  getDropsAtCell,
  getDropsContributingToCell,
  getProgramMoveCount,
  hasSameInkAtCell,
  moveDropCell,
  moveDropTurn,
  programToActions,
  shiftWashGate,
  swapWashes,
  updateWash,
} from './engine/timeline';
import {
  BASE_WASH_TOTAL_MS,
  FINISH_POST_SETTLE_MS,
  FINISH_PRE_SETTLE_MS,
  INTER_STEP_BEAT_MS,
  PlaybackStep,
  buildForwardTransitionSteps,
  buildFullProgramPlaybackSteps,
  buildReverseTransitionSteps,
  computeCanonicalProgress,
  getStepDurationMs,
  recordDropBeatStep,
  recordWashStep,
} from './engine/animation';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActivePlaybackVisual,
  BoardDragVisual,
  DotRipple,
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
  requiredClearsForChapter,
} from './ui/progression';
import {
  addSavedNote,
  getVisibleNotesForLevel,
  hasCelebratedSignature,
  loadLevelProgram,
  loadSave,
  markSignatureCelebrated,
  recordCompletion,
  removeSavedNote,
  saveLevelProgram,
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

const pigmentBudgetEl = $('pigment-budget');
const pigmentBudgetMobileEl = $('pigment-budget-mobile');
const legendDeepNote = $('legend-deep-note');
const legendWaxNote = $('legend-wax-note');

const btnSelectTool = $<HTMLButtonElement>('btn-select-tool');
const inkTrayEl = $('ink-tray');
const inkPanelHintEl = $('ink-panel-hint');
const washCardEl = document.querySelector<HTMLElement>('.wash-card')!;
const washStatusHintEl = $('wash-status-hint');
const washInsertHintEl = $('wash-insert-hint');
const waterSpeedStripEl = $('water-speed-strip');
const solventBlockEl = $('solvent-block');
const btnSolventWater = $<HTMLButtonElement>('btn-solvent-water');
const btnSolventEthanol = $<HTMLButtonElement>('btn-solvent-ethanol');
const dirPadEl = $('dir-pad');

const btnTransportPrev = $<HTMLButtonElement>('btn-transport-prev');
const btnTransportPlay = $<HTMLButtonElement>('btn-transport-play');
const btnTransportNext = $<HTMLButtonElement>('btn-transport-next');
const trIconPlayEl = btnTransportPlay.querySelector<HTMLElement>('.tr-icon-play')!;
const trIconPauseEl = btnTransportPlay.querySelector<HTMLElement>('.tr-icon-pause')!;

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

type PlaybackMode = 'idle' | 'step' | 'manual' | 'finish';
type SolveEvaluationMode = 'quiet' | 'finish-playback-if-fresh' | 'direct-celebrate-if-fresh';

interface ActiveStepRuntime {
  step: PlaybackStep;
  startTime: number;
  durationMs: number;
  pausedElapsedMs: number | null;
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
  kind: 'pending' | 'dragging-drop' | 'hold-expanded';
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

let selectedDropId: number | null = null;
/** Explicit playhead turn index in [0..program.washes.length]. The board ALWAYS renders this single moment. */
let playheadTurn = 0;

// Unified deterministic forward/reverse/finish playback controller state
let playbackMode: PlaybackMode = 'idle';
let playbackQueue: PlaybackStep[] = [];
let activeStep: ActiveStepRuntime | null = null;
let playbackPaused = false;
let playbackTargetTurn: number | null = null;
let playbackBeatTimerId: number | null = null;
let finishPreSettleTimerId: number | null = null;
let finishPostSettleTimerId: number | null = null;
let finishPendingInfo: { moves: number; par: number } | null = null;
let manualStartedFromBlank = false;

let hoverCell: { x: number; y: number } | null = null;
let showLetterLabels = saveState.showLetterLabels;
let noteSaveScope: 'global' | 'level' = 'global';

// Interactive gesture visuals
let boardGesture: BoardGesture | null = null;
let boardDragVisual: BoardDragVisual | null = null;
let holdPickerVisual: HoldPickerVisual | null = null;

let statusFlashText: string | null = null;
let statusFlashUntil = 0;

let levelHints: HintStage[] = [];
let revealedHintStage = 0;

let solvedPulseAt: number | null = null;
let lastUnlockedChapterNotice: number | null = null;

let ripples: DotRipple[] = [];
let rafId: number | null = null;

// ============================================================================
// REDUCED MOTION & PERSISTENCE HELPERS
// ============================================================================
function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function persistCurrentProgram(): void {
  saveLevelProgram(saveState, currentLevel.id, program, playheadTurn);
}

// ============================================================================
// UNIFIED PLAYBACK, PAUSE, TIME-REVERSAL & FINISH PLAYBACK ENGINE
// ============================================================================
function isFinishPlaybackActive(): boolean {
  return playbackMode === 'finish';
}

function isActivelyPlaying(): boolean {
  return (
    !playbackPaused &&
    (activeStep !== null ||
      playbackBeatTimerId !== null ||
      finishPreSettleTimerId !== null ||
      finishPostSettleTimerId !== null)
  );
}

function isPlaybackEngaged(): boolean {
  return (
    playbackMode !== 'idle' ||
    playbackPaused ||
    activeStep !== null ||
    playbackBeatTimerId !== null ||
    finishPreSettleTimerId !== null ||
    finishPostSettleTimerId !== null
  );
}

function clearPlaybackTimers(): void {
  if (playbackBeatTimerId !== null) {
    window.clearTimeout(playbackBeatTimerId);
    playbackBeatTimerId = null;
  }
  if (finishPreSettleTimerId !== null) {
    window.clearTimeout(finishPreSettleTimerId);
    finishPreSettleTimerId = null;
  }
  if (finishPostSettleTimerId !== null) {
    window.clearTimeout(finishPostSettleTimerId);
    finishPostSettleTimerId = null;
  }
}

function clampPlayhead(): void {
  playheadTurn = Math.max(0, Math.min(program.washes.length, playheadTurn));
}

function playSoundForStep(step: PlaybackStep): void {
  if (step.kind === 'wash') {
    if (step.direction === 'forward') {
      sound.playWash(step.run.solvent === 'ethanol', step.hitAnyWax, step.hasDeepResult);
    } else {
      const speedScale = BASE_WASH_TOTAL_MS / Math.max(1, getStepDurationMs(step));
      sound.playReverseWash(step.run.solvent === 'ethanol', speedScale);
    }
  } else if (step.direction === 'forward') {
    sound.playDot(false);
  } else {
    sound.playReverseDot();
  }
}

/**
 * Cancel any active animation/rewind/pause immediately and settle cleanly at the target moment
 * so edits and drags respond on frame 1 (never queued or blocked).
 */
function cancelAndSettleAnimation(): void {
  if (!isPlaybackEngaged()) return;

  const wasPaused = playbackPaused;
  const target = playbackTargetTurn;
  const pausedStep = activeStep?.step ?? null;

  clearPlaybackTimers();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'idle';
  playbackTargetTurn = null;
  finishPendingInfo = null;
  manualStartedFromBlank = false;

  if (wasPaused && pausedStep) {
    playheadTurn =
      pausedStep.kind === 'wash'
        ? pausedStep.washIndex
        : Math.max(0, pausedStep.turnIndex);
  } else if (target !== null) {
    playheadTurn = target;
  }

  clampPlayhead();
  syncDerivedBoard();
  persistCurrentProgram();
}

/**
 * Skip active Finish Playback (on tap, Space/Esc, or transport tap):
 * completion/star was ALREADY recorded immediately on solve; jump to final sheet & show banner.
 */
function skipFinishPlayback(): void {
  if (playbackMode !== 'finish') return;
  const info = finishPendingInfo;
  clearPlaybackTimers();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'idle';
  playbackTargetTurn = null;
  finishPendingInfo = null;
  manualStartedFromBlank = false;

  playheadTurn = program.washes.length;
  syncDerivedBoard();
  persistCurrentProgram();
  timelineView.scrollToTurn(playheadTurn);

  if (info && isDisplayedSolved()) {
    finalizeSolvedPresentation(info.moves, info.par, true);
  } else {
    evaluateProgramSolve('quiet');
  }
  scheduleRender();
}

function launchNextQueuedStep(): void {
  if (playbackPaused) return;
  const next = playbackQueue.shift();
  if (!next) {
    finishPlaybackSequence();
    return;
  }

  playSoundForStep(next);
  const dur = getStepDurationMs(next);
  activeStep = {
    step: next,
    startTime: performance.now(),
    durationMs: dur,
    pausedElapsedMs: null,
  };

  if (next.kind === 'wash') {
    timelineView.scrollToTurn(next.targetTurnAfter);
  } else {
    timelineView.scrollToTurn(next.turnIndex);
  }

  syncDynamicUI();
  scheduleRender();
}

function finishPlaybackSequence(): void {
  const mode = playbackMode;
  const fromBlank = manualStartedFromBlank;
  const target = playbackTargetTurn;
  const finishInfo = finishPendingInfo;

  clearPlaybackTimers();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackTargetTurn = null;
  manualStartedFromBlank = false;

  if (target !== null) {
    playheadTurn = target;
  }
  clampPlayhead();
  syncDerivedBoard();
  persistCurrentProgram();
  timelineView.scrollToTurn(playheadTurn);

  if (mode === 'finish') {
    // Brief settle on the completed sheet before showing solved banner, pulse & chime
    finishPostSettleTimerId = window.setTimeout(() => {
      finishPostSettleTimerId = null;
      playbackMode = 'idle';
      finishPendingInfo = null;
      if (finishInfo && isDisplayedSolved()) {
        finalizeSolvedPresentation(finishInfo.moves, finishInfo.par, true);
      } else {
        evaluateProgramSolve('quiet');
      }
      scheduleRender();
    }, FINISH_POST_SETTLE_MS);
    syncDynamicUI();
    scheduleRender();
    return;
  }

  playbackMode = 'idle';
  finishPendingInfo = null;

  if (mode === 'manual') {
    evaluateProgramSolve(fromBlank ? 'direct-celebrate-if-fresh' : 'quiet');
  } else if (mode === 'step') {
    const arrivedAtEnd = playheadTurn === program.washes.length;
    evaluateProgramSolve(arrivedAtEnd ? 'finish-playback-if-fresh' : 'quiet');
  } else {
    evaluateProgramSolve('quiet');
  }
  scheduleRender();
}

function startStepQueue(
  steps: PlaybackStep[],
  targetTurn: number,
  mode: PlaybackMode,
  opts?: { startedFromBlank?: boolean }
): void {
  clearPlaybackTimers();
  activeStep = null;
  playbackPaused = false;
  playbackMode = mode;
  playbackTargetTurn = Math.max(0, Math.min(program.washes.length, targetTurn));
  playbackQueue = steps.slice();
  manualStartedFromBlank = Boolean(opts?.startedFromBlank);

  if (playbackQueue.length === 0) {
    finishPlaybackSequence();
    return;
  }

  if (opts?.startedFromBlank) {
    board = createBoardFromLevel(currentLevel);
    playheadTurn = 0;
    timelineView.scrollToTurn(0);
  }

  launchNextQueuedStep();
}

/**
 * Play the whole programme from blank paper (Turn 1 drops -> washes -> final drops).
 * Used by manual Play (`⏯`) and Solved-Banner `Replay` (never destructively clears programme!).
 */
function startManualPlaybackFromStart(): void {
  if (program.drops.length === 0 && program.washes.length === 0) return;

  if (playbackMode === 'finish') {
    skipFinishPlayback();
    return;
  }

  cancelAndSettleAnimation();
  timelineView.closePopovers();
  winBanner.classList.add('hidden');

  if (prefersReducedMotion()) {
    playheadTurn = program.washes.length;
    syncDerivedBoard();
    persistCurrentProgram();
    evaluateProgramSolve('direct-celebrate-if-fresh');
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
    return;
  }

  const steps = buildFullProgramPlaybackSteps(currentLevel, program, 1);
  startStepQueue(steps, program.washes.length, 'manual', { startedFromBlank: true });
}

/**
 * Pause / Resume / Start whole-programme Play (`⏯` & Space):
 * - During Finish Playback: skips Finish Playback cleanly to solved banner.
 * - While playing: freezes mid-wash or mid-drop cleanly (preserving exact elapsed ms).
 * - While paused: resumes seamlessly from exact frozen frame & playhead.
 * - While idle: plays entire programme from Turn 1 (blank paper).
 */
function togglePlayPause(): void {
  if (playbackMode === 'finish') {
    skipFinishPlayback();
    return;
  }

  if (isActivelyPlaying()) {
    // Freeze cleanly on exact frame
    if (activeStep) {
      const elapsed = Math.max(
        0,
        Math.min(activeStep.durationMs, performance.now() - activeStep.startTime)
      );
      activeStep.pausedElapsedMs = elapsed;
    }
    if (playbackBeatTimerId !== null) {
      window.clearTimeout(playbackBeatTimerId);
      playbackBeatTimerId = null;
    }
    playbackPaused = true;
    sound.playTick(480);
    syncDynamicUI();
    scheduleRender();
    return;
  }

  if (playbackPaused) {
    // Resume seamlessly from exact frozen frame
    playbackPaused = false;
    sound.playTick(640);
    if (activeStep) {
      const savedElapsed = activeStep.pausedElapsedMs ?? 0;
      activeStep.startTime = performance.now() - savedElapsed;
      activeStep.pausedElapsedMs = null;
      syncDynamicUI();
      scheduleRender();
    } else if (playbackQueue.length > 0) {
      launchNextQueuedStep();
    } else {
      finishPlaybackSequence();
    }
    return;
  }

  startManualPlaybackFromStart();
}

/**
 * Step one moment backward (`⏪` & `[`) with EXACT time-reversal:
 * - If paused mid-wash/drop, reverses smoothly from current canonical progress `u` back to `0`.
 * - Otherwise un-lands drops at `playheadTurn` (if any) and plays wash `playheadTurn - 1` backwards
 *   at base speed (exact temporal inverse of Next/Play).
 */
function stepBackPlayhead(): void {
  if (playbackMode === 'finish') {
    skipFinishPlayback();
    return;
  }

  // If paused mid-step, smoothly reverse from current canonical progress `u` down to 0
  if (playbackPaused && activeStep) {
    const curStep = activeStep.step;
    const u = computeCanonicalProgress(
      activeStep.pausedElapsedMs ?? 0,
      activeStep.durationMs,
      curStep.direction
    );
    playbackPaused = false;
    playbackQueue = [];
    playbackMode = 'step';
    manualStartedFromBlank = false;

    if (curStep.kind === 'wash') {
      const revStep = recordWashStep(currentLevel, program, curStep.washIndex, 'reverse', 1);
      const dur = getStepDurationMs(revStep);
      activeStep = {
        step: revStep,
        startTime: performance.now() - (1 - u) * dur,
        durationMs: dur,
        pausedElapsedMs: null,
      };
      playbackTargetTurn = curStep.washIndex;
      playSoundForStep(revStep);
    } else {
      const revDrop = recordDropBeatStep(currentLevel, program, curStep.turnIndex, 'reverse', 1);
      if (revDrop) {
        const dur = getStepDurationMs(revDrop);
        activeStep = {
          step: revDrop,
          startTime: performance.now() - (1 - u) * dur,
          durationMs: dur,
          pausedElapsedMs: null,
        };
        if (curStep.turnIndex > 0) {
          playbackQueue = [recordWashStep(currentLevel, program, curStep.turnIndex - 1, 'reverse', 1)];
          playbackTargetTurn = curStep.turnIndex - 1;
        } else {
          playbackTargetTurn = 0;
        }
        playSoundForStep(revDrop);
      } else {
        cancelAndSettleAnimation();
      }
    }
    syncDynamicUI();
    scheduleRender();
    return;
  }

  // Already rewinding? Extend target back by 1 more turn smoothly!
  if (
    playbackMode === 'step' &&
    activeStep?.step.direction === 'reverse' &&
    playbackTargetTurn !== null &&
    playbackTargetTurn > 0
  ) {
    const extra = buildReverseTransitionSteps(
      currentLevel,
      program,
      playbackTargetTurn,
      playbackTargetTurn - 1,
      1
    );
    playbackQueue.push(...extra);
    playbackTargetTurn -= 1;
    syncDynamicUI();
    return;
  }

  cancelAndSettleAnimation();
  if (playheadTurn <= 0) return;

  timelineView.closePopovers();
  const target = playheadTurn - 1;

  if (prefersReducedMotion()) {
    playheadTurn = target;
    syncDerivedBoard();
    persistCurrentProgram();
    evaluateProgramSolve('quiet');
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
    return;
  }

  const steps = buildReverseTransitionSteps(currentLevel, program, playheadTurn, target);
  startStepQueue(steps, target, 'step');
}

/**
 * Step one moment forward (`⏩` & `]`) with forward wash smear animation:
 * - If paused mid-step, smoothly continues forward from current canonical progress `u` to `1`.
 */
function stepForwardOneWash(): void {
  if (playbackMode === 'finish') {
    skipFinishPlayback();
    return;
  }

  if (playbackPaused && activeStep) {
    const curStep = activeStep.step;
    const u = computeCanonicalProgress(
      activeStep.pausedElapsedMs ?? 0,
      activeStep.durationMs,
      curStep.direction
    );
    playbackPaused = false;
    playbackQueue = [];
    playbackMode = 'step';
    manualStartedFromBlank = false;

    if (curStep.kind === 'wash') {
      const fwdStep = recordWashStep(currentLevel, program, curStep.washIndex, 'forward', 1);
      const dur = getStepDurationMs(fwdStep);
      activeStep = {
        step: fwdStep,
        startTime: performance.now() - u * dur,
        durationMs: dur,
        pausedElapsedMs: null,
      };
      const arrivalDrop = recordDropBeatStep(
        currentLevel,
        program,
        curStep.washIndex + 1,
        'forward',
        1
      );
      if (arrivalDrop) playbackQueue = [arrivalDrop];
      playbackTargetTurn = curStep.washIndex + 1;
      playSoundForStep(fwdStep);
    } else {
      const fwdDrop = recordDropBeatStep(currentLevel, program, curStep.turnIndex, 'forward', 1);
      if (fwdDrop) {
        const dur = getStepDurationMs(fwdDrop);
        activeStep = {
          step: fwdDrop,
          startTime: performance.now() - u * dur,
          durationMs: dur,
          pausedElapsedMs: null,
        };
        playbackTargetTurn = curStep.turnIndex;
        playSoundForStep(fwdDrop);
      } else {
        cancelAndSettleAnimation();
      }
    }
    syncDynamicUI();
    scheduleRender();
    return;
  }

  // Already stepping forward? Extend target by +1 turn smoothly!
  if (
    playbackMode === 'step' &&
    activeStep?.step.direction === 'forward' &&
    playbackTargetTurn !== null &&
    playbackTargetTurn < program.washes.length
  ) {
    const extra = buildForwardTransitionSteps(
      currentLevel,
      program,
      playbackTargetTurn,
      playbackTargetTurn + 1,
      1
    );
    playbackQueue.push(...extra);
    playbackTargetTurn += 1;
    syncDynamicUI();
    return;
  }

  cancelAndSettleAnimation();
  if (playheadTurn >= program.washes.length) return;

  timelineView.closePopovers();
  const target = playheadTurn + 1;

  if (prefersReducedMotion()) {
    playheadTurn = target;
    syncDerivedBoard();
    persistCurrentProgram();
    evaluateProgramSolve(target === program.washes.length ? 'finish-playback-if-fresh' : 'quiet');
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
    return;
  }

  const steps = buildForwardTransitionSteps(currentLevel, program, playheadTurn, target, 1);
  startStepQueue(steps, target, 'step');
}

/**
 * Animate playhead to `targetTurn` (tapping any Turn header in the timeline):
 * - Later turn: plays washes forward sequentially.
 * - Earlier turn: plays exact time-reversed multi-wash rewind (last wash first, scaled gently, NEVER teleports).
 */
function setPlayheadTo(targetTurn: number): void {
  const clamped = Math.max(0, Math.min(program.washes.length, targetTurn));
  if (playbackMode === 'finish') {
    skipFinishPlayback();
  }
  cancelAndSettleAnimation();

  if (clamped === playheadTurn) {
    timelineView.scrollToTurn(playheadTurn);
    return;
  }

  if (prefersReducedMotion()) {
    playheadTurn = clamped;
    syncDerivedBoard();
    persistCurrentProgram();
    evaluateProgramSolve(
      clamped === program.washes.length ? 'finish-playback-if-fresh' : 'quiet'
    );
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
    return;
  }

  if (clamped < playheadTurn) {
    const steps = buildReverseTransitionSteps(currentLevel, program, playheadTurn, clamped);
    startStepQueue(steps, clamped, 'step');
  } else {
    const steps = buildForwardTransitionSteps(currentLevel, program, playheadTurn, clamped, 1);
    startStepQueue(steps, clamped, 'step');
  }
}

/**
 * Trigger automatic Finish Playback once per fresh solve:
 * - Completion & star recorded IMMEDIATELY (even if player skips!).
 * - Short settle -> full programme playback from blank paper -> short settle -> banner, pulse & sound.
 * - Respects `prefers-reduced-motion: reduce`.
 */
function triggerFinishPlayback(moves: number, par: number, sig: string): void {
  const prevNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
  recordCompletion(saveState, currentLevel.id, moves);
  markSignatureCelebrated(saveState, currentLevel.id, sig);
  syncLevelTitleChrome();
  const newNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
  lastUnlockedChapterNotice =
    newNaturalChapter > prevNaturalChapter ? newNaturalChapter : null;

  hoverCell = null;
  selectedDropId = null;
  hintBanner.classList.add('hidden');

  if (prefersReducedMotion()) {
    finalizeSolvedPresentation(moves, par, true);
    scheduleRender();
    return;
  }

  clearPlaybackTimers();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'finish';
  playbackTargetTurn = program.washes.length;
  finishPendingInfo = { moves, par };
  winBanner.classList.add('hidden');

  syncDynamicUI();
  scheduleRender();

  // Short settle before playing the whole programme from blank paper
  finishPreSettleTimerId = window.setTimeout(() => {
    finishPreSettleTimerId = null;
    if (playbackMode !== 'finish') return;

    const steps = buildFullProgramPlaybackSteps(currentLevel, program, 1);
    board = createBoardFromLevel(currentLevel);
    playheadTurn = 0;
    playbackQueue = steps;
    timelineView.scrollToTurn(0);

    if (playbackQueue.length === 0) {
      finishPlaybackSequence();
    } else {
      launchNextQueuedStep();
    }
  }, FINISH_PRE_SETTLE_MS);
}

function finalizeSolvedPresentation(moves: number, par: number, withCelebration: boolean): void {
  if (withCelebration) {
    selectedDropId = null;
    solvedPulseAt = performance.now();
    sound.playWin();
  }
  hoverCell = null;
  hintBanner.classList.add('hidden');
  populateWinBanner(moves, par);
  winBanner.classList.remove('hidden');
  syncDynamicUI();
}

// ============================================================================
// OPUS MAGNUM TIMELINE VIEW WIRING
// ============================================================================
const timelineView = new OpusTimelineView(opusTimelineHostEl, {
  onSelectDrop: (dropId) => {
    if (isFinishPlaybackActive()) {
      skipFinishPlayback();
      return;
    }
    cancelAndSettleAnimation();
    selectedDropId = dropId;
    syncDynamicUI();
    if (dropId !== null) {
      timelineView.scrollToDrop(dropId);
    }
    scheduleRender();
  },
  onDeleteDrop: (dropId) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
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
    if (target.turn < playheadTurn) {
      playheadTurn = target.turn;
    }
    clampPlayhead();
    persistCurrentProgram();
    sound.playUndo();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    scheduleRender();
  },
  onChangeDropInk: (dropId, newInk) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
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
    persistCurrentProgram();
    sound.playDot(false);
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    scheduleRender();
  },
  onDragTurnStart: (dropId) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    selectedDropId = dropId;
    const target = program.drops.find((d) => d.id === dropId);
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
    persistCurrentProgram();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    timelineView.scrollToDrop(dropId);
    scheduleRender();
  },
  onClickTurnSlot: (dropId, targetTurn) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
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
    persistCurrentProgram();
    sound.playTick(560 + targetTurn * 55);
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    timelineView.scrollToDrop(dropId);
    scheduleRender();
  },
  onDragWashStart: (washIndex) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    washDragOriginProgram = cloneProgram(program);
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
        const wLabel = w
          ? `${SOLVENT_META[w.solvent].formula}${DIR_META[w.dir].arrow}`
          : `W${washIndex + 1}`;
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
    persistCurrentProgram();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
  },
  onSetPlayhead: (turn) => {
    setPlayheadTo(turn);
  },
  onUpdateWash: (washId, patch) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    const wIdx = program.washes.findIndex((w) => w.id === washId);
    const res = updateWash(program, washId, patch);
    if (!res.changed) return;
    pushUndoSnapshot();
    program = res.next;
    if (wIdx >= 0 && playheadTurn > wIdx) {
      playheadTurn = wIdx;
    }
    persistCurrentProgram();
    sound.playTick(680);
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    scheduleRender();
  },
  onSwapWashes: (indexA, indexB) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    const res = swapWashes(program, indexA, indexB);
    if (!res.changed) return;
    pushUndoSnapshot();
    program = res.next;
    const earliest = Math.min(indexA, indexB);
    if (playheadTurn > earliest) {
      playheadTurn = earliest;
    }
    persistCurrentProgram();
    sound.playTick(680);
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    scheduleRender();
  },
  onDeleteWash: (washId) => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    const wIdx = program.washes.findIndex((w) => w.id === washId);
    const res = deleteWash(program, washId);
    if (!res.removed) return;
    pushUndoSnapshot();
    program = res.next;
    if (wIdx >= 0 && playheadTurn > wIdx) {
      playheadTurn = wIdx;
    }
    clampPlayhead();
    persistCurrentProgram();
    sound.playUndo();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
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
 * Pure programme-derived solved check: true ONLY when playhead is settled at the final turn,
 * not mid-drag, not mid-playback/pause, and the rendered final board matches target.
 */
function isDisplayedSolved(): boolean {
  if (dragPreviewProgram !== null) return false;
  if (isPlaybackEngaged()) return false;
  if (getProgramMoveCount(program) === 0) return false;
  if (playheadTurn !== program.washes.length) return false;
  return isLevelSolved(board, currentLevel);
}

function getProgramSignature(p: ProgramState): string {
  return JSON.stringify(programToActions(p, p.washes.length));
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

function scheduleRender(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(renderFrame);
}

function renderFrame(now: number): void {
  rafId = null;
  let needsMoreFrames = false;

  // Advance active wash / drop-beat step
  let animVisual: ActivePlaybackVisual | null = null;
  if (activeStep) {
    if (playbackPaused) {
      const elapsed = activeStep.pausedElapsedMs ?? 0;
      const u = computeCanonicalProgress(elapsed, activeStep.durationMs, activeStep.step.direction);
      animVisual = { step: activeStep.step, canonicalU: u };
    } else {
      const elapsed = Math.max(0, now - activeStep.startTime);
      if (elapsed >= activeStep.durationMs) {
        const finished = activeStep.step;
        activeStep = null;

        if (finished.kind === 'wash') {
          playheadTurn = finished.targetTurnAfter;
          board = finished.direction === 'forward' ? finished.postWashBoard : finished.preBoard;
        } else {
          playheadTurn = finished.turnIndex;
          board = finished.direction === 'forward' ? finished.afterBoard : finished.baseBoard;
        }

        const nextStep = playbackQueue[0];
        if (nextStep) {
          // Seamless 0ms handoff between a wash and its immediately paired drop-beat
          const immediatePair =
            (finished.kind === 'wash' &&
              finished.direction === 'forward' &&
              nextStep.kind === 'drop-beat' &&
              nextStep.turnIndex === finished.washIndex + 1) ||
            (finished.kind === 'drop-beat' &&
              finished.direction === 'reverse' &&
              nextStep.kind === 'wash' &&
              nextStep.washIndex === finished.turnIndex - 1);

          if (immediatePair) {
            launchNextQueuedStep();
            if (activeStep) {
              const stepNow = activeStep as ActiveStepRuntime;
              animVisual = {
                step: stepNow.step,
                canonicalU: computeCanonicalProgress(0, stepNow.durationMs, stepNow.step.direction),
              };
              needsMoreFrames = true;
            }
          } else {
            const beatMs =
              finished.direction === 'reverse'
                ? Math.round(INTER_STEP_BEAT_MS * 0.65)
                : INTER_STEP_BEAT_MS;
            syncDynamicUI();
            playbackBeatTimerId = window.setTimeout(() => {
              playbackBeatTimerId = null;
              launchNextQueuedStep();
            }, beatMs);
          }
        } else {
          finishPlaybackSequence();
        }
      } else {
        const u = computeCanonicalProgress(elapsed, activeStep.durationMs, activeStep.step.direction);
        animVisual = { step: activeStep.step, canonicalU: u };
        needsMoreFrames = true;
      }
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

  let highlightDropId: number | null = selectedDropId;
  if (holdPickerVisual?.phase === 'expanded' && holdPickerVisual.hoveredInk) {
    const hoveredDrop = holdPickerVisual.drops.find(
      (d) => d.ink === holdPickerVisual!.hoveredInk
    );
    if (hoveredDrop) highlightDropId = hoveredDrop.id;
  }

  const hasQueuedWashes = activeTurn < effProg.washes.length;
  const suppressMatchTicks = isPlaybackEngaged() || dragPreviewProgram !== null;

  renderPaperCanvas(paperCanvas, {
    board,
    targetBoard,
    playheadTurn: activeTurn,
    hoverCell: solved || isFinishPlaybackActive() ? null : hoverCell,
    selectedInk,
    selectToolActive,
    showLetterLabels,
    animation: animVisual,
    ripples,
    now,
    solvedPulseAt,
    isSolved: solved,
    programDrops: effProg.drops,
    selectedDropId: highlightDropId,
    boardDrag: boardDragVisual,
    holdPicker: holdPickerVisual,
    isInspectingEarlierTurn: hasQueuedWashes,
    suppressMatchTicks,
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

let hasBooted = false;

function loadLevel(index: number, updateUrl = false): void {
  const clamped = Math.max(0, Math.min(CAMPAIGN_LEVELS.length - 1, index));
  const candidate = CAMPAIGN_LEVELS[clamped];
  if (!isLevelUnlocked(saveState, candidate)) return;

  // Save outgoing level's programme before navigating away
  if (hasBooted) {
    cancelAndSettleAnimation();
    persistCurrentProgram();
  }
  hasBooted = true;

  currentLevelIndex = clamped;
  currentLevel = candidate;

  saveState.lastLevelId = currentLevel.id;
  writeSave(saveState);

  if (updateUrl && typeof history !== 'undefined') {
    const url = new URL(window.location.href);
    url.searchParams.set('level', currentLevel.id);
    history.replaceState(null, '', url.toString());
  }

  clearPlaybackTimers();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'idle';
  playbackTargetTurn = null;
  finishPendingInfo = null;
  manualStartedFromBlank = false;
  clearActiveBoardGesture();
  timelineView.closePopovers();

  // Restore any persisted programme for this level (never triggers Finish Playback on re-entry!)
  const restored = loadLevelProgram(saveState, currentLevel);
  program = restored.program;
  playheadTurn = restored.playheadTurn;
  undoStack = [];
  selectedDropId = null;

  targetBoard = createTargetBoard(
    currentLevel.width,
    currentLevel.height,
    currentLevel.target,
    currentLevel.wax
  );
  syncDerivedBoard();

  ripples = [];
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  hoverCell = null;
  selectToolActive = false;
  statusFlashText = null;

  if (!currentLevel.inks.includes(selectedInk)) {
    selectedInk = currentLevel.inks[0];
  }
  if (!currentLevel.solvents.includes(selectedSolvent)) {
    selectedSolvent = currentLevel.solvents[0];
  }

  levelHints = buildProgressiveHints(currentLevel);
  revealedHintStage = 0;

  closeToolsPopover();
  syncAllUI();
  // Quietly evaluate restored programme (shows solved banner without retriggering Finish Playback)
  evaluateProgramSolve('quiet');
  renderTargetPanels();
  scheduleRender();
}

function pushUndoSnapshot(): void {
  undoStack.push({ program: cloneProgram(program), playheadTurn });
}

function resetLevel(): void {
  if (isFinishPlaybackActive()) skipFinishPlayback();
  cancelAndSettleAnimation();
  if (getProgramMoveCount(program) === 0) return;

  // Make Reset reversible via Undo so work is never accidentally lost without recourse
  pushUndoSnapshot();
  sound.playUndo();

  clearActiveBoardGesture();
  timelineView.closePopovers();
  program = createInitialProgram();
  selectedDropId = null;
  playheadTurn = 0;
  selectedInk = currentLevel.inks[0];
  selectToolActive = false;
  selectedSolvent = currentLevel.solvents[0];
  hoverCell = null;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  ripples = [];
  statusFlashText = null;
  winBanner.classList.add('hidden');

  persistCurrentProgram();
  syncDerivedBoard();
  syncDynamicUI();
  scheduleRender();
}

function undoMove(): void {
  if (isFinishPlaybackActive()) skipFinishPlayback();
  cancelAndSettleAnimation();
  const prev = undoStack.pop();
  if (!prev) return;
  sound.playUndo();
  clearActiveBoardGesture();
  timelineView.closePopovers();
  program = prev.program;
  playheadTurn = prev.playheadTurn;
  if (selectedDropId !== null && !program.drops.some((d) => d.id === selectedDropId)) {
    selectedDropId = null;
  }
  clampPlayhead();
  persistCurrentProgram();
  syncDerivedBoard();
  evaluateProgramSolve('quiet');
  timelineView.scrollToTurn(playheadTurn);
  scheduleRender();
}

// ============================================================================
// CORE GAME ACTIONS (PLACE DROP / IMMEDIATE DIRECTION WASH / SOLVE CHECK)
// ============================================================================
function placeNewDrop(ink: InkId, x: number, y: number): boolean {
  if (isFinishPlaybackActive()) {
    skipFinishPlayback();
    return false;
  }
  cancelAndSettleAnimation();
  if (board.wax[y * board.width + x]) return false;

  const targetTurn = getActiveTurn();
  const prevCell = board.cells[y * board.width + x];
  const res = addDrop(program, ink, x, y, targetTurn);

  if (res.rejectedReason === 'same-ink-same-cell' || !res.drop) {
    flashStatus(`${INK_META[ink].name} is already on ${formatCoord(x, y)}.`);
    return false;
  }

  pushUndoSnapshot();
  program = res.next;
  persistCurrentProgram();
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

  evaluateProgramSolve('finish-playback-if-fresh');
  timelineView.scrollToDrop(res.drop.id);
  scheduleRender();
  return true;
}

/**
 * Immediate direction wash (§3):
 * Tapping ← ↑ ↓ → immediately inserts a wash of the armed solvent at the current playhead turn
 * (splitting the programme there — never silently appending at the end), updates the timeline,
 * and plays the forward smear animation advancing the playhead past the new wash.
 */
function performImmediateWash(dir: Direction): void {
  if (isFinishPlaybackActive()) {
    skipFinishPlayback();
    return;
  }
  cancelAndSettleAnimation();
  if (isDisplayedSolved()) return;
  if (!currentLevel.directions.includes(dir)) return;

  if (!boardHasAnyPigment(board)) {
    flashStatus('Place at least one drop of ink on the paper before washing.');
    return;
  }

  timelineView.closePopovers();
  const afterTurn = getActiveTurn();
  const wasInsertingMidProgram = afterTurn < program.washes.length;

  pushUndoSnapshot();
  const added = addWash(program, selectedSolvent, dir, afterTurn);
  program = added.next;
  const arrivalTurn = afterTurn + 1;

  if (wasInsertingMidProgram) {
    flashStatus(
      `Inserted ${SOLVENT_META[selectedSolvent].formula}${DIR_META[dir].arrow} after T${
        afterTurn + 1
      }`
    );
  }

  if (prefersReducedMotion()) {
    playheadTurn = arrivalTurn;
    syncDerivedBoard();
    persistCurrentProgram();
    timelineView.scrollToTurn(playheadTurn);
    evaluateProgramSolve('finish-playback-if-fresh');
    scheduleRender();
    return;
  }

  // Persist optimistically at arrivalTurn so reloads mid-wash keep the newly inserted wash
  saveLevelProgram(saveState, currentLevel.id, program, arrivalTurn);
  const steps = buildForwardTransitionSteps(currentLevel, program, afterTurn, arrivalTurn, 1);
  startStepQueue(steps, arrivalTurn, 'step');
}

/**
 * Derive solved state strictly from the current programme at the final turn.
 * - Fresh solve (signature never celebrated for this level):
 *   - `finish-playback-if-fresh`: records completion/star immediately, then plays full programme
 *     from blank paper once, then shows solved banner/pulse/sound.
 *   - `direct-celebrate-if-fresh`: used when manual Play JUST played the whole programme from
 *     blank paper and uncovered a fresh solve — records immediately and celebrates right away.
 * - Already-celebrated solve (re-entry, scrubbing, editing back to celebrated state, manual Play):
 *   shows solved banner quietly with ZERO retrigger of Finish Playback!
 */
function evaluateProgramSolve(mode: SolveEvaluationMode): void {
  const solved = isDisplayedSolved();

  if (solved) {
    const sig = getProgramSignature(program);
    const moves = getProgramMoveCount(program);
    const par = currentLevel.canonicalSolution.length;
    const alreadyCelebrated = hasCelebratedSignature(saveState, currentLevel.id, sig);

    if (!alreadyCelebrated) {
      if (mode === 'finish-playback-if-fresh') {
        triggerFinishPlayback(moves, par, sig);
        return;
      }

      const prevNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      recordCompletion(saveState, currentLevel.id, moves);
      markSignatureCelebrated(saveState, currentLevel.id, sig);
      syncLevelTitleChrome();
      const newNaturalChapter = getNaturalHighestUnlockedChapter(saveState);
      lastUnlockedChapterNotice =
        newNaturalChapter > prevNaturalChapter ? newNaturalChapter : null;

      finalizeSolvedPresentation(moves, par, mode === 'direct-celebrate-if-fresh');
      return;
    }

    finalizeSolvedPresentation(moves, par, false);
    return;
  }

  winBanner.classList.add('hidden');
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
  const finishLocked = isFinishPlaybackActive();
  const disabled = isDisplayedSolved() || finishLocked;

  btnSelectTool.disabled = disabled;
  btnSelectTool.setAttribute('aria-pressed', String(selectToolActive));

  for (const inkId of currentLevel.inks) {
    const meta = INK_META[inkId];
    // Selected ink ALWAYS retains its active black border in EVERY mode (including Select mode!)
    const isActive = inkId === selectedInk;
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
      if (isFinishPlaybackActive()) {
        skipFinishPlayback();
        return;
      }
      if (isDisplayedSolved()) return;
      selectedInk = inkId;
      selectToolActive = false;
      selectedDropId = null;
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

function describeCellState(c: CellState): string {
  const parts: string[] = [];
  for (const p of PIGMENTS) {
    if (c[p] === 1) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name}`);
    else if (c[p] >= 2) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name} ×${c[p]}`);
  }
  return parts.length > 0 ? parts.join(' + ') : 'Empty';
}

function updateCellInspector(): void {
  if (isFinishPlaybackActive()) {
    cellInspectorEl.textContent = 'Sheet matched · playing back… tap to skip';
    cellInspectorEl.classList.remove('hidden');
    return;
  }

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
  const activeTurn = getActiveTurn();
  const isFinalTurn = activeTurn === program.washes.length && !isPlaybackEngaged();
  const isMatch = hasTarget && isFinalTurn && cellsEqual(live, target);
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

function getPlaybackStatusLabel(): string | null {
  if (playbackMode === 'finish') return 'Solved · Playback';
  if (playbackPaused) return 'Paused';
  if (activeStep) {
    return activeStep.step.direction === 'reverse' ? 'Rewinding' : 'Playing';
  }
  if (playbackBeatTimerId !== null) {
    const nextDir = playbackQueue[0]?.direction;
    return nextDir === 'reverse' ? 'Rewinding' : 'Playing';
  }
  return null;
}

function syncDynamicUI(): void {
  const moveCount = getProgramMoveCount(program);
  const solved = isDisplayedSolved();
  const finishPlaying = isFinishPlaybackActive();
  const playingNow = isActivelyPlaying();
  const activeTurn = getActiveTurn();
  const hasQueuedWashes = activeTurn < program.washes.length;
  const hasAnyProgram = program.drops.length > 0 || program.washes.length > 0;
  const currentBoardHasPigment = boardHasAnyPigment(
    deriveBoardAtTurn(currentLevel, program, activeTurn)
  );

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
  paperSheetEl.classList.toggle('is-select-mode', selectToolActive && !solved);
  paperSheetEl.classList.toggle('is-finish-playback', finishPlaying);
  paperSheetEl.dataset.playheadTurn = String(activeTurn);
  paperSheetEl.dataset.playbackMode = playbackMode;
  paperSheetEl.dataset.playbackPaused = String(playbackPaused);
  paperSheetEl.dataset.playbackStep = activeStep?.step.kind ?? '';
  paperSheetEl.dataset.solved = String(solved);

  // Swap ink + solvent tray with solved banner cleanly while keeping wash/transport row fixed!
  playControlsWrapEl.classList.toggle('hidden', solved);
  if (!solved) {
    winBanner.classList.add('hidden');
  }

  btnUndo.disabled = undoStack.length === 0 || finishPlaying;
  btnReset.disabled = moveCount === 0 || finishPlaying;
  updateLevelNavButtons();

  if (selectToolActive) {
    inkPanelHintEl.textContent = 'Select · tap pigment or stacked cell';
  } else {
    inkPanelHintEl.textContent = 'Tap to place · drag drop to move';
  }

  const sMeta = SOLVENT_META[selectedSolvent];
  washStatusHintEl.textContent = `${sMeta.name} armed`;
  if (finishPlaying) {
    washInsertHintEl.textContent = 'Playing solve…';
  } else if (playbackPaused) {
    washInsertHintEl.textContent = 'Paused · tap ▶ to resume';
  } else if (hasQueuedWashes) {
    washInsertHintEl.textContent = `Arrow inserts ${sMeta.formula} after T${activeTurn + 1}`;
  } else {
    washInsertHintEl.textContent = `Arrow washes ${sMeta.name} now`;
  }

  const solventControlsDisabled = solved || finishPlaying;
  washCardEl.classList.toggle('is-ethanol', selectedSolvent === 'ethanol');
  btnSolventWater.classList.toggle('active', selectedSolvent === 'water');
  btnSolventWater.setAttribute('aria-checked', String(selectedSolvent === 'water'));
  btnSolventWater.disabled = solventControlsDisabled;
  btnSolventEthanol.classList.toggle('active', selectedSolvent === 'ethanol');
  btnSolventEthanol.setAttribute('aria-checked', String(selectedSolvent === 'ethanol'));
  btnSolventEthanol.disabled = solventControlsDisabled;

  // Immediate wash direction buttons (left cluster)
  const dirButtons: Direction[] = ['W', 'N', 'S', 'E'];
  const singleDir = currentLevel.directions.length === 1;
  dirPadEl.classList.toggle('single-dir', singleDir);
  const dirsDisabled = solved || finishPlaying || !currentBoardHasPigment;
  for (const d of dirButtons) {
    const b = $<HTMLButtonElement>(`btn-dir-${d}`);
    const unlocked = currentLevel.directions.includes(d);
    b.classList.toggle('hidden', !unlocked);
    b.disabled = dirsDisabled;
    const dMeta = DIR_META[d];
    b.title = hasQueuedWashes
      ? `Insert ${sMeta.name} ${dMeta.arrow} after T${activeTurn + 1} (${dMeta.label})`
      : `Wash ${sMeta.name} ${dMeta.arrow} immediately (${dMeta.label})`;
  }

  // Thumb-sized transport buttons (right cluster — ALWAYS visible, NO jump-to-end!)
  const canStepBack =
    !finishPlaying &&
    (activeTurn > 0 ||
      (playbackPaused && activeStep !== null) ||
      (activeStep?.step.direction === 'reverse' && (playbackTargetTurn ?? 0) > 0));
  const canStepForward =
    !finishPlaying &&
    (activeTurn < program.washes.length ||
      (playbackPaused && activeStep !== null) ||
      (activeStep?.step.direction === 'forward' &&
        (playbackTargetTurn ?? program.washes.length) < program.washes.length));

  btnTransportPrev.disabled = !canStepBack;
  btnTransportNext.disabled = !canStepForward;
  btnTransportNext.classList.toggle(
    'is-queued',
    !finishPlaying && !playingNow && !playbackPaused && hasQueuedWashes
  );

  btnTransportPlay.disabled = !hasAnyProgram && !finishPlaying;
  const showPauseIcon = playingNow && !finishPlaying;
  trIconPlayEl.classList.toggle('hidden', showPauseIcon);
  trIconPauseEl.classList.toggle('hidden', !showPauseIcon);
  btnTransportPlay.classList.toggle('is-playing', showPauseIcon);
  btnTransportPlay.classList.toggle('is-paused', playbackPaused);
  btnTransportPlay.setAttribute('aria-pressed', String(showPauseIcon));
  btnTransportPlay.setAttribute(
    'aria-label',
    finishPlaying
      ? 'Skip finish playback'
      : showPauseIcon
        ? 'Pause playback'
        : playbackPaused
          ? 'Resume playback'
          : 'Play programme from Turn 1'
  );
  btnTransportPlay.title = finishPlaying
    ? 'Skip playback (Space)'
    : showPauseIcon
      ? 'Pause mid-wash (Space)'
      : playbackPaused
        ? 'Resume playback (Space)'
        : 'Play whole programme from Turn 1 (Space)';

  renderInkTray();
  timelineView.render({
    program,
    level: currentLevel,
    selectedDropId,
    playheadTurn: activeTurn,
    playbackLabel: getPlaybackStatusLabel(),
    disabled: finishPlaying,
  });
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
    chapterKickerEl.textContent = 'Interlude';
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
// PROGRESSIVE HINTS (FLOATING OVERLAY — ZERO BOARD SHRINKAGE)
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
// PERSISTENT LAB NOTES OVERLAY MODAL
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
// CAMPAIGN MAP MODAL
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
      title.innerHTML = `<span>Chapter ${chNum} · ${displayTitle}</span><span>${solvedInCh}/${levels.length}</span>`;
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
// PROGRESS-GATED FIELD GUIDE MODAL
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

  // Tap anywhere on paper skips Finish Playback immediately!
  if (isFinishPlaybackActive()) {
    ev.preventDefault();
    skipFinishPlayback();
    return;
  }

  if (boardGesture !== null) return;

  // Editing/tapping during rewind or playback cancels animation instantly & settles cleanly!
  if (isPlaybackEngaged()) {
    cancelAndSettleAnimation();
    syncDynamicUI();
  }

  ev.preventDefault();

  const cell = getCanvasCellFromPointer(ev);
  if (!cell) return;
  if (board.wax[cell.y * board.width + cell.x]) {
    flashStatus(`${formatCoord(cell.x, cell.y)} is wax — cannot drop ink here.`, 1600);
    return;
  }

  const activeTurn = getActiveTurn();
  const dropsAtCell = getDropsAtCell(program, cell.x, cell.y);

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

  // Stacked cell (2+ drops): arm press-and-hold quadrant selector (~350ms)
  if (dropsAtCell.length >= 2) {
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

  // 1. Expanded hold-picker: track finger slide into TL/TR/BL/BR quadrants or centre cancel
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

  // 2. Pending gesture crosses drag threshold BEFORE hold triggers -> cancel hold & start drag
  if (boardGesture.kind === 'pending' && movedPx > DRAG_THRESHOLD_PX) {
    if (boardGesture.holdTimer !== null) {
      window.clearTimeout(boardGesture.holdTimer);
      boardGesture.holdTimer = null;
    }
    holdPickerVisual = null;

    if (boardGesture.dragDrop) {
      cancelAndSettleAnimation();
      boardGesture.kind = 'dragging-drop';
      const d = boardGesture.dragDrop;
      selectedDropId = d.id;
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
      clearActiveBoardGesture();
      scheduleRender();
      return;
    }
  }

  // 3. Active Board Drop drag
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
        flashStatus(
          `${INK_META[drop.ink].name} already occupies ${formatCoord(cell.x, cell.y)}`,
          1200
        );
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

    if (
      !canceled &&
      !wasBlocked &&
      finalCell &&
      (finalCell.x !== drop.x || finalCell.y !== drop.y)
    ) {
      const moved = moveDropCell(program, drop.id, finalCell.x, finalCell.y);
      if (moved.changed) {
        pushUndoSnapshot();
        program = moved.next;
        if (drop.turn < playheadTurn) {
          playheadTurn = drop.turn;
        }
        persistCurrentProgram();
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
    evaluateProgramSolve('finish-playback-if-fresh');
    if (selectedDropId !== null) {
      timelineView.scrollToDrop(selectedDropId);
    }
    scheduleRender();
    return;
  }

  // 3. Clean Tap (< 8px move, < 350ms hold)
  clearActiveBoardGesture();
  if (canceled) {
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

  const activeTurn = getActiveTurn();
  const dropsAtCell = gesture.dropsAtCell;
  const solved = isDisplayedSolved();

  // 3a. In Select mode or Solved state: tapping a separated pigment OR origin drop selects & reveals its timeline row!
  if (selectToolActive || solved) {
    const contributors = getDropsContributingToCell(currentLevel, program, x, y, activeTurn);
    const combined: ProgramDrop[] = [];
    const seen = new Set<number>();
    for (const d of [...dropsAtCell, ...contributors]) {
      if (!seen.has(d.id)) {
        seen.add(d.id);
        combined.push(d);
      }
    }

    if (combined.length === 0) {
      if (selectedDropId !== null) {
        selectedDropId = null;
        syncDynamicUI();
        scheduleRender();
      }
      return;
    }

    const selIdx = combined.findIndex((d) => d.id === selectedDropId);
    if (combined.length === 1) {
      selectedDropId = selIdx === 0 ? null : combined[0].id;
      sound.playTick(720);
    } else {
      const nextIdx = selIdx < 0 ? 0 : (selIdx + 1) % combined.length;
      selectedDropId = combined[nextIdx].id;
      sound.playTick(720 + nextIdx * 55);
    }

    if (selectedDropId !== null) {
      const chosen = combined.find((d) => d.id === selectedDropId)!;
      const phase =
        chosen.turn === activeTurn ? 'Now' : chosen.turn < activeTurn ? 'Past' : 'Next';
      flashStatus(
        `${INK_META[chosen.ink].name} ${formatCoord(chosen.x, chosen.y)} (T${chosen.turn + 1} · ${phase})`,
        1800
      );
    }
    syncDynamicUI();
    if (selectedDropId !== null) {
      timelineView.scrollToDrop(selectedDropId);
    }
    scheduleRender();
    return;
  }

  // 3b. Empty-of-origin cell tap in Ink-placing mode
  if (dropsAtCell.length === 0) {
    placeNewDrop(selectedInk, x, y);
    return;
  }

  // 3c. Occupied origin cell tap (1+ drops, including past & future ghosts!)
  const selectedIdx = dropsAtCell.findIndex((d) => d.id === selectedDropId);
  const alreadyHasSelectedInk = dropsAtCell.some((d) => d.ink === selectedInk);

  // Stack a DIFFERENT ink when an ink bottle is armed and this cell isn't currently being cycled
  if (!alreadyHasSelectedInk && selectedIdx < 0) {
    placeNewDrop(selectedInk, x, y);
    return;
  }

  // Otherwise: select or cycle through the drops in this cell (fixed corner order G -> V -> O -> K)
  // AND reveal its timeline row!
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
// TOOL, IMMEDIATE WASH, TRANSPORT, NOTES, MAP, GUIDE & KEYBOARD LISTENERS
// ============================================================================
btnSelectTool.addEventListener('click', () => {
  if (isFinishPlaybackActive()) {
    skipFinishPlayback();
    return;
  }
  if (isDisplayedSolved()) return;
  selectToolActive = !selectToolActive;
  syncDynamicUI();
  scheduleRender();
});

// Solvent switching
btnSolventWater.addEventListener('click', () => {
  if (isFinishPlaybackActive()) {
    skipFinishPlayback();
    return;
  }
  if (isDisplayedSolved()) return;
  selectedSolvent = 'water';
  syncDynamicUI();
  scheduleRender();
});

btnSolventEthanol.addEventListener('click', () => {
  if (isFinishPlaybackActive()) {
    skipFinishPlayback();
    return;
  }
  if (isDisplayedSolved()) return;
  if (!currentLevel.solvents.includes('ethanol')) return;
  selectedSolvent = 'ethanol';
  syncDynamicUI();
  scheduleRender();
});

// Direction buttons: IMMEDIATELY insert wash at current playhead turn and play smear animation!
for (const dir of ['W', 'N', 'S', 'E'] as Direction[]) {
  const btn = $<HTMLButtonElement>(`btn-dir-${dir}`);
  btn.addEventListener('click', () => {
    performImmediateWash(dir);
  });
}

// Thumb-sized transport controls (Prev / Play-Pause / Next — NO jump-to-end!)
btnTransportPrev.addEventListener('click', stepBackPlayhead);
btnTransportPlay.addEventListener('click', togglePlayPause);
btnTransportNext.addEventListener('click', stepForwardOneWash);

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

// Solved-banner Replay plays the programme animation from blank paper (NEVER destructively clears!)
btnReplayLevel.addEventListener('click', () => startManualPlaybackFromStart());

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

// Keyboard shortcuts (strictly bypasses INPUT / TEXTAREA; NO jump-to-end shortcut!)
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
    if (isFinishPlaybackActive()) {
      skipFinishPlayback();
      return;
    }
    closeToolsPopover();
    timelineView.closePopovers();
    closeLevelsModal();
    closeGuideModal();
    closeNotesModal();
    hintBanner.classList.add('hidden');
    if (selectedDropId !== null) {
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
  if (ev.key === ' ') {
    if (document.activeElement?.tagName === 'BUTTON') return;
    ev.preventDefault();
    togglePlayPause();
  } else if (ev.key === 'Enter' && isFinishPlaybackActive()) {
    ev.preventDefault();
    skipFinishPlayback();
  } else if (key === 'z') {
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
  } else if (key === 's' && currentLevel.inks.length > 1) {
    ev.preventDefault();
    btnSelectTool.click();
  } else if ((ev.key === 'Delete' || ev.key === 'Backspace') && selectedDropId !== null) {
    ev.preventDefault();
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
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
      persistCurrentProgram();
      sound.playUndo();
      syncDerivedBoard();
      evaluateProgramSolve('finish-playback-if-fresh');
      scheduleRender();
    } else {
      undoStack.pop();
    }
  } else if (isDisplayedSolved() || isFinishPlaybackActive()) {
    return;
  } else if (key === '1' && currentLevel.inks.includes('K')) {
    selectedInk = 'K';
    selectToolActive = false;
    selectedDropId = null;
    syncDynamicUI();
    scheduleRender();
  } else if (key === '2' && currentLevel.inks.includes('G')) {
    selectedInk = 'G';
    selectToolActive = false;
    selectedDropId = null;
    syncDynamicUI();
    scheduleRender();
  } else if (key === '3' && currentLevel.inks.includes('V')) {
    selectedInk = 'V';
    selectToolActive = false;
    selectedDropId = null;
    syncDynamicUI();
    scheduleRender();
  } else if (key === '4' && currentLevel.inks.includes('O')) {
    selectedInk = 'O';
    selectToolActive = false;
    selectedDropId = null;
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
    performImmediateWash('E');
  } else if (ev.key === 'ArrowLeft' && currentLevel.directions.includes('W')) {
    ev.preventDefault();
    performImmediateWash('W');
  } else if (ev.key === 'ArrowDown' && currentLevel.directions.includes('S')) {
    ev.preventDefault();
    performImmediateWash('S');
  } else if (ev.key === 'ArrowUp' && currentLevel.directions.includes('N')) {
    ev.preventDefault();
    performImmediateWash('N');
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
