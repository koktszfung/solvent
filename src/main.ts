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
  WashResult,
  formatCoord,
} from './engine/types';
import {
  applyDot,
  cellTotal,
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
  computeSingleDirectionPreview,
  createInitialProgram,
  deleteDrop,
  deleteWash,
  deriveBoardAtTurn,
  getDropsAtCell,
  getDropsContributingToCell,
  getProgramMoveCount,
  hasSameInkAtCell,
  isProgramSolved,
  isSingleDirectionPreviewLevel,
  moveDropCell,
  moveDropTurn,
  programToActions,
  reorderWash,
  shiftWashGate,
  swapWashes,
  traceDropThroughProgram,
  updateWash,
} from './engine/timeline';
import {
  BASE_WASH_TOTAL_MS,
  FINISH_BRACKET_FADE_MS,
  FINISH_DRY_HOLD_MS,
  FINISH_PRE_SETTLE_MS,
  INTER_STEP_BEAT_MS,
  PlaybackStep,
  buildFinishReplaySteps,
  buildForwardTransitionSteps,
  buildFullProgramPlaybackSteps,
  buildReverseTransitionSteps,
  computeCanonicalProgress,
  computeRewindSpeedScale,
  easeOutCubic,
  getStepDurationMs,
  recordDropBeatStep,
  recordWashStep,
} from './engine/animation';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActivePlaybackVisual,
  BoardDragVisual,
  DotRipple,
  FinishPerformanceVisual,
  HoldPickerVisual,
  ReplayRibbon,
  cellCenterPx,
  computeBoardGeometry,
  pixelToCell,
  renderPaperCanvas,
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
  hasCelebratedSignature,
  loadLevelProgram,
  loadSave,
  markSignatureCelebrated,
  recordCompletion,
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
const winSummaryLine = $('win-summary-line');
const btnReplayLevel = $<HTMLButtonElement>('btn-replay-level');
const btnNextLevel = $<HTMLButtonElement>('btn-next-level');

const opusTimelineHostEl = $('opus-timeline');
const cellInspectorEl = $('cell-inspector');
const pigmentBudgetEl = $('pigment-budget');

const inkPanelTitleEl = $('ink-panel-title');
const solventPanelTitleEl = $('solvent-panel-title');
const btnSelectTool = $<HTMLButtonElement>('btn-select-tool');
const inkTrayEl = $('ink-tray');
const washCardEl = document.querySelector<HTMLElement>('.wash-card')!;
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
  kind: 'pending' | 'dragging-drop' | 'hold-expanded' | 'cell-inspect';
  dragDrop: ProgramDrop | null;
  lastValidCell: { x: number; y: number } | null;
  holdTimer: number | null;
}

const DRAG_THRESHOLD_PX = 8;
const TAP_JITTER_PX = 18;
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
let finishPendingInfo: { moves: number; par: number; celebrate: boolean } | null = null;
let manualStartedFromBlank = false;

// Finish Replay performance choreography state
let finishReplayStartedAt: number | null = null;
let finishDryStartedAt: number | null = null;
let replayRibbons: ReplayRibbon[] = [];

let hoverCell: { x: number; y: number } | null = null;
let showLetterLabels = saveState.showLetterLabels;

// Interactive gesture & long-press pigment-composition inspect state
let boardGesture: BoardGesture | null = null;
let boardDragVisual: BoardDragVisual | null = null;
let holdPickerVisual: HoldPickerVisual | null = null;
let inspectCell: { x: number; y: number } | null = null;
let inspectUntil = 0;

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

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

// ============================================================================
// UNIFIED PLAYBACK, PAUSE, TIME-REVERSAL & FINISH REPLAY PERFORMANCE ENGINE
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

function resetFinishPerformanceState(): void {
  finishReplayStartedAt = null;
  finishDryStartedAt = null;
  replayRibbons = [];
}

function clampPlayhead(): void {
  playheadTurn = Math.max(0, Math.min(program.washes.length, playheadTurn));
}

function playSoundForStep(step: PlaybackStep): void {
  if (step.kind === 'wash') {
    const speedScale = BASE_WASH_TOTAL_MS / Math.max(1, getStepDurationMs(step));
    if (step.direction === 'forward') {
      sound.playWash(step.run.solvent === 'ethanol', step.hitAnyWax, step.hasDeepResult, speedScale);
    } else {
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
  resetFinishPerformanceState();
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
 * Silently jump Finish Replay to the settled dried chromatogram + solved banner on tap/key.
 * Completion/star was ALREADY recorded immediately on solve. Never advertised in UI.
 */
function skipFinishPlayback(): void {
  if (playbackMode !== 'finish') return;
  const info = finishPendingInfo;
  clearPlaybackTimers();
  resetFinishPerformanceState();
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
    finalizeSolvedPresentation(info.moves, info.par, info.celebrate);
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
    // Hold on the settled sheet while ribbons fade, paper dries, spot edges sharpen & ghost origins fade last
    finishDryStartedAt = performance.now();
    finishPostSettleTimerId = window.setTimeout(() => {
      finishPostSettleTimerId = null;
      resetFinishPerformanceState();
      playbackMode = 'idle';
      finishPendingInfo = null;
      if (finishInfo && isDisplayedSolved()) {
        finalizeSolvedPresentation(finishInfo.moves, finishInfo.par, finishInfo.celebrate);
      } else {
        evaluateProgramSolve('quiet');
      }
      scheduleRender();
    }, FINISH_DRY_HOLD_MS);
    syncDynamicUI();
    scheduleRender();
    return;
  }

  resetFinishPerformanceState();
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
  if (mode !== 'finish') {
    resetFinishPerformanceState();
  }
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
 * Play the whole programme from blank paper via transport Play (`⏯` / Space).
 * Uses normal transient trails; never destructively clears the programme and never retriggers Finish Replay.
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
 * Solved-banner `Replay`: non-destructively replays the Finish Replay performance from blank paper
 * (lingering ribbons, slowed final wash, drying chromatogram) and returns to the solved banner.
 */
function startSolvedPerformanceReplay(): void {
  if (program.drops.length === 0 && program.washes.length === 0) return;
  if (playbackMode === 'finish') {
    skipFinishPlayback();
    return;
  }
  cancelAndSettleAnimation();
  timelineView.closePopovers();
  winBanner.classList.add('hidden');

  const moves = getProgramMoveCount(program);
  const par = currentLevel.canonicalSolution.length;

  if (prefersReducedMotion()) {
    playheadTurn = program.washes.length;
    syncDerivedBoard();
    finalizeSolvedPresentation(moves, par, false);
    scheduleRender();
    return;
  }

  clearPlaybackTimers();
  resetFinishPerformanceState();
  activeStep = null;
  playbackPaused = false;
  playbackMode = 'finish';
  playbackTargetTurn = program.washes.length;
  finishPendingInfo = { moves, par, celebrate: false };
  finishReplayStartedAt = performance.now();

  const steps = buildFinishReplaySteps(currentLevel, program);
  board = createBoardFromLevel(currentLevel);
  playheadTurn = 0;
  playbackQueue = steps;
  timelineView.scrollToTurn(0);

  if (playbackQueue.length === 0) {
    finishPlaybackSequence();
  } else {
    launchNextQueuedStep();
  }
}

/**
 * Pause / Resume / Start whole-programme Play (`⏯` & Space):
 * - During Finish Replay: silently settles to solved chromatogram + banner.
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
 * Step one moment backward (`⏪` & `[`) with brisk EXACT time-reversal (~1.75x single wash,
 * speeding up further per wash on multi-wash rewinds, never teleported, never opposite-dir wash).
 */
function stepBackPlayhead(): void {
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
    const revScale = computeRewindSpeedScale(1);

    if (curStep.kind === 'wash') {
      const revStep = recordWashStep(currentLevel, program, curStep.washIndex, 'reverse', revScale);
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
      const revDrop = recordDropBeatStep(
        currentLevel,
        program,
        curStep.turnIndex,
        'reverse',
        revScale
      );
      if (revDrop) {
        const dur = getStepDurationMs(revDrop);
        activeStep = {
          step: revDrop,
          startTime: performance.now() - (1 - u) * dur,
          durationMs: dur,
          pausedElapsedMs: null,
        };
        if (curStep.turnIndex > 0) {
          playbackQueue = [
            recordWashStep(currentLevel, program, curStep.turnIndex - 1, 'reverse', revScale),
          ];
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

  // Already rewinding? Extend target back by 1 more turn at accelerated multi-wash rewind speed!
  if (
    playbackMode === 'step' &&
    activeStep?.step.direction === 'reverse' &&
    playbackTargetTurn !== null &&
    playbackTargetTurn > 0
  ) {
    const queuedWashes = playbackQueue.filter((s) => s.kind === 'wash').length + 2;
    const extra = buildReverseTransitionSteps(
      currentLevel,
      program,
      playbackTargetTurn,
      playbackTargetTurn - 1,
      computeRewindSpeedScale(queuedWashes)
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
 * - Earlier turn: plays brisk exact time-reversed multi-wash rewind (last wash first, NEVER teleports).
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
 * Trigger Finish Replay performance once per fresh solve:
 * - Completion & star recorded IMMEDIATELY (even if skipped silently).
 * - Target brackets fade away as replay begins; trails linger as watercolour ribbons;
 *   final wash slows (~0.6x); sheet holds, ribbons fade, paper dries & spot edges sharpen,
 *   ghost origins fade last; then solved banner, subtle pulse & chime appear.
 * - Respects `prefers-reduced-motion: reduce`.
 * - ZERO "tap to skip" text anywhere.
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
  inspectCell = null;
  statusFlashText = null;
  hintBanner.classList.add('hidden');
  timelineView.hideFirstInteractionHint();

  if (prefersReducedMotion()) {
    playheadTurn = program.washes.length;
    syncDerivedBoard();
    persistCurrentProgram();
    timelineView.scrollToTurn(playheadTurn);
    finalizeSolvedPresentation(moves, par, true);
    scheduleRender();
    return;
  }

  clearPlaybackTimers();
  resetFinishPerformanceState();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'finish';
  playbackTargetTurn = program.washes.length;
  finishPendingInfo = { moves, par, celebrate: true };
  winBanner.classList.add('hidden');

  syncDynamicUI();
  scheduleRender();

  // Brief settle before curtains rise on the full-programme performance
  finishPreSettleTimerId = window.setTimeout(() => {
    finishPreSettleTimerId = null;
    if (playbackMode !== 'finish') return;

    finishReplayStartedAt = performance.now();
    replayRibbons = [];
    const steps = buildFinishReplaySteps(currentLevel, program);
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
  onFirstInteraction: () => {
    if (
      !saveState.seenTimelineHint &&
      (program.drops.length > 0 || program.washes.length > 0) &&
      !isFinishPlaybackActive()
    ) {
      saveState.seenTimelineHint = true;
      writeSave(saveState);
      timelineView.showFirstInteractionHint('Drag drops or wash bars to retime & swap');
    }
  },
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
      flashStatus(`${INK_META[newInk].name} already on ${formatCoord(target.x, target.y)}`);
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
  onDragWashStart: () => {
    if (isFinishPlaybackActive()) skipFinishPlayback();
    cancelAndSettleAnimation();
    washDragOriginProgram = cloneProgram(program);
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
      }
    }
    clampPlayhead();
    persistCurrentProgram();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
    timelineView.scrollToTurn(playheadTurn);
    scheduleRender();
  },
  onDragWashSwapPreview: (fromIndex, toIndex) => {
    const origin = washDragOriginProgram ?? program;
    if (fromIndex === toIndex) {
      dragPreviewProgram = cloneProgram(origin);
      sound.playTick(560);
    } else {
      const res = reorderWash(origin, fromIndex, toIndex);
      dragPreviewProgram = res.next;
      sound.playTick(740);
    }
    // Playhead turn remains strictly unchanged while re-simulating the swapped wash order!
    syncDerivedBoard();
    scheduleRender();
  },
  onDragWashSwapCommit: (fromIndex, toIndex) => {
    dragPreviewProgram = null;
    washDragOriginProgram = null;
    if (fromIndex !== toIndex) {
      const res = reorderWash(program, fromIndex, toIndex);
      if (res.changed) {
        pushUndoSnapshot();
        program = res.next;
        sound.playTick(780);
      }
    }
    // Playhead turn stays unchanged; board re-simulates immediately with new wash order
    clampPlayhead();
    persistCurrentProgram();
    syncDerivedBoard();
    evaluateProgramSolve('finish-playback-if-fresh');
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
    // Playhead turn stays unchanged; board re-simulates immediately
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

function flashStatus(msg: string, durationMs = 1800): void {
  statusFlashText = msg;
  statusFlashUntil = performance.now() + durationMs;
  updateCellInspector();
}

function scheduleRender(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(renderFrame);
}

function computeFinishPerformanceVisual(now: number, solved: boolean): FinishPerformanceVisual | null {
  if (playbackMode === 'finish') {
    const bracketAlpha =
      finishReplayStartedAt === null
        ? 1
        : 1 - easeOutCubic(clamp01((now - finishReplayStartedAt) / FINISH_BRACKET_FADE_MS));

    if (finishDryStartedAt !== null) {
      const dryProgress = clamp01((now - finishDryStartedAt) / FINISH_DRY_HOLD_MS);
      const ribbonAlpha = 1 - easeOutCubic(clamp01((dryProgress - 0.05) / 0.67));
      const dryAmount = easeOutCubic(clamp01((dryProgress - 0.15) / 0.8));
      // Ghost origins fade LAST
      const originAlpha = 1 - easeOutCubic(clamp01((dryProgress - 0.42) / 0.58));
      return {
        ribbons: replayRibbons,
        ribbonAlpha,
        targetBracketAlpha: bracketAlpha,
        originAlpha,
        dryAmount,
      };
    }

    return {
      ribbons: replayRibbons,
      ribbonAlpha: 1,
      targetBracketAlpha: bracketAlpha,
      originAlpha: 1,
      dryAmount: 0,
    };
  }

  if (solved) {
    // Clean, dried chromatogram once solved
    return {
      ribbons: [],
      ribbonAlpha: 0,
      targetBracketAlpha: 0,
      originAlpha: 0,
      dryAmount: 1,
    };
  }

  return null;
}

function computeScopedLandingPreview(solved: boolean): WashResult | null {
  if (solved || isPlaybackEngaged() || holdPickerVisual) return null;
  if (!isSingleDirectionPreviewLevel(currentLevel)) return null;

  // Primary: live solid drops already placed on paper (works on touch immediately after placing ink!)
  const livePreview = computeSingleDirectionPreview(currentLevel, board, selectedSolvent);
  if (livePreview) return livePreview;

  // Secondary (desktop hover before placing first drop): preview hovered ink drop
  if (
    hoverCell &&
    !selectToolActive &&
    !board.wax[hoverCell.y * board.width + hoverCell.x]
  ) {
    const hypothetical = applyDot(board, selectedInk, hoverCell.x, hoverCell.y);
    return computeSingleDirectionPreview(currentLevel, hypothetical, selectedSolvent);
  }

  return null;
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

        // Accumulate lingering watercolour ribbons during Finish Replay ONLY
        if (playbackMode === 'finish' && finished.kind === 'wash') {
          for (const m of finished.motions) {
            if (m.actualSteps > 0) {
              replayRibbons.push({
                pigment: m.pigment,
                count: m.count,
                fromX: m.fromX,
                fromY: m.fromY,
                toX: m.toX,
                toY: m.toY,
                washIndex: finished.washIndex,
              });
            }
          }
        }

        if (finished.kind === 'wash') {
          playheadTurn = finished.targetTurnAfter;
          board = finished.direction === 'forward' ? finished.postWashBoard : finished.preBoard;
        } else {
          playheadTurn = finished.turnIndex;
          board = finished.direction === 'forward' ? finished.afterBoard : finished.baseBoard;
        }

        const nextStep = playbackQueue[0];
        if (nextStep) {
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
                ? Math.round(INTER_STEP_BEAT_MS * 0.5)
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

  // Keep animating Finish Replay bracket fade & sheet drying smoothly every frame
  if (playbackMode === 'finish') {
    if (finishReplayStartedAt !== null && now - finishReplayStartedAt < FINISH_BRACKET_FADE_MS + 40) {
      needsMoreFrames = true;
    }
    if (finishDryStartedAt !== null && now - finishDryStartedAt < FINISH_DRY_HOLD_MS + 40) {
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

  // Smooth press-and-hold charging ring for stacked cells (75..350ms) and expand animation (135ms)
  if (
    boardGesture &&
    boardGesture.kind === 'pending' &&
    boardGesture.holdTimer !== null &&
    boardGesture.dropsAtCell.length >= 2
  ) {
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

  if (inspectCell && now >= inspectUntil) {
    inspectCell = null;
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

  let selectedSpotCells: Array<{ x: number; y: number }> | undefined;
  if (highlightDropId !== null && !animVisual) {
    const tr = traceDropThroughProgram(currentLevel, effProg, highlightDropId, activeTurn);
    if (tr && tr.finalPositions.length > 0) {
      selectedSpotCells = tr.finalPositions.map((p) => ({ x: p.x, y: p.y }));
    }
  }

  const hasQueuedWashes = activeTurn < effProg.washes.length;
  const suppressMatchTicks = isPlaybackEngaged() || dragPreviewProgram !== null;
  const finishPerf = computeFinishPerformanceVisual(now, solved);
  const landingPreview = computeScopedLandingPreview(solved);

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
    selectedSpotCells,
    landingPreview,
    finishPerformance: finishPerf,
    boardDrag: boardDragVisual,
    holdPicker: holdPickerVisual,
    isInspectingEarlierTurn: !isFinishPlaybackActive() && hasQueuedWashes,
    suppressMatchTicks,
  });

  if (needsMoreFrames) {
    scheduleRender();
  }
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
  resetFinishPerformanceState();
  activeStep = null;
  playbackQueue = [];
  playbackPaused = false;
  playbackMode = 'idle';
  playbackTargetTurn = null;
  finishPendingInfo = null;
  manualStartedFromBlank = false;
  clearActiveBoardGesture();
  timelineView.closePopovers();
  timelineView.hideFirstInteractionHint();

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
  inspectCell = null;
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
  evaluateProgramSolve('quiet');
  scheduleRender();
}

function pushUndoSnapshot(): void {
  undoStack.push({ program: cloneProgram(program), playheadTurn });
}

function resetLevel(): void {
  if (isFinishPlaybackActive()) skipFinishPlayback();
  cancelAndSettleAnimation();
  if (getProgramMoveCount(program) === 0) return;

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
  inspectCell = null;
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
    flashStatus(`${INK_META[ink].name} already on ${formatCoord(x, y)}`);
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
 * Immediate direction wash:
 * Tapping ← ↑ ↓ → immediately inserts a wash of the armed solvent at the current playhead turn,
 * updates the timeline, and plays the forward smear animation advancing the playhead past it.
 * Toast at most concise "Water →" / "Ethanol ↓" when inserting mid-programme (no speed recap!).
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
    flashStatus('Drop ink first');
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
    flashStatus(`${SOLVENT_META[selectedSolvent].name} ${DIR_META[dir].arrow}`, 1200);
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

  saveLevelProgram(saveState, currentLevel.id, program, arrivalTurn);
  const steps = buildForwardTransitionSteps(currentLevel, program, afterTurn, arrivalTurn, 1);
  startStepQueue(steps, arrivalTurn, 'step');
}

/**
 * Derive solved state strictly from the current programme.
 * - Fresh solve (including via retiming an earlier turn!):
 *   records completion/star immediately, plays Finish Replay performance once, then shows banner.
 * - Already-celebrated solve (re-entry, scrubbing, editing back to celebrated state, manual Play):
 *   shows solved banner quietly when playhead is at the end with ZERO retrigger!
 */
function evaluateProgramSolve(mode: SolveEvaluationMode): void {
  const fullProgramSolved =
    dragPreviewProgram === null &&
    !isPlaybackEngaged() &&
    isProgramSolved(currentLevel, program);

  if (fullProgramSolved) {
    const sig = getProgramSignature(program);
    const moves = getProgramMoveCount(program);
    const par = currentLevel.canonicalSolution.length;
    const alreadyCelebrated = hasCelebratedSignature(saveState, currentLevel.id, sig);

    if (!alreadyCelebrated && mode === 'finish-playback-if-fresh') {
      triggerFinishPlayback(moves, par, sig);
      return;
    }

    if (isDisplayedSolved()) {
      if (!alreadyCelebrated) {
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
  }

  winBanner.classList.add('hidden');
  syncDynamicUI();
}

function populateWinBanner(moves: number, par: number): void {
  const totalSolved = getTotalSolvedCount(saveState);
  const campaignDone = isCampaignComplete(saveState);

  const unlockSuffix = lastUnlockedChapterNotice
    ? ` · Ch.${lastUnlockedChapterNotice} unlocked`
    : campaignDone
      ? ` · All ${CAMPAIGN_LEVELS.length} matched`
      : '';

  const movesWord = moves === 1 ? 'move' : 'moves';
  if (moves <= par) {
    winSummaryLine.textContent = `★ Optimal · ${moves} ${movesWord}${unlockSuffix}`;
  } else {
    winSummaryLine.textContent = `Matched · ${moves} ${movesWord} (Par ${par})${unlockSuffix}`;
  }

  const isLast = currentLevelIndex === CAMPAIGN_LEVELS.length - 1;
  const nextIdx = findNextPlayableLevelIndex();
  if (campaignDone) {
    btnNextLevel.textContent = 'Campaign Complete ★';
  } else if (isLast) {
    btnNextLevel.textContent = `Map (${totalSolved}/${CAMPAIGN_LEVELS.length})`;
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
function renderInkTray(): void {
  inkTrayEl.innerHTML = '';
  inkTrayEl.classList.toggle('single-ink', currentLevel.inks.length === 1);
  // Keep Select tool available whenever multiple inks exist OR at least one drop is placed
  const showSelectTool = currentLevel.inks.length > 1 || program.drops.length > 0;
  btnSelectTool.classList.toggle('hidden', !showSelectTool);

  const solventOrder = SOLVENT_META[selectedSolvent].order;
  const finishLocked = isFinishPlaybackActive();
  const disabled = isDisplayedSolved() || finishLocked;

  btnSelectTool.disabled = disabled;
  btnSelectTool.classList.toggle('active', selectToolActive);
  btnSelectTool.setAttribute('aria-pressed', String(selectToolActive));

  for (const inkId of currentLevel.inks) {
    const meta = INK_META[inkId];
    // Mutually exclusive active state (§6): when Select mode is active, NO ink reads as active!
    const isActive = !selectToolActive && inkId === selectedInk;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = `btn-ink-${inkId}`;
    btn.className = `ink-bottle-btn${isActive ? ' active' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(isActive));
    const pigmentNames = meta.pigments.map((p) => PIGMENT_META[p].name).join(', ');
    btn.setAttribute('aria-label', `${meta.name} ink (${pigmentNames})`);
    btn.title = `${meta.name} (${meta.keyHint})`;
    btn.disabled = disabled;

    const orderedPigments = solventOrder.filter((p) => meta.pigments.includes(p));
    const pipsHtml = orderedPigments
      .map((p) => {
        const pm = PIGMENT_META[p];
        const label = showLetterLabels ? `${pm.symbol}${p}` : pm.symbol;
        return `<span class="recipe-pip pip-${p}" aria-hidden="true">${label}</span>`;
      })
      .join('');

    btn.innerHTML = `
      <span class="sr-only">${meta.name}</span>
      <span class="ink-chip-swatch" style="--ink-chip-color:${meta.bottleColor}" aria-hidden="true"></span>
      <span class="bottle-recipe">${pipsHtml}</span>
      <span class="bottle-key" aria-hidden="true">${meta.keyHint}</span>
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
        `<span class="budget-pip glyph-${p.toLowerCase()}" aria-label="${PIGMENT_META[p].name} ${totals[p]}">${PIGMENT_META[p].symbol}${totals[p]}</span>`
    )
    .join('');
  pigmentBudgetEl.innerHTML = items;
}

function describeCellState(c: CellState): string {
  const parts: string[] = [];
  for (const p of PIGMENTS) {
    if (c[p] === 1) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name}`);
    else if (c[p] >= 2) parts.push(`${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name} ×${c[p]}`);
  }
  return parts.length > 0 ? parts.join(' + ') : 'Empty';
}

function formatLongPressCellComposition(x: number, y: number): string {
  const idx = y * board.width + x;
  const coord = formatCoord(x, y);

  if (board.wax[idx]) {
    return `${coord} · Wax barrier`;
  }

  const live = board.cells[idx];
  const target = targetBoard.cells[idx];
  const hasLive = cellTotal(live) > 0;
  const hasTarget = cellTotal(target) > 0;
  const activeTurn = getActiveTurn();
  const drops = getDropsAtCell(program, x, y);

  const segments: string[] = [coord];
  if (drops.length > 0) {
    const dropDesc = drops
      .map((d) => {
        const im = INK_META[d.ink];
        const comp = im.pigments.map((p) => PIGMENT_META[p].symbol).join('');
        const phase = d.turn === activeTurn ? '' : d.turn < activeTurn ? ' past' : ' next';
        return `${im.name} (${comp}) T${d.turn + 1}${phase}`;
      })
      .join(' + ');
    segments.push(dropDesc);
  }
  if (hasLive) {
    segments.push(describeCellState(live));
  }
  if (hasTarget && !isDisplayedSolved()) {
    segments.push(`Target: ${describeCellState(target)}`);
  }
  if (!hasLive && !hasTarget && drops.length === 0) {
    segments.push('Empty');
  }
  return segments.join(' · ');
}

function updateTeachingNoteVisibility(): void {
  const solved = isDisplayedSolved();
  const hasFirstSolve = Boolean(saveState.levels[currentLevel.id]?.completed);
  const inspectorVisible = !cellInspectorEl.classList.contains('hidden');
  const shouldShow =
    Boolean(currentLevel.teachingNote) &&
    !hasFirstSolve &&
    !solved &&
    !isFinishPlaybackActive() &&
    !inspectorVisible;

  if (shouldShow && currentLevel.teachingNote) {
    teachingNoteEl.textContent = currentLevel.teachingNote;
    teachingNoteEl.classList.remove('hidden');
  } else {
    teachingNoteEl.classList.add('hidden');
  }
}

function updateCellInspector(): void {
  // Never display any skip text or status banner during Finish Replay!
  if (isFinishPlaybackActive()) {
    cellInspectorEl.classList.add('hidden');
    updateTeachingNoteVisibility();
    return;
  }

  if (boardDragVisual) {
    const im = INK_META[boardDragVisual.ink];
    const dest = formatCoord(boardDragVisual.toX, boardDragVisual.toY);
    cellInspectorEl.textContent = boardDragVisual.blocked
      ? `Blocked at ${dest}`
      : `${im.name} → ${dest}`;
    cellInspectorEl.classList.remove('hidden');
    updateTeachingNoteVisibility();
    return;
  }

  // Long-press expanded stacked-cell picker shows hovered ink's pigment composition
  if (holdPickerVisual?.phase === 'expanded' && holdPickerVisual.hoveredInk) {
    const im = INK_META[holdPickerVisual.hoveredInk];
    const comp = im.pigments.map((p) => `${PIGMENT_META[p].symbol} ${PIGMENT_META[p].name}`).join(' + ');
    cellInspectorEl.textContent = `${im.name} · ${comp}`;
    cellInspectorEl.classList.remove('hidden');
    updateTeachingNoteVisibility();
    return;
  }

  // Long-press on any cell reveals pigment composition on demand (§2)
  if (inspectCell && performance.now() < inspectUntil) {
    cellInspectorEl.textContent = formatLongPressCellComposition(inspectCell.x, inspectCell.y);
    cellInspectorEl.classList.remove('hidden');
    updateTeachingNoteVisibility();
    return;
  }

  if (statusFlashText && performance.now() < statusFlashUntil) {
    cellInspectorEl.textContent = statusFlashText;
    cellInspectorEl.classList.remove('hidden');
    updateTeachingNoteVisibility();
    return;
  }

  cellInspectorEl.classList.add('hidden');
  updateTeachingNoteVisibility();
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

  // Show Par pill in header ONLY when previously completed & not currently displaying solved banner (no repetition!)
  const prog = saveState.levels[currentLevel.id];
  const par = currentLevel.canonicalSolution.length;
  if (prog?.completed && !solved && !finishPlaying) {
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
  const sMeta = SOLVENT_META[selectedSolvent];
  for (const d of dirButtons) {
    const b = $<HTMLButtonElement>(`btn-dir-${d}`);
    const unlocked = currentLevel.directions.includes(d);
    b.classList.toggle('hidden', !unlocked);
    b.disabled = dirsDisabled;
    const dMeta = DIR_META[d];
    b.title = `${sMeta.name} ${dMeta.arrow} (${dMeta.label})`;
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
    showPauseIcon
      ? 'Pause playback'
      : playbackPaused
        ? 'Resume playback'
        : 'Play programme'
  );
  btnTransportPlay.title = showPauseIcon
    ? 'Pause (Space)'
    : playbackPaused
      ? 'Resume (Space)'
      : 'Play programme (Space)';

  renderInkTray();
  timelineView.render({
    program,
    level: currentLevel,
    selectedDropId,
    playheadTurn: activeTurn,
    disabled: finishPlaying,
  });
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
  // Header pill shortened to level number only (§2)
  levelCrumbEl.textContent = currentLevel.id;

  // Chapter + title on one crisp line (§2)
  if (currentLevel.isInterlude) {
    chapterKickerEl.textContent = 'Interlude';
  } else {
    const chLabel = isChapterNameRevealed(saveState, currentLevel.chapter)
      ? currentLevel.chapterTitle
      : getNeutralChapterName(currentLevel.chapter);
    chapterKickerEl.textContent = `Ch.${currentLevel.chapter} ${chLabel}`;
  }
  levelTitleEl.textContent = displayTitle;
}

function syncAllUI(): void {
  syncLevelTitleChrome();
  levelSubtitleEl.textContent = currentLevel.subtitle;

  // "1. DOT INK" / "2. SOLVENT" in Chapter 1 -> "INK" / "SOLVENT" after Chapter 1 (§2)
  if (currentLevel.chapter === 1) {
    inkPanelTitleEl.textContent = '1. Dot Ink';
    solventPanelTitleEl.textContent = '2. Solvent';
  } else {
    inkPanelTitleEl.textContent = 'Ink';
    solventPanelTitleEl.textContent = 'Solvent';
  }

  const showSolvent = currentLevel.solvents.length > 1;
  solventBlockEl.classList.toggle('hidden', !showSolvent);
  waterSpeedStripEl.classList.toggle('hidden', showSolvent);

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
// UNIFIED BOARD POINTER STATE MACHINE (TAP / DRAG / LONG-PRESS INSPECT & PICKER)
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

  // Tap anywhere on paper silently settles Finish Replay!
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

  // Stacked cell (2+ drops): press-and-hold (~350ms) expands 4-corner quadrant selector
  // Any other cell (spot / drop / target / wax): press-and-hold (~350ms) reveals pigment composition (§2)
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
      updateCellInspector();
      scheduleRender();
    }, HOLD_TRIGGER_MS);
    scheduleRender();
  } else {
    gesture.holdTimer = window.setTimeout(() => {
      if (!boardGesture || boardGesture.pointerId !== ev.pointerId) return;
      if (boardGesture.kind !== 'pending') return;

      boardGesture.holdTimer = null;
      boardGesture.kind = 'cell-inspect';
      inspectCell = cell;
      inspectUntil = Infinity;
      sound.playTick(520);
      updateCellInspector();
      scheduleRender();
    }, HOLD_TRIGGER_MS);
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
    if (resolved.hoveredInk !== prevInk) {
      if (resolved.hoveredInk !== null) sound.playTick(760);
      updateCellInspector();
    }
    scheduleRender();
    return;
  }

  // 1b. Long-press cell composition inspection: allow sliding finger across cells to inspect!
  if (boardGesture.kind === 'cell-inspect') {
    const cell = getCanvasCellFromPointer(ev);
    if (cell && (cell.x !== inspectCell?.x || cell.y !== inspectCell?.y)) {
      inspectCell = cell;
      updateCellInspector();
      scheduleRender();
    }
    return;
  }

  const movedPx = Math.hypot(
    ev.clientX - boardGesture.startClientX,
    ev.clientY - boardGesture.startClientY
  );

  // 2. Pending gesture crosses drag threshold BEFORE hold triggers
  const canDragDrop = boardGesture.dragDrop !== null && !isDisplayedSolved();
  const threshold = canDragDrop ? DRAG_THRESHOLD_PX : TAP_JITTER_PX;

  if (boardGesture.kind === 'pending' && movedPx > threshold) {
    if (boardGesture.holdTimer !== null) {
      window.clearTimeout(boardGesture.holdTimer);
      boardGesture.holdTimer = null;
    }
    holdPickerVisual = null;

    if (canDragDrop && boardGesture.dragDrop) {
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

  // 0. Release from Long-Press Cell Composition Inspect
  if (gesture.kind === 'cell-inspect') {
    clearActiveBoardGesture();
    inspectUntil = performance.now() + 2000;
    updateCellInspector();
    scheduleRender();
    return;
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

  // 3. Clean Tap (< threshold move, < 350ms hold)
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

  if (board.wax[y * board.width + x]) {
    flashStatus(`${formatCoord(x, y)} is wax`, 1400);
    return;
  }

  const activeTurn = getActiveTurn();
  const dropsAtCell = gesture.dropsAtCell;
  const solved = isDisplayedSolved();

  // 3a. In Select mode or Solved state: tapping a separated pigment OR origin drop selects & reveals its timeline row!
  if (selectToolActive || solved) {
    const contributors = getDropsContributingToCell(currentLevel, program, x, y, activeTurn);
    const presentOriginDrops = dropsAtCell.filter((d) => d.turn === activeTurn);
    const ghostOriginDrops = dropsAtCell.filter((d) => d.turn !== activeTurn);
    const combined: ProgramDrop[] = [];
    const seen = new Set<number>();
    for (const d of [...presentOriginDrops, ...contributors, ...ghostOriginDrops]) {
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

  // Otherwise: select or cycle through drops in canonical corner order (G -> V -> O -> K) & reveal timeline row!
  if (dropsAtCell.length === 1) {
    selectedDropId = selectedIdx === 0 ? null : dropsAtCell[0].id;
    sound.playTick(720);
  } else {
    const nextIdx = selectedIdx < 0 ? 0 : (selectedIdx + 1) % dropsAtCell.length;
    selectedDropId = dropsAtCell[nextIdx].id;
    sound.playTick(720 + nextIdx * 55);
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
    scheduleRender();
  }
});

// ============================================================================
// TOOL, IMMEDIATE WASH, TRANSPORT, MAP, GUIDE & KEYBOARD LISTENERS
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

// Solved-banner Replay plays the performance from blank paper (NEVER destructively clears!)
btnReplayLevel.addEventListener('click', () => startSolvedPerformanceReplay());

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

// Keyboard shortcuts (NO Lab Notes shortcut, NO preview toggle, NO jump-to-end!)
window.addEventListener('keydown', (ev) => {
  if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const targetEl = ev.target as HTMLElement | null;
  const tag = targetEl?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || targetEl?.isContentEditable) {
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
    hintBanner.classList.add('hidden');
    if (inspectCell) {
      inspectCell = null;
      updateCellInspector();
    }
    if (selectedDropId !== null) {
      selectedDropId = null;
      syncDynamicUI();
      scheduleRender();
    }
    return;
  }

  if (
    !levelsModal.classList.contains('hidden') ||
    !guideModal.classList.contains('hidden')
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
  } else if (key === 's' && (currentLevel.inks.length > 1 || program.drops.length > 0)) {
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
  updateMapScrollAffordance();
  scheduleRender();
});
resizeObserver.observe(paperCanvas);
resizeObserver.observe(levelsGridContainer);

// Boot
loadLevel(resolveInitialLevelIndex(), false);
