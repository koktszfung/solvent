import './styles/main.css';
import {
  BoardState,
  CellState,
  DIR_META,
  Direction,
  GameAction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENTS,
  PIGMENT_META,
  RF_QUARTERS,
  RunAction,
  SOLVENT_META,
  SolventId,
  WashDistance,
  formatCoord,
  rfSteps,
} from './engine/types';
import {
  applyDot,
  cellTotal,
  cellsEqual,
  createBoardFromLevel,
  createTargetBoard,
  isLevelSolved,
  simulateWash,
  targetPigmentTotals,
} from './engine/simulator';
import { CAMPAIGN_LEVELS } from './levels/campaign';
import {
  ActiveWashAnimation,
  BoardGeometry,
  DotRipple,
  pixelToCell,
  renderPaperCanvas,
  renderTargetMiniCanvas,
} from './ui/renderer';
import { HintStage, buildProgressiveHints } from './ui/hints';
import {
  GUIDE_MECHANISMS,
  buildUnlockedShortcutsHtml,
  getChapterLevels,
  getChapterSolvedCount,
  getHighestUnlockedChapter,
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
const btnLabelsToggle = $<HTMLButtonElement>('btn-labels-toggle');
const btnSoundToggle = $<HTMLButtonElement>('btn-sound-toggle');
const soundIconEl = $('sound-icon');
const soundLabelEl = $('sound-label');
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

const cellInspectorEl = $('cell-inspector');
const historyRibbonEl = $('history-ribbon');

const pigmentBudgetEl = $('pigment-budget');
const pigmentBudgetMobileEl = $('pigment-budget-mobile');
const legendRfB = $('legend-rf-B');
const legendRfP = $('legend-rf-P');
const legendRfY = $('legend-rf-Y');
const legendDivider = $('legend-divider');
const legendDeepNote = $('legend-deep-note');
const legendWaxNote = $('legend-wax-note');

const inkTrayEl = $('ink-tray');
const inkPanelHintEl = $('ink-panel-hint');
const washCardEl = document.querySelector<HTMLElement>('.wash-card')!;
const washModifiersRowEl = $('wash-modifiers-row');
const washPreviewStatusEl = $('wash-preview-status');
const solventBlockEl = $('solvent-block');
const btnSolventWater = $<HTMLButtonElement>('btn-solvent-water');
const btnSolventEthanol = $<HTMLButtonElement>('btn-solvent-ethanol');
const rfRulerEl = $('rf-ruler');
const distanceBlockEl = $('distance-block');
const btnDist4 = $<HTMLButtonElement>('btn-dist-4');
const btnDist8 = $<HTMLButtonElement>('btn-dist-8');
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

interface Snapshot {
  board: BoardState;
  actions: GameAction[];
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
let board: BoardState = createBoardFromLevel(currentLevel);
let targetBoard: BoardState = createTargetBoard(
  currentLevel.width,
  currentLevel.height,
  currentLevel.target,
  currentLevel.wax
);
let undoStack: Snapshot[] = [];
let actionHistory: GameAction[] = [];

let selectedInk: InkId = 'K';
let selectedSolvent: SolventId = 'water';
let selectedDir: Direction = 'E';
let selectedDist: WashDistance = 4;

let hoveredDir: Direction | null = null;
let hoverCell: { x: number; y: number } | null = null;
let showFullLandingPreview = true;
let showLetterLabels = saveState.showLetterLabels;

let levelHints: HintStage[] = [];
let revealedHintStage = 0; // 0 = hidden, 1..3 = visible stage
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
// RENDER LOOP & VISUALS
// ============================================================================
function getEffectivePreviewRun(): RunAction {
  return {
    type: 'run',
    solvent: selectedSolvent,
    dir: hoveredDir ?? selectedDir,
    dist: selectedDist,
  };
}

function boardHasAnyPigment(b: BoardState): boolean {
  for (let i = 0; i < b.cells.length; i++) {
    if (cellTotal(b.cells[i]) > 0) return true;
  }
  return false;
}

function scheduleRender(): void {
  if (rafId !== null) return;
  rafId = requestAnimationFrame(renderFrame);
}

function renderFrame(now: number): void {
  rafId = null;

  let needsMoreFrames = false;

  // Advance wash animation if active
  if (activeAnimation) {
    const totalDur = activeAnimation.sweepDurationMs + activeAnimation.fadeDurationMs;
    if (now - activeAnimation.startTime >= totalDur) {
      board = activeAnimation.nextBoard;
      activeAnimation = null;
      afterBoardSettled();
    } else {
      needsMoreFrames = true;
    }
  }

  // Prune finished dot ripples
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

  const lockedOff = isPreviewLockedOff(currentLevel);
  const effectivePreviewOn = !lockedOff && showFullLandingPreview;
  const previewRun = !activeAnimation && !solvedCurrentRun ? getEffectivePreviewRun() : null;
  const hasPigment = boardHasAnyPigment(board);
  const previewResult =
    previewRun && effectivePreviewOn && hasPigment ? simulateWash(board, previewRun) : null;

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
    // Current chapter isn't sufficiently solved yet to unlock the next chapter —
    // guide player to the first unsolved sheet in the current chapter.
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

  board = createBoardFromLevel(currentLevel);
  targetBoard = createTargetBoard(
    currentLevel.width,
    currentLevel.height,
    currentLevel.target,
    currentLevel.wax
  );
  undoStack = [];
  actionHistory = [];
  activeAnimation = null;
  ripples = [];
  solvedCurrentRun = false;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  hoverCell = null;
  hoveredDir = null;
  pendingDotTap = null;

  // Reset tool selections cleanly to unlocked options for this level
  if (!currentLevel.inks.includes(selectedInk)) {
    selectedInk = currentLevel.inks[0];
  }
  if (!currentLevel.solvents.includes(selectedSolvent)) {
    selectedSolvent = currentLevel.solvents[0];
  }
  if (!currentLevel.directions.includes(selectedDir)) {
    selectedDir = currentLevel.directions[0];
  }
  if (!currentLevel.distances.includes(selectedDist)) {
    selectedDist = currentLevel.distances[0];
  }

  showFullLandingPreview = isPreviewLockedOff(currentLevel) ? false : currentLevel.previewByDefault;
  levelHints = buildProgressiveHints(currentLevel);
  revealedHintStage = 0;

  syncAllUI();
  renderTargetPanels();
  scheduleRender();
}

function resetLevel(): void {
  if (activeAnimation) return;
  if (actionHistory.length === 0) return;
  sound.playUndo();
  board = createBoardFromLevel(currentLevel);
  undoStack = [];
  actionHistory = [];
  solvedCurrentRun = false;
  solvedPulseAt = null;
  lastUnlockedChapterNotice = null;
  ripples = [];
  pendingDotTap = null;
  winBanner.classList.add('hidden');
  syncDynamicUI();
  scheduleRender();
}

function undoMove(): void {
  if (activeAnimation) return;
  const prev = undoStack.pop();
  if (!prev) return;
  sound.playUndo();
  board = prev.board;
  actionHistory = prev.actions;
  solvedCurrentRun = isLevelSolved(board, currentLevel);
  if (!solvedCurrentRun) {
    winBanner.classList.add('hidden');
  }
  syncDynamicUI();
  scheduleRender();
}

// ============================================================================
// GAME ACTIONS
// ============================================================================
function performDot(x: number, y: number): void {
  if (activeAnimation || solvedCurrentRun) return;
  if (board.wax[y * board.width + x]) return;

  undoStack.push({
    board,
    actions: actionHistory.slice(),
  });

  const prevCell = board.cells[y * board.width + x];
  board = applyDot(board, selectedInk, x, y);
  actionHistory.push({ type: 'dot', ink: selectedInk, x, y });

  const nextCell = board.cells[y * board.width + x];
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

  afterBoardSettled();
  scheduleRender();
}

function performWash(dirOverride?: Direction): void {
  if (activeAnimation || solvedCurrentRun) return;
  const dir = dirOverride ?? selectedDir;
  if (!currentLevel.directions.includes(dir)) return;
  selectedDir = dir;

  if (!boardHasAnyPigment(board)) {
    cellInspectorEl.textContent =
      'Place at least one drop of ink on the paper before running solvent.';
    return;
  }

  const runAction: RunAction = {
    type: 'run',
    solvent: selectedSolvent,
    dir,
    dist: selectedDist,
  };

  undoStack.push({
    board,
    actions: actionHistory.slice(),
  });
  actionHistory.push(runAction);

  const result = simulateWash(board, runAction);
  const hasDeepResult = result.nextBoard.cells.some((c) => c.B >= 2 || c.P >= 2 || c.Y >= 2);
  sound.playWash(runAction.solvent === 'ethanol', result.hitAnyWax, hasDeepResult);

  activeAnimation = {
    run: runAction,
    motions: result.motions,
    nextBoard: result.nextBoard,
    startTime: performance.now(),
    sweepDurationMs: runAction.dist === 8 ? 820 : 620,
    fadeDurationMs: 340,
  };

  syncDynamicUI();
  scheduleRender();
}

function afterBoardSettled(): void {
  const solved = isLevelSolved(board, currentLevel);
  if (solved && !solvedCurrentRun) {
    const prevHighestChapter = getHighestUnlockedChapter(saveState);
    solvedCurrentRun = true;
    solvedPulseAt = performance.now();
    hoverCell = null;
    hoveredDir = null;
    pendingDotTap = null;
    hintBanner.classList.add('hidden');

    const moves = actionHistory.length;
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
// UI SYNCHRONIZATION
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

    // Order pigment pips by the active solvent's speed order so players feel the flip immediately
    const orderedPigments = solventOrder.filter((p) => meta.pigments.includes(p));
    const pipsHtml = orderedPigments
      .map((p) => {
        const pm = PIGMENT_META[p];
        const step = rfSteps(selectedSolvent, p, selectedDist);
        return `<span class="recipe-pip pip-${p}" title="${pm.name} moves +${step} cells">${pm.symbol}+${step}</span>`;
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
      renderInkTray();
      updateCellInspector();
      scheduleRender();
    });

    inkTrayEl.appendChild(btn);
  }
}

function renderRfRuler(): void {
  const sMeta = SOLVENT_META[selectedSolvent];
  const fracLabel: Record<number, string> = { 1: '¼', 2: '½', 3: '¾' };

  const pillsHtml = sMeta.order
    .map((p) => {
      const pm = PIGMENT_META[p];
      const q = RF_QUARTERS[selectedSolvent][p];
      const step = rfSteps(selectedSolvent, p, selectedDist);
      return `<div class="rf-pill rf-${p}"><span>${pm.symbol} ${p}</span><span>${fracLabel[q]} (+${step})</span></div>`;
    })
    .join('');

  rfRulerEl.innerHTML = `
    <div class="rf-ruler-head">
      <span>${sMeta.name} (${sMeta.formula}) travel order</span>
      <span>slow → fast</span>
    </div>
    <div class="rf-track-row">${pillsHtml}</div>
  `;

  // Also update desktop Target Legend Rf fractions
  legendRfB.textContent = fracLabel[RF_QUARTERS[selectedSolvent].B];
  legendRfP.textContent = fracLabel[RF_QUARTERS[selectedSolvent].P];
  legendRfY.textContent = fracLabel[RF_QUARTERS[selectedSolvent].Y];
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

function renderHistoryRibbon(): void {
  if (actionHistory.length === 0) {
    historyRibbonEl.innerHTML = '';
    return;
  }
  historyRibbonEl.innerHTML = actionHistory
    .map((act, i) => {
      if (act.type === 'dot') {
        const im = INK_META[act.ink];
        return `<span class="history-chip"><span class="history-dot-swatch" style="background:${im.swatchColor}"></span>${i + 1}. ${im.shortName} ${formatCoord(act.x, act.y)}</span>`;
      }
      const sm = SOLVENT_META[act.solvent];
      const dm = DIR_META[act.dir];
      return `<span class="history-chip chip-run-${act.solvent}">${i + 1}. ${sm.name === 'Water' ? 'H₂O' : 'EtOH'} ${dm.arrow}${act.dist}</span>`;
    })
    .join('');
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
  const total = currentLevel.target.length;

  if (solvedCurrentRun) {
    if (hoverCell) {
      const { x, y } = hoverCell;
      const idx = y * board.width + x;
      const coord = formatCoord(x, y);
      if (board.wax[idx]) {
        cellInspectorEl.textContent = `${coord} · Wax barrier`;
        return;
      }
      const live = board.cells[idx];
      cellInspectorEl.textContent = `${coord} · Matched sheet: ${describeCellState(live)}`;
      return;
    }
    cellInspectorEl.textContent = `Sheet complete · ${total} / ${total} target spots matched · Undo to revise, or Replay / Next`;
    return;
  }

  if (!hoverCell) {
    const matched = currentLevel.target.filter((t) => {
      const idx = t.y * board.width + t.x;
      return cellsEqual(board.cells[idx], targetBoard.cells[idx]);
    }).length;
    cellInspectorEl.textContent = `Target spots matched: ${matched} / ${total} · Tap or click an open cell to drop ${INK_META[selectedInk].name} ink`;
    return;
  }

  const { x, y } = hoverCell;
  const idx = y * board.width + x;
  const coord = formatCoord(x, y);
  if (board.wax[idx]) {
    cellInspectorEl.textContent = `${coord} · Wax barrier — pigments stop dead on the cell before wax`;
    return;
  }

  const live = board.cells[idx];
  const target = targetBoard.cells[idx];
  const hasTarget = cellTotal(target) > 0;
  const isMatch = hasTarget && cellsEqual(live, target);

  if (hasTarget) {
    cellInspectorEl.textContent = `${coord} · Paper: ${describeCellState(live)} · Target: ${describeCellState(target)}${isMatch ? ' ✓' : ''}`;
  } else {
    cellInspectorEl.textContent = `${coord} · Paper: ${describeCellState(live)}`;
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
  const movesStr = String(actionHistory.length);
  movesValueEl.textContent = movesStr;
  movesValueMobileEl.textContent = movesStr;

  // Par policy: hide par until first completion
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
  controlsColumnEl.classList.toggle('is-solved', solvedCurrentRun);

  btnUndo.disabled = undoStack.length === 0 || activeAnimation !== null;
  btnReset.disabled = actionHistory.length === 0 || activeAnimation !== null;
  updateLevelNavButtons();

  // Preview button state (locked off in Chapter 9 Mastery)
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
  } else {
    inkPanelHintEl.textContent = 'Tap or click paper to place';
    washPreviewStatusEl.textContent = previewLocked
      ? 'Mastery · Preview locked off'
      : showFullLandingPreview
        ? 'Landing preview ON'
        : 'Intuition mode (preview OFF)';
  }

  const controlsDisabled = solvedCurrentRun || activeAnimation !== null;

  // Solvent styling & disabled state
  washCardEl.classList.toggle('is-ethanol', selectedSolvent === 'ethanol');
  btnSolventWater.classList.toggle('active', selectedSolvent === 'water');
  btnSolventWater.setAttribute('aria-checked', String(selectedSolvent === 'water'));
  btnSolventWater.disabled = controlsDisabled;
  btnSolventEthanol.classList.toggle('active', selectedSolvent === 'ethanol');
  btnSolventEthanol.setAttribute('aria-checked', String(selectedSolvent === 'ethanol'));
  btnSolventEthanol.disabled = controlsDisabled;

  // Distance buttons
  btnDist4.classList.toggle('active', selectedDist === 4);
  btnDist4.setAttribute('aria-checked', String(selectedDist === 4));
  btnDist4.disabled = controlsDisabled;
  btnDist8.classList.toggle('active', selectedDist === 8);
  btnDist8.setAttribute('aria-checked', String(selectedDist === 8));
  btnDist8.disabled = controlsDisabled;

  // Direction buttons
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

  // Run wash CTA button
  const sMeta = SOLVENT_META[selectedSolvent];
  const dMeta = DIR_META[selectedDir];
  if (solvedCurrentRun) {
    runWashLabelEl.textContent = 'Sheet Matched ✓';
    runWashSubEl.textContent = 'Use Undo to revise or Next Level';
    btnRunWash.disabled = true;
  } else {
    runWashLabelEl.textContent = `Run ${sMeta.name} ${dMeta.arrow} ${selectedDist}`;
    runWashSubEl.textContent = `Soak from ${dMeta.fromEdge} edge · Space`;
    btnRunWash.disabled = activeAnimation !== null || !boardHasAnyPigment(board);
  }

  renderInkTray();
  renderRfRuler();
  renderHistoryRibbon();
  updateCellInspector();
}

function syncAllUI(): void {
  levelCrumbEl.textContent = `${currentLevel.id} · ${currentLevel.title}`;
  chapterKickerEl.textContent = `Chapter ${currentLevel.chapter} · ${currentLevel.chapterTitle}`;
  levelTitleEl.textContent = currentLevel.title;
  levelSubtitleEl.textContent = currentLevel.subtitle;

  if (currentLevel.teachingNote) {
    teachingNoteEl.textContent = currentLevel.teachingNote;
    teachingNoteEl.classList.remove('hidden');
  } else {
    teachingNoteEl.classList.add('hidden');
  }

  // Progressive control disclosure per chapter
  const showSolvent = currentLevel.solvents.length > 1;
  const showDistance = currentLevel.distances.length > 1;
  solventBlockEl.classList.toggle('hidden', !showSolvent);
  distanceBlockEl.classList.toggle('hidden', !showDistance);
  washModifiersRowEl.classList.toggle('hidden', !showSolvent && !showDistance);
  washModifiersRowEl.classList.toggle('has-both', showSolvent && showDistance);

  const hasDeepInChapter =
    currentLevel.chapter >= 4 ||
    currentLevel.target.some((t) => (t.B ?? 0) >= 2 || (t.P ?? 0) >= 2 || (t.Y ?? 0) >= 2);
  const hasWax = currentLevel.wax.length > 0;
  legendDeepNote.classList.toggle('hidden', !hasDeepInChapter);
  legendWaxNote.classList.toggle('hidden', !hasWax);
  legendDivider.classList.toggle('hidden', !hasDeepInChapter && !hasWax);

  // Reset banners
  hintBanner.classList.add('hidden');
  winBanner.classList.add('hidden');

  // Toggle buttons
  btnLabelsToggle.setAttribute('aria-pressed', String(showLetterLabels));
  btnSoundToggle.setAttribute('aria-pressed', String(sound.enabled));
  soundIconEl.textContent = sound.enabled ? '♪' : '✕';
  soundLabelEl.textContent = sound.enabled ? 'Sound' : 'Muted';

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
// CAMPAIGN LEVEL MAP MODAL (CHAPTER-GATED + DELIBERATE FREE PLAY UNLOCK)
// ============================================================================
function renderLevelsModal(): void {
  const solvedCount = CAMPAIGN_LEVELS.filter((l) => saveState.levels[l.id]?.completed).length;
  const highestCh = getHighestUnlockedChapter(saveState);
  campaignProgressSummary.textContent = `${solvedCount} / ${CAMPAIGN_LEVELS.length} sheets matched · ${highestCh} / 9 chapters unlocked${
    saveState.freePlayUnlocked ? ' (Free Play)' : ''
  }`;

  levelsGridContainer.innerHTML = '';
  const chapters = new Map<number, LevelDef[]>();
  for (const lvl of CAMPAIGN_LEVELS) {
    const arr = chapters.get(lvl.chapter) ?? [];
    arr.push(lvl);
    chapters.set(lvl.chapter, arr);
  }

  for (const [chNum, levels] of chapters.entries()) {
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
      const prog = saveState.levels[lvl.id];
      const par = lvl.canonicalSolution.length;
      const tile = document.createElement('button');
      tile.type = 'button';

      if (unlocked) {
        tile.className = `level-tile${lvl.id === currentLevel.id ? ' current' : ''}${
          prog?.completed ? ' solved' : ''
        }`;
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
      grid.appendChild(tile);
    }

    group.appendChild(grid);
    levelsGridContainer.appendChild(group);
  }

  // Deliberate Free Play unlock control in modal footer
  freeplayConfirmEl.classList.add('hidden');
  btnFreeplayToggle.classList.remove('hidden');
  btnFreeplayToggle.textContent = saveState.freePlayUnlocked
    ? 'Restore chapter progression lock'
    : 'Unlock all chapters (Free Play)';
}

function openLevelsModal(): void {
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
// EVENT LISTENERS (SCROLL-SAFE TOUCH, MOUSE & KEYBOARD)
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
  if (ev.button !== 0 && ev.pointerType === 'mouse') return;
  if (solvedCurrentRun || activeAnimation) return;

  activePointerIds.add(ev.pointerId);
  if (activePointerIds.size > 1) {
    // Multi-touch gesture (e.g. pinch) — never place ink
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

// Distance switching
btnDist4.addEventListener('click', () => {
  if (solvedCurrentRun || activeAnimation) return;
  selectedDist = 4;
  syncDynamicUI();
  scheduleRender();
});

btnDist8.addEventListener('click', () => {
  if (solvedCurrentRun || activeAnimation) return;
  if (!currentLevel.distances.includes(8)) return;
  selectedDist = 8;
  syncDynamicUI();
  scheduleRender();
});

// Direction buttons: aim & preview on hover/tap; click Run Wash to commit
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
    cellInspectorEl.textContent = 'Landing preview is locked off during Chapter 9 Mastery.';
    return;
  }
  showFullLandingPreview = !showFullLandingPreview;
  syncDynamicUI();
  scheduleRender();
});

btnLabelsToggle.addEventListener('click', () => {
  showLetterLabels = !showLetterLabels;
  saveState.showLetterLabels = showLetterLabels;
  writeSave(saveState);
  btnLabelsToggle.setAttribute('aria-pressed', String(showLetterLabels));
  renderTargetPanels();
  scheduleRender();
});

btnSoundToggle.addEventListener('click', () => {
  sound.enabled = !sound.enabled;
  saveState.soundEnabled = sound.enabled;
  writeSave(saveState);
  btnSoundToggle.setAttribute('aria-pressed', String(sound.enabled));
  soundIconEl.textContent = sound.enabled ? '♪' : '✕';
  soundLabelEl.textContent = sound.enabled ? 'Sound' : 'Muted';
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
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;

  if (ev.key === 'Escape') {
    closeLevelsModal();
    closeGuideModal();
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
      cellInspectorEl.textContent = 'Landing preview is locked off during Chapter 9 Mastery.';
      return;
    }
    btnPreviewToggle.click();
  } else if (solvedCurrentRun || activeAnimation) {
    return;
  } else if (key === '1' && currentLevel.inks.includes('K')) {
    selectedInk = 'K';
    syncDynamicUI();
    scheduleRender();
  } else if (key === '2' && currentLevel.inks.includes('G')) {
    selectedInk = 'G';
    syncDynamicUI();
    scheduleRender();
  } else if (key === '3' && currentLevel.inks.includes('V')) {
    selectedInk = 'V';
    syncDynamicUI();
    scheduleRender();
  } else if (key === '4' && currentLevel.inks.includes('O')) {
    selectedInk = 'O';
    syncDynamicUI();
    scheduleRender();
  } else if ((key === 'd' || key === '8') && currentLevel.distances.includes(8)) {
    selectedDist = selectedDist === 4 ? 8 : 4;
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

// Resize observer so high-DPI canvases stay razor-sharp across viewport & mobile rotation changes
const resizeObserver = new ResizeObserver(() => {
  renderTargetPanels();
  scheduleRender();
});
resizeObserver.observe(paperCanvas);
resizeObserver.observe(targetCanvasDesktop);
resizeObserver.observe(targetCanvasMobile);

// Boot
loadLevel(resolveInitialLevelIndex(), false);
