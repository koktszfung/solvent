import {
  BoardState,
  DIR_META,
  GameAction,
  INK_META,
  LevelDef,
  SOLVENT_META,
  formatCoord,
} from '../engine/types';
import { boardsMatch, isLevelSolved } from '../engine/simulator';
import {
  ProgramState,
  addDrop,
  addWash,
  createInitialProgram,
  deriveBoardAtTurn,
  getProgramMoveCount,
  isProgramSolved,
} from '../engine/timeline';

export interface DebugLevelResult {
  index: number;
  id: string;
  chapter: number;
  title: string;
  par: number;
  moves: number;
  drops: number;
  washes: number;
  programmeText: string;
  status: 'pending' | 'running' | 'pass' | 'fail';
  stepText: string;
  durationMs: number;
  error?: string;
}

export interface DebugFailureSnapshot {
  levelId: string;
  levelIndex: number;
  title: string;
  programmeText: string;
  playheadTurn: number;
  error: string;
  screenshotDataUrl: string;
  boardCells: string[];
  targetCells: string[];
  timestamp: string;
}

export interface DebugHostSnapshot {
  levelIndex: number;
  level: LevelDef;
  program: ProgramState;
  playheadTurn: number;
  board: BoardState;
  targetBoard: BoardState;
  isPlaybackActive: boolean;
  isPlaybackPaused: boolean;
  playbackMode: string;
  activeStepLabel: string;
  isDisplayedSolved: boolean;
}

export interface DebugAppHost {
  levels: readonly LevelDef[];
  loadDebugLevel: (index: number) => void;
  loadProgram: (prog: ProgramState, playheadTurn: number) => void;
  triggerPlayFromStart: () => void;
  triggerPrev: () => void;
  triggerNext: () => void;
  togglePausePlayback: () => void;
  cancelPlayback: () => void;
  getSnapshot: () => DebugHostSnapshot;
  setSpeedMultiplier: (speed: number) => void;
  setSuppressSave: (suppress: boolean) => void;
  captureCanvasDataUrl: () => string;
}

export interface DebugAutoplayController {
  isOpen: () => boolean;
  open: () => void;
  close: () => void;
  toggle: () => void;
  startAll: () => void;
  pause: () => void;
  resume: () => void;
  restart: () => void;
  jumpTo: (levelIdOrIndex: string | number, autoPlaySingle?: boolean) => void;
  setSpeed: (speed: number) => void;
  getState: () => {
    open: boolean;
    status: 'idle' | 'running' | 'paused' | 'passed' | 'failed';
    speed: number;
    currentIndex: number;
    currentStep: string;
    passCount: number;
    failCount: number;
    totalLevels: number;
    results: DebugLevelResult[];
    failure: DebugFailureSnapshot | null;
  };
  getReport: () => string;
  getFailureSnapshot: () => DebugFailureSnapshot | null;
}

/**
 * Format a canonical GameAction[] programme into a compact, human-readable string
 * using the canonical audit source of truth (never shown in normal play).
 */
export function formatCanonicalProgramme(actions: readonly GameAction[]): string {
  return actions
    .map((a) => {
      if (a.type === 'dot') {
        return `${a.ink} ${formatCoord(a.x, a.y)}`;
      }
      const sTag = a.solvent === 'water' ? 'W' : 'E';
      return `${sTag}${DIR_META[a.dir].arrow}`;
    })
    .join(' · ');
}

/**
 * Build a validated ProgramState from canonical GameAction[] through the real timeline APIs.
 */
export function buildProgramFromActions(
  level: LevelDef,
  actions: readonly GameAction[]
): { ok: true; program: ProgramState } | { ok: false; error: string } {
  let prog = createInitialProgram();
  for (let i = 0; i < actions.length; i++) {
    const act = actions[i];
    if (act.type === 'dot') {
      const turn = prog.washes.length;
      const res = addDrop(prog, act.ink, act.x, act.y, turn, level);
      if (!res.drop) {
        return {
          ok: false,
          error: `Action #${i + 1} (${INK_META[act.ink].name} ${formatCoord(act.x, act.y)} @ T${turn + 1}) rejected: ${res.rejectedReason ?? 'illegal'}`,
        };
      }
      prog = res.next;
    } else {
      const res = addWash(prog, act.solvent, act.dir, prog.washes.length, level);
      if (!res.wash) {
        return {
          ok: false,
          error: `Action #${i + 1} (${SOLVENT_META[act.solvent].name} ${DIR_META[act.dir].arrow}) rejected: ${res.rejectedReason ?? 'illegal'}`,
        };
      }
      prog = res.next;
    }
  }
  return { ok: true, program: prog };
}

function summarizeBoardCells(board: BoardState): string[] {
  const out: string[] = [];
  for (let y = 0; y < board.height; y++) {
    for (let x = 0; x < board.width; x++) {
      const c = board.cells[y * board.width + x];
      const bits = `${c.B ? 'B' : ''}${c.P ? 'P' : ''}${c.Y ? 'Y' : ''}`;
      if (bits) out.push(`${formatCoord(x, y)}:${bits}`);
    }
  }
  return out;
}

const SPEED_OPTIONS = [0.5, 1, 2, 4, 8] as const;

export function createDebugAutoplayController(host: DebugAppHost): DebugAutoplayController {
  let open = false;
  let collapsed = false;
  let status: 'idle' | 'running' | 'paused' | 'passed' | 'failed' = 'idle';
  let speed = 2;
  let runToken = 0;
  let singleLevelMode = false;
  let currentIndex = 0;
  let currentStep = 'Idle';
  let failureSnapshot: DebugFailureSnapshot | null = null;
  let pauseResolver: (() => void) | null = null;

  let results: DebugLevelResult[] = makeFreshResults();

  // Lazily created DOM references (zero DOM nodes in normal play!)
  let rootEl: HTMLElement | null = null;
  let statusBadgeEl: HTMLElement | null = null;
  let tallyEl: HTMLElement | null = null;
  let currentLevelEl: HTMLElement | null = null;
  let programmeEl: HTMLElement | null = null;
  let stepEl: HTMLElement | null = null;
  let btnRunPauseEl: HTMLButtonElement | null = null;
  let btnRestartEl: HTMLButtonElement | null = null;
  let btnCollapseEl: HTMLButtonElement | null = null;
  let speedRowEl: HTMLElement | null = null;
  let jumpSelectEl: HTMLSelectElement | null = null;
  let listEl: HTMLElement | null = null;
  let failureBoxEl: HTMLElement | null = null;
  let bodyEl: HTMLElement | null = null;

  function makeFreshResults(): DebugLevelResult[] {
    return host.levels.map((lvl, idx) => ({
      index: idx,
      id: lvl.id,
      chapter: lvl.chapter,
      title: lvl.title,
      par: lvl.canonicalSolution.length,
      moves: 0,
      drops: lvl.canonicalSolution.filter((a) => a.type === 'dot').length,
      washes: lvl.canonicalSolution.filter((a) => a.type === 'run').length,
      programmeText: formatCanonicalProgramme(lvl.canonicalSolution),
      status: 'pending',
      stepText: 'Queued',
      durationMs: 0,
    }));
  }

  function ensureOverlayDom(): void {
    if (rootEl) return;

    const el = document.createElement('aside');
    el.id = 'debug-autoplay-overlay';
    el.className = 'debug-overlay';
    el.setAttribute('aria-label', 'SOLVENT Debug Autoplay');
    el.innerHTML = `
      <div class="debug-hdr">
        <div class="debug-hdr-left">
          <span class="debug-tag">DEBUG AUTOPLAY</span>
          <span class="debug-status-pill" data-role="status">IDLE</span>
        </div>
        <div class="debug-hdr-right">
          <span class="debug-tally" data-role="tally">0/25</span>
          <button type="button" class="debug-icon-btn" data-role="collapse" title="Collapse/Expand">−</button>
          <button type="button" class="debug-icon-btn" data-role="close" title="Close Debug Mode">×</button>
        </div>
      </div>
      <div class="debug-body" data-role="body">
        <div class="debug-controls">
          <button type="button" class="debug-btn debug-btn-primary" data-role="run-pause">Run All 25</button>
          <button type="button" class="debug-btn" data-role="restart">Restart</button>
          <div class="debug-speeds" data-role="speeds"></div>
        </div>
        <div class="debug-jump-row">
          <label class="debug-jump-label" for="debug-jump-select">Jump</label>
          <select id="debug-jump-select" class="debug-jump-select" data-role="jump-select"></select>
          <button type="button" class="debug-btn" data-role="jump-play">Play 1</button>
        </div>
        <div class="debug-readout">
          <div class="debug-readout-row"><span class="debug-k">Level</span><span class="debug-v" data-role="cur-level">—</span></div>
          <div class="debug-readout-row"><span class="debug-k">Prog</span><span class="debug-v debug-mono" data-role="cur-prog">—</span></div>
          <div class="debug-readout-row"><span class="debug-k">Step</span><span class="debug-v" data-role="cur-step">Idle</span></div>
        </div>
        <div class="debug-failure hidden" data-role="failure-box"></div>
        <div class="debug-list" data-role="list"></div>
      </div>
    `;

    document.body.appendChild(el);
    rootEl = el;
    statusBadgeEl = el.querySelector('[data-role="status"]');
    tallyEl = el.querySelector('[data-role="tally"]');
    currentLevelEl = el.querySelector('[data-role="cur-level"]');
    programmeEl = el.querySelector('[data-role="cur-prog"]');
    stepEl = el.querySelector('[data-role="cur-step"]');
    btnRunPauseEl = el.querySelector('[data-role="run-pause"]');
    btnRestartEl = el.querySelector('[data-role="restart"]');
    btnCollapseEl = el.querySelector('[data-role="collapse"]');
    speedRowEl = el.querySelector('[data-role="speeds"]');
    jumpSelectEl = el.querySelector('[data-role="jump-select"]');
    listEl = el.querySelector('[data-role="list"]');
    failureBoxEl = el.querySelector('[data-role="failure-box"]');
    bodyEl = el.querySelector('[data-role="body"]');

    if (speedRowEl) {
      for (const s of SPEED_OPTIONS) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'debug-speed-btn';
        b.dataset.speed = String(s);
        b.textContent = `${s}×`;
        b.addEventListener('click', () => setSpeed(s));
        speedRowEl.appendChild(b);
      }
    }

    if (jumpSelectEl) {
      host.levels.forEach((lvl, idx) => {
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${lvl.id} · ${lvl.title} (par ${lvl.canonicalSolution.length})`;
        jumpSelectEl!.appendChild(opt);
      });
      jumpSelectEl.addEventListener('change', () => {
        const idx = Number.parseInt(jumpSelectEl!.value, 10);
        if (!Number.isNaN(idx)) {
          jumpTo(idx, false);
        }
      });
    }

    btnRunPauseEl?.addEventListener('click', () => {
      if (status === 'running') {
        pause();
      } else if (status === 'paused') {
        resume();
      } else {
        startAll();
      }
    });

    btnRestartEl?.addEventListener('click', () => restart());

    el.querySelector('[data-role="jump-play"]')?.addEventListener('click', () => {
      const idx = jumpSelectEl ? Number.parseInt(jumpSelectEl.value, 10) : currentIndex;
      jumpTo(Number.isNaN(idx) ? currentIndex : idx, true);
    });

    btnCollapseEl?.addEventListener('click', () => {
      collapsed = !collapsed;
      if (bodyEl) bodyEl.classList.toggle('hidden', collapsed);
      if (btnCollapseEl) btnCollapseEl.textContent = collapsed ? '+' : '−';
    });

    el.querySelector('[data-role="close"]')?.addEventListener('click', () => close());
  }

  function renderOverlay(): void {
    if (!open || !rootEl) return;

    const passCount = results.filter((r) => r.status === 'pass').length;
    const failCount = results.filter((r) => r.status === 'fail').length;
    const curLvl = host.levels[currentIndex] ?? host.levels[0];
    const curRes = results[currentIndex];

    if (statusBadgeEl) {
      statusBadgeEl.textContent = status.toUpperCase();
      statusBadgeEl.className = `debug-status-pill is-${status}`;
    }
    if (tallyEl) {
      tallyEl.textContent =
        failCount > 0
          ? `${passCount}/${host.levels.length} PASS · ${failCount} FAIL`
          : `${passCount}/${host.levels.length} PASS`;
    }
    if (currentLevelEl && curLvl) {
      currentLevelEl.textContent = `${curLvl.id} · ${curLvl.title} (${currentIndex + 1}/${host.levels.length} · par ${curLvl.canonicalSolution.length})`;
    }
    if (programmeEl && curRes) {
      programmeEl.textContent = curRes.programmeText;
    }
    if (stepEl) {
      stepEl.textContent = currentStep;
    }
    if (btnRunPauseEl) {
      if (status === 'running') btnRunPauseEl.textContent = 'Pause';
      else if (status === 'paused') btnRunPauseEl.textContent = 'Resume';
      else btnRunPauseEl.textContent = 'Run All 25';
    }
    if (jumpSelectEl && jumpSelectEl.value !== String(currentIndex)) {
      jumpSelectEl.value = String(currentIndex);
    }
    if (speedRowEl) {
      speedRowEl.querySelectorAll<HTMLButtonElement>('.debug-speed-btn').forEach((b) => {
        b.classList.toggle('is-active', Number(b.dataset.speed) === speed);
      });
    }

    if (failureBoxEl) {
      if (failureSnapshot) {
        failureBoxEl.classList.remove('hidden');
        failureBoxEl.innerHTML = `
          <div class="debug-fail-title">STOPPED ON FAILURE — ${failureSnapshot.levelId} (${failureSnapshot.title})</div>
          <div class="debug-fail-msg">${escapeHtml(failureSnapshot.error)}</div>
          <div class="debug-fail-meta">Turn T${failureSnapshot.playheadTurn + 1} · Prog: ${escapeHtml(failureSnapshot.programmeText)}</div>
          <div class="debug-fail-meta">Board: ${escapeHtml(failureSnapshot.boardCells.join(', ') || 'empty')}</div>
          <div class="debug-fail-meta">Target: ${escapeHtml(failureSnapshot.targetCells.join(', ') || 'empty')}</div>
          ${failureSnapshot.screenshotDataUrl ? `<img class="debug-fail-thumb" src="${failureSnapshot.screenshotDataUrl}" alt="Failure board snapshot" />` : ''}
        `;
      } else {
        failureBoxEl.classList.add('hidden');
        failureBoxEl.innerHTML = '';
      }
    }

    if (listEl) {
      listEl.innerHTML = results
        .map((r) => {
          const badge =
            r.status === 'pass'
              ? 'PASS'
              : r.status === 'fail'
                ? 'FAIL'
                : r.status === 'running'
                  ? 'RUN'
                  : '—';
          const ms = r.durationMs > 0 ? `${r.durationMs}ms` : '';
          const activeCls = r.index === currentIndex ? ' is-current' : '';
          return `
            <button type="button" class="debug-row is-${r.status}${activeCls}" data-jump-idx="${r.index}">
              <span class="debug-row-id">${r.id}</span>
              <span class="debug-row-title">${escapeHtml(r.title)}</span>
              <span class="debug-row-par">p${r.par}</span>
              <span class="debug-row-ms">${ms}</span>
              <span class="debug-row-badge is-${r.status}">${badge}</span>
            </button>
          `;
        })
        .join('');

      listEl.querySelectorAll<HTMLButtonElement>('.debug-row').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number.parseInt(btn.dataset.jumpIdx ?? '0', 10);
          jumpTo(idx, true);
        });
      });

      const curRow = listEl.querySelector<HTMLElement>('.debug-row.is-current');
      if (curRow && status === 'running') {
        curRow.scrollIntoView({ block: 'nearest' });
      }
    }
  }

  function escapeHtml(s: string): string {
    return s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  async function waitWhilePaused(token: number): Promise<boolean> {
    while (status === 'paused' && token === runToken) {
      await new Promise<void>((resolve) => {
        pauseResolver = resolve;
      });
    }
    return token === runToken;
  }

  async function sleepScaled(baseMs: number, token: number): Promise<boolean> {
    const ms = Math.max(16, Math.round(baseMs / Math.max(0.25, speed)));
    const start = performance.now();
    while (performance.now() - start < ms) {
      if (token !== runToken) return false;
      if (status === 'paused') {
        const ok = await waitWhilePaused(token);
        if (!ok) return false;
        return true;
      }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 20));
    }
    return token === runToken;
  }

  async function waitForPlaybackSettle(
    token: number,
    phaseLabel: string,
    timeoutMs = 30000
  ): Promise<boolean> {
    const started = performance.now();
    while (token === runToken) {
      if (status === 'paused') {
        const ok = await waitWhilePaused(token);
        if (!ok) return false;
      }
      const snap = host.getSnapshot();
      if (snap.activeStepLabel) {
        currentStep = `${phaseLabel}: ${snap.activeStepLabel}`;
        renderOverlay();
      }
      if (!snap.isPlaybackActive && !snap.isPlaybackPaused && snap.playbackMode === 'idle') {
        return true;
      }
      if (performance.now() - started > timeoutMs) {
        return false;
      }
      await new Promise<void>((resolve) => window.setTimeout(resolve, 25));
    }
    return false;
  }

  function recordFailure(idx: number, error: string, startedAt: number): void {
    const snap = host.getSnapshot();
    const lvl = host.levels[idx];
    const progText = formatCanonicalProgramme(lvl.canonicalSolution);
    results[idx].status = 'fail';
    results[idx].stepText = 'FAILED';
    results[idx].error = error;
    results[idx].durationMs = Math.round(performance.now() - startedAt);
    status = 'failed';
    currentStep = `FAIL: ${error}`;
    failureSnapshot = {
      levelId: lvl.id,
      levelIndex: idx,
      title: lvl.title,
      programmeText: progText,
      playheadTurn: snap.playheadTurn,
      error,
      screenshotDataUrl: host.captureCanvasDataUrl(),
      boardCells: summarizeBoardCells(snap.board),
      targetCells: summarizeBoardCells(snap.targetBoard),
      timestamp: new Date().toISOString(),
    };
    renderOverlay();
  }

  async function executeSingleLevel(idx: number, token: number): Promise<boolean> {
    const lvl = host.levels[idx];
    const startedAt = performance.now();
    currentIndex = idx;
    results[idx].status = 'running';
    results[idx].error = undefined;
    currentStep = `Loading ${lvl.id} (${lvl.title})`;
    renderOverlay();

    host.loadDebugLevel(idx);
    if (!(await sleepScaled(90, token))) return false;

    const built = buildProgramFromActions(lvl, lvl.canonicalSolution);
    if (!built.ok) {
      recordFailure(idx, built.error, startedAt);
      return false;
    }

    const prog = built.program;
    results[idx].moves = getProgramMoveCount(prog);
    currentStep = `Loaded canonical (${results[idx].moves} moves)`;
    host.loadProgram(prog, 0);
    renderOverlay();
    if (!(await sleepScaled(110, token))) return false;

    // 1. Real Play animation from start (all drops + all washes)
    currentStep = 'Play: animating canonical programme';
    renderOverlay();
    host.triggerPlayFromStart();
    const playSettled = await waitForPlaybackSettle(token, 'Play');
    if (token !== runToken) return false;
    if (!playSettled) {
      recordFailure(idx, 'Play animation timed out before settling', startedAt);
      return false;
    }

    const afterPlay = host.getSnapshot();
    if (afterPlay.playheadTurn !== prog.washes.length) {
      recordFailure(
        idx,
        `After Play expected turn ${prog.washes.length}, got ${afterPlay.playheadTurn}`,
        startedAt
      );
      return false;
    }
    if (!isLevelSolved(afterPlay.board, lvl)) {
      recordFailure(idx, 'Board did not match target after full Play animation', startedAt);
      return false;
    }

    // 2. Real Prev animation (one turn back) + intermediate board verification
    if (prog.washes.length > 0) {
      currentStep = `Prev: reversing to T${prog.washes.length}`;
      renderOverlay();
      host.triggerPrev();
      const prevSettled = await waitForPlaybackSettle(token, 'Prev');
      if (token !== runToken) return false;
      if (!prevSettled) {
        recordFailure(idx, 'Prev animation timed out', startedAt);
        return false;
      }

      const afterPrev = host.getSnapshot();
      const expectedPrevTurn = prog.washes.length - 1;
      if (afterPrev.playheadTurn !== expectedPrevTurn) {
        recordFailure(
          idx,
          `After Prev expected turn ${expectedPrevTurn}, got ${afterPrev.playheadTurn}`,
          startedAt
        );
        return false;
      }
      const expectedPrevBoard = deriveBoardAtTurn(lvl, prog, expectedPrevTurn);
      if (!boardsMatch(afterPrev.board, expectedPrevBoard)) {
        recordFailure(idx, `Intermediate board mismatch at T${expectedPrevTurn + 1} after Prev`, startedAt);
        return false;
      }

      // 3. Real Next animation (forward back to final turn)
      currentStep = `Next: stepping forward to T${prog.washes.length + 1}`;
      renderOverlay();
      host.triggerNext();
      const nextSettled = await waitForPlaybackSettle(token, 'Next');
      if (token !== runToken) return false;
      if (!nextSettled) {
        recordFailure(idx, 'Next animation timed out', startedAt);
        return false;
      }
    }

    // 4. Final optimal verification
    currentStep = 'Verifying solved optimal';
    renderOverlay();
    const finalSnap = host.getSnapshot();
    const expectedPar = lvl.canonicalSolution.length;
    const actualMoves = getProgramMoveCount(finalSnap.program);
    if (finalSnap.playheadTurn !== prog.washes.length) {
      recordFailure(
        idx,
        `Final playhead turn mismatch: expected ${prog.washes.length}, got ${finalSnap.playheadTurn}`,
        startedAt
      );
      return false;
    }
    if (!isLevelSolved(finalSnap.board, lvl)) {
      recordFailure(idx, 'Final rendered board is NOT solved', startedAt);
      return false;
    }
    if (!isProgramSolved(lvl, finalSnap.program)) {
      recordFailure(idx, 'Engine isProgramSolved returned false', startedAt);
      return false;
    }
    if (actualMoves !== expectedPar) {
      recordFailure(idx, `Expected optimal par ${expectedPar}, got ${actualMoves} moves`, startedAt);
      return false;
    }

    results[idx].status = 'pass';
    results[idx].stepText = `Solved @ par ${expectedPar}`;
    results[idx].durationMs = Math.round(performance.now() - startedAt);
    currentStep = `PASS — ${lvl.id} solved at par ${expectedPar} (${results[idx].durationMs}ms)`;
    renderOverlay();

    if (!(await sleepScaled(180, token))) return false;
    return true;
  }

  async function runSequence(startIdx: number, endIdx: number): Promise<void> {
    const token = ++runToken;
    failureSnapshot = null;
    status = 'running';
    host.setSuppressSave(true);
    host.setSpeedMultiplier(speed);
    renderOverlay();

    for (let i = startIdx; i <= endIdx; i++) {
      if (token !== runToken) return;
      const ok = await executeSingleLevel(i, token);
      if (!ok) {
        return;
      }
    }

    if (token !== runToken) return;
    if (singleLevelMode) {
      status = 'idle';
      currentStep = `Single level ${host.levels[startIdx].id} PASS`;
    } else {
      status = 'passed';
      const totalMs = results.reduce((acc, r) => acc + r.durationMs, 0);
      currentStep = `ALL ${host.levels.length}/${host.levels.length} PASSED (${totalMs}ms)`;
    }
    renderOverlay();
  }

  function startAll(): void {
    openOverlay();
    singleLevelMode = false;
    results = makeFreshResults();
    void runSequence(0, host.levels.length - 1);
  }

  function restart(): void {
    host.cancelPlayback();
    startAll();
  }

  function pause(): void {
    if (status !== 'running') return;
    status = 'paused';
    const snap = host.getSnapshot();
    if (snap.isPlaybackActive && !snap.isPlaybackPaused) {
      host.togglePausePlayback();
    }
    currentStep = `Paused (${currentStep})`;
    renderOverlay();
  }

  function resume(): void {
    if (status !== 'paused') return;
    status = 'running';
    const snap = host.getSnapshot();
    if (snap.isPlaybackPaused) {
      host.togglePausePlayback();
    }
    if (pauseResolver) {
      const r = pauseResolver;
      pauseResolver = null;
      r();
    }
    renderOverlay();
  }

  function jumpTo(levelIdOrIndex: string | number, autoPlaySingle = false): void {
    openOverlay();
    let idx = -1;
    if (typeof levelIdOrIndex === 'number') {
      idx = levelIdOrIndex;
    } else {
      idx = host.levels.findIndex((l) => l.id.toLowerCase() === levelIdOrIndex.toLowerCase());
    }
    if (idx < 0 || idx >= host.levels.length) return;

    runToken++;
    host.cancelPlayback();
    host.setSuppressSave(true);
    currentIndex = idx;
    failureSnapshot = null;

    if (autoPlaySingle) {
      singleLevelMode = true;
      void runSequence(idx, idx);
    } else {
      status = 'idle';
      host.loadDebugLevel(idx);
      const lvl = host.levels[idx];
      const built = buildProgramFromActions(lvl, lvl.canonicalSolution);
      if (built.ok) {
        host.loadProgram(built.program, 0);
        currentStep = `Jumped to ${lvl.id} · canonical loaded at T1`;
      } else {
        currentStep = `Jumped to ${lvl.id} · load error: ${built.error}`;
      }
      renderOverlay();
    }
  }

  function setSpeed(nextSpeed: number): void {
    if (!Number.isFinite(nextSpeed) || nextSpeed <= 0) return;
    speed = nextSpeed;
    host.setSpeedMultiplier(speed);
    renderOverlay();
  }

  function openOverlay(): void {
    if (!open) {
      open = true;
      ensureOverlayDom();
      host.setSuppressSave(true);
      host.setSpeedMultiplier(speed);
      currentIndex = host.getSnapshot().levelIndex;
    }
    if (rootEl) rootEl.classList.remove('hidden');
    renderOverlay();
  }

  function close(): void {
    runToken++;
    if (pauseResolver) {
      const r = pauseResolver;
      pauseResolver = null;
      r();
    }
    host.cancelPlayback();
    host.setSpeedMultiplier(1);
    host.setSuppressSave(false);
    open = false;
    status = 'idle';
    if (rootEl) rootEl.classList.add('hidden');
  }

  function toggle(): void {
    if (open) close();
    else openOverlay();
  }

  function getReport(): string {
    const passCount = results.filter((r) => r.status === 'pass').length;
    const failCount = results.filter((r) => r.status === 'fail').length;
    const lines = [
      `SOLVENT Debug Autoplay Report — ${passCount}/${host.levels.length} PASS, ${failCount} FAIL (speed ${speed}x)`,
      ...results.map(
        (r) =>
          `${r.id} | ${r.title.padEnd(16)} | par ${r.par} | ${r.status.toUpperCase().padEnd(7)} | ${r.durationMs}ms | ${r.programmeText}${r.error ? ` | ERROR: ${r.error}` : ''}`
      ),
    ];
    return lines.join('\n');
  }

  return {
    isOpen: () => open,
    open: openOverlay,
    close,
    toggle,
    startAll,
    pause,
    resume,
    restart,
    jumpTo,
    setSpeed,
    getState: () => ({
      open,
      status,
      speed,
      currentIndex,
      currentStep,
      passCount: results.filter((r) => r.status === 'pass').length,
      failCount: results.filter((r) => r.status === 'fail').length,
      totalLevels: host.levels.length,
      results: results.map((r) => ({ ...r })),
      failure: failureSnapshot ? { ...failureSnapshot } : null,
    }),
    getReport,
    getFailureSnapshot: () => (failureSnapshot ? { ...failureSnapshot } : null),
  };
}
