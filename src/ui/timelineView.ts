import {
  DIR_META,
  Direction,
  INK_META,
  InkId,
  LevelDef,
  PIGMENT_META,
  SOLVENT_META,
  SolventId,
  formatCoord,
} from '../engine/types';
import { ProgramDrop, ProgramState, ProgramWash, changeDropInk } from '../engine/timeline';

export interface TimelineViewCallbacks {
  onFirstInteraction?: () => void;
  onSelectDrop: (dropId: number | null) => void;
  onDeleteDrop: (dropId: number) => void;
  onChangeDropInk: (dropId: number, newInk: InkId) => void;
  onDragTurnStart: (dropId: number) => void;
  onDragTurnPreview: (dropId: number, targetTurn: number) => void;
  onDragTurnCommit: (dropId: number, originalTurn: number, targetTurn: number) => void;
  onClickTurnSlot: (dropId: number, targetTurn: number) => void;
  onDragWashStart: (washIndex: number) => void;
  onDragWashPreview: (washIndex: number, delta: -1 | 0 | 1) => void;
  onDragWashCommit: (washIndex: number, delta: -1 | 0 | 1) => void;
  onDragWashSwapPreview: (fromIndex: number, toIndex: number) => void;
  onDragWashSwapCommit: (fromIndex: number, toIndex: number) => void;
  onSetPlayhead: (turn: number) => void;
  onUpdateWash: (washId: number, patch: { solvent?: SolventId; dir?: Direction }) => void;
  onSwapWashes: (indexA: number, indexB: number) => void;
  onDeleteWash: (washId: number) => void;
}

export interface TimelineRenderParams {
  program: ProgramState;
  level: LevelDef;
  selectedDropId: number | null;
  /** Playhead turn index in [0..washes.length] */
  playheadTurn: number;
  showLetterLabels: boolean;
  disabled: boolean;
}

interface TurnColumnMetric {
  turn: number;
  left: number;
  right: number;
  center: number;
}

interface WashGateMetric {
  index: number;
  left: number;
  right: number;
  center: number;
}

/**
 * Opus Magnum-style Programme Timeline:
 * - X axis = Time: Turn columns (T1, T2, ...) separated by vertical draggable Solvent Wash bars.
 * - Y axis = Ink drops: one row per drop, uniquely identified by (ink, cell).
 * - Fixed-height viewport with persistent dual-axis scroll affordances (custom scrollbar thumbs,
 *   edge fades, interactive chevrons, partial next row/col peek, and floating overflow count badges).
 * - Drag any drop pill horizontally across wash gates to change its turn (with edge auto-scroll).
 * - Drag any solvent wash bar horizontally across an adjacent turn column to regroup drops, OR
 *   drag it past a neighbour bar's centre to swap wash order (neighbour slides aside; drops keep turns).
 * - Tappable turn headers smoothly animate forward or rewind in exact time-reversal.
 */
export class OpusTimelineView {
  private readonly host: HTMLElement;
  private readonly scrollWrapEl: HTMLElement;
  private readonly viewportEl: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly popoverEl: HTMLElement;
  private readonly dragGhostEl: HTMLElement;

  // Floating overflow count badges & one-time first-interaction retiming hint
  private readonly rowsBadgeEl: HTMLElement;
  private readonly turnsBadgeEl: HTMLElement;
  private readonly firstHintEl: HTMLElement;
  private firstHintTimerId: number | null = null;

  // Scroll affordance chevrons & persistent custom scrollbar thumbs
  private readonly chevLeftEl: HTMLButtonElement;
  private readonly chevRightEl: HTMLButtonElement;
  private readonly chevUpEl: HTMLButtonElement;
  private readonly chevDownEl: HTMLButtonElement;
  private readonly sbVEl: HTMLElement;
  private readonly sbVThumbEl: HTMLElement;
  private readonly sbHEl: HTMLElement;
  private readonly sbHThumbEl: HTMLElement;

  private readonly callbacks: TimelineViewCallbacks;
  private readonly resizeObserver: ResizeObserver;

  private openWashPopoverId: number | null = null;
  private openInkPopoverDropId: number | null = null;
  private lastParams: TimelineRenderParams | null = null;
  private isDraggingHorizontal = false;
  private pendingScrollTarget: { top: number; left: number; expiresAt: number } | null = null;

  constructor(host: HTMLElement, callbacks: TimelineViewCallbacks) {
    this.host = host;
    this.callbacks = callbacks;

    this.host.innerHTML = `
      <div class="om-viewport" id="om-viewport">
        <div class="om-scroll-wrap" id="om-scroll-wrap">
          <div class="om-grid" id="om-grid" role="grid" aria-label="Programme timeline"></div>
        </div>

        <div class="om-fade om-fade-left" aria-hidden="true"></div>
        <div class="om-fade om-fade-right" aria-hidden="true"></div>
        <div class="om-fade om-fade-top" aria-hidden="true"></div>
        <div class="om-fade om-fade-bottom" aria-hidden="true"></div>

        <button type="button" class="om-chev om-chev-left hidden" id="om-chev-left" aria-label="Scroll earlier turns into view">‹</button>
        <button type="button" class="om-chev om-chev-right hidden" id="om-chev-right" aria-label="Scroll later turns into view">›</button>
        <button type="button" class="om-chev om-chev-up hidden" id="om-chev-up" aria-label="Scroll earlier drop rows into view">▲</button>
        <button type="button" class="om-chev om-chev-down hidden" id="om-chev-down" aria-label="Scroll more drop rows into view">▼</button>

        <div class="om-sb-track om-sb-v hidden" id="om-sb-v" aria-hidden="true">
          <div class="om-sb-thumb" id="om-sb-v-thumb"></div>
        </div>
        <div class="om-sb-track om-sb-h hidden" id="om-sb-h" aria-hidden="true">
          <div class="om-sb-thumb" id="om-sb-h-thumb"></div>
        </div>

        <div class="om-float-meta" id="om-float-meta" aria-hidden="true">
          <span class="om-count-badge hidden" id="om-rows-badge"></span>
          <span class="om-count-badge hidden" id="om-turns-badge"></span>
        </div>

        <div class="om-first-hint hidden" id="om-first-hint" role="status" aria-live="polite"></div>

        <div class="om-wash-drag-ghost hidden" id="om-wash-drag-ghost" aria-hidden="true"></div>
      </div>

      <div class="om-popover hidden" id="om-popover" role="dialog" aria-label="Timeline edit popover"></div>
    `;

    this.viewportEl = this.host.querySelector<HTMLElement>('#om-viewport')!;
    this.scrollWrapEl = this.host.querySelector<HTMLElement>('#om-scroll-wrap')!;
    this.gridEl = this.host.querySelector<HTMLElement>('#om-grid')!;
    this.popoverEl = this.host.querySelector<HTMLElement>('#om-popover')!;
    this.dragGhostEl = this.host.querySelector<HTMLElement>('#om-wash-drag-ghost')!;

    this.rowsBadgeEl = this.host.querySelector<HTMLElement>('#om-rows-badge')!;
    this.turnsBadgeEl = this.host.querySelector<HTMLElement>('#om-turns-badge')!;
    this.firstHintEl = this.host.querySelector<HTMLElement>('#om-first-hint')!;

    this.chevLeftEl = this.host.querySelector<HTMLButtonElement>('#om-chev-left')!;
    this.chevRightEl = this.host.querySelector<HTMLButtonElement>('#om-chev-right')!;
    this.chevUpEl = this.host.querySelector<HTMLButtonElement>('#om-chev-up')!;
    this.chevDownEl = this.host.querySelector<HTMLButtonElement>('#om-chev-down')!;
    this.sbVEl = this.host.querySelector<HTMLElement>('#om-sb-v')!;
    this.sbVThumbEl = this.host.querySelector<HTMLElement>('#om-sb-v-thumb')!;
    this.sbHEl = this.host.querySelector<HTMLElement>('#om-sb-h')!;
    this.sbHThumbEl = this.host.querySelector<HTMLElement>('#om-sb-h-thumb')!;

    // Notify host on first timeline interaction so retiming instructions appear once only
    this.host.addEventListener(
      'pointerdown',
      () => {
        this.callbacks.onFirstInteraction?.();
      },
      { capture: true }
    );

    // Interactive chevron buttons
    this.chevLeftEl.addEventListener('click', () => {
      this.scrollWrapEl.scrollBy({ left: -96, behavior: 'smooth' });
    });
    this.chevRightEl.addEventListener('click', () => {
      this.scrollWrapEl.scrollBy({ left: 96, behavior: 'smooth' });
    });
    this.chevUpEl.addEventListener('click', () => {
      this.scrollWrapEl.scrollBy({ top: -64, behavior: 'smooth' });
    });
    this.chevDownEl.addEventListener('click', () => {
      this.scrollWrapEl.scrollBy({ top: 64, behavior: 'smooth' });
    });

    // Scroll tracking + strict overscroll clamp
    this.scrollWrapEl.addEventListener(
      'scroll',
      () => {
        this.clampScrollBounds();
        this.updateScrollAffordances();
      },
      { passive: true }
    );

    this.resizeObserver = new ResizeObserver(() => {
      this.clampScrollBounds();
      this.updateScrollAffordances();
    });
    this.resizeObserver.observe(this.scrollWrapEl);
    this.resizeObserver.observe(this.gridEl);

    this.host.addEventListener('contextmenu', (ev) => ev.preventDefault());

    document.addEventListener('pointerdown', (ev) => {
      if (this.popoverEl.classList.contains('hidden')) return;
      const target = ev.target as Node;
      if (!this.popoverEl.contains(target) && !this.host.contains(target)) {
        this.closePopovers();
      }
    });
  }

  public showFirstInteractionHint(text: string, durationMs = 3800): void {
    if (this.firstHintTimerId !== null) {
      window.clearTimeout(this.firstHintTimerId);
      this.firstHintTimerId = null;
    }
    this.firstHintEl.textContent = text;
    this.firstHintEl.classList.remove('hidden');
    this.firstHintTimerId = window.setTimeout(() => {
      this.firstHintTimerId = null;
      this.firstHintEl.classList.add('hidden');
    }, durationMs);
  }

  public hideFirstInteractionHint(): void {
    if (this.firstHintTimerId !== null) {
      window.clearTimeout(this.firstHintTimerId);
      this.firstHintTimerId = null;
    }
    this.firstHintEl.classList.add('hidden');
  }

  public closePopovers(): void {
    if (this.openWashPopoverId !== null || this.openInkPopoverDropId !== null) {
      this.openWashPopoverId = null;
      this.openInkPopoverDropId = null;
      this.popoverEl.classList.add('hidden');
      this.popoverEl.innerHTML = '';
    }
  }

  /**
   * Play a crisp horizontal no-op shake on a refused exact-duplicate timeline edit.
   */
  public triggerShake(target?: { dropId?: number; washIndex?: number }): void {
    let el: HTMLElement | null = null;
    if (target?.dropId !== undefined) {
      el = this.gridEl.querySelector<HTMLElement>(
        `.om-drop-token[data-drop-token="${target.dropId}"]`
      );
    } else if (target?.washIndex !== undefined) {
      el = this.gridEl.querySelector<HTMLElement>(
        `.om-wash-pill[data-wash-index="${target.washIndex}"]`
      );
    }
    const shakeEl = el ?? this.host;
    shakeEl.classList.remove('om-shake');
    void shakeEl.offsetWidth;
    shakeEl.classList.add('om-shake');
    window.setTimeout(() => {
      shakeEl.classList.remove('om-shake');
    }, 280);
  }

  /**
   * Reveal a drop's row vertically and its pill's turn column horizontally in ONE atomic scrollTo.
   * Tracks `pendingScrollTarget` so an in-flight smooth scroll is never reverted by a re-render.
   */
  public scrollToDrop(dropId: number, smooth = true): void {
    const applyReveal = () => {
      const wrap = this.scrollWrapEl;
      const label = this.gridEl.querySelector<HTMLElement>(`.om-row-label[data-drop-row="${dropId}"]`);
      const token = this.gridEl.querySelector<HTMLElement>(`.om-drop-token[data-drop-token="${dropId}"]`);

      const nextTop = label ? this.computeVerticalRevealTarget(label) : null;
      const nextLeft = token ? this.computeHorizontalRevealTarget(token) : null;

      if (nextTop !== null || nextLeft !== null) {
        const finalTop = nextTop ?? wrap.scrollTop;
        const finalLeft = nextLeft ?? wrap.scrollLeft;
        this.pendingScrollTarget = {
          top: finalTop,
          left: finalLeft,
          expiresAt: performance.now() + 420,
        };
        if (smooth) {
          wrap.scrollTo({
            top: finalTop,
            left: finalLeft,
            behavior: 'smooth',
          });
        } else {
          wrap.scrollTop = finalTop;
          wrap.scrollLeft = finalLeft;
        }
      }
      this.updateScrollAffordances();
    };

    requestAnimationFrame(applyReveal);
  }

  /**
   * Reveal a turn column horizontally (accounting for the sticky left Drops label column
   * and sticky active playhead header).
   */
  public scrollToTurn(turnIndex: number, smooth = true): void {
    requestAnimationFrame(() => {
      const wrap = this.scrollWrapEl;
      const slot = this.gridEl.querySelector<HTMLElement>(
        `.om-slot-cell[data-turn-col="${turnIndex}"]`
      );
      let nextLeft: number | null = null;
      if (slot) {
        nextLeft = this.computeHorizontalRevealTarget(slot);
      } else {
        const labelW = this.getStickyLabelWidth();
        const th = this.gridEl.querySelector<HTMLElement>(`.om-turn-head[data-turn-col="${turnIndex}"]`);
        const turnW = th ? th.offsetWidth : 44;
        const wh = this.gridEl.querySelector<HTMLElement>('.om-wash-head');
        const washW = wh ? wh.offsetWidth : 40;
        const colLeft = labelW + turnIndex * (turnW + washW);
        const colRight = colLeft + turnW;
        const visLeft = wrap.scrollLeft + labelW + 4;
        const visRight = wrap.scrollLeft + wrap.clientWidth - 14;
        if (colLeft < visLeft) {
          nextLeft = Math.max(0, Math.round(colLeft - labelW - 4));
        } else if (colRight > visRight) {
          const maxLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
          nextLeft = Math.min(maxLeft, Math.round(colRight - wrap.clientWidth + 14));
        }
      }
      if (nextLeft !== null) {
        this.pendingScrollTarget = {
          top: wrap.scrollTop,
          left: nextLeft,
          expiresAt: performance.now() + 420,
        };
        wrap.scrollTo({
          top: wrap.scrollTop,
          left: nextLeft,
          behavior: smooth ? 'smooth' : 'auto',
        });
      }
      this.updateScrollAffordances();
    });
  }

  private getStickyHeaderHeight(): number {
    const corner = this.gridEl.querySelector<HTMLElement>('.om-corner-head');
    return corner ? corner.offsetHeight : 0;
  }

  private getStickyLabelWidth(): number {
    const corner = this.gridEl.querySelector<HTMLElement>('.om-corner-head');
    return corner ? corner.offsetWidth : 0;
  }

  private computeVerticalRevealTarget(el: HTMLElement): number | null {
    const wrap = this.scrollWrapEl;
    const headH = this.getStickyHeaderHeight();
    const wrapRect = wrap.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();

    const visibleTop = wrapRect.top + headH + 2;
    const visibleBottom = wrapRect.bottom - 10;

    let nextTop = wrap.scrollTop;
    if (elRect.top < visibleTop) {
      nextTop -= visibleTop - elRect.top;
    } else if (elRect.bottom > visibleBottom) {
      nextTop += elRect.bottom - visibleBottom;
    } else {
      return null;
    }

    const maxTop = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    return Math.max(0, Math.min(maxTop, Math.round(nextTop)));
  }

  private computeHorizontalRevealTarget(el: HTMLElement): number | null {
    const wrap = this.scrollWrapEl;
    const labelW = this.getStickyLabelWidth();
    const wrapRect = wrap.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();

    const visibleLeft = wrapRect.left + labelW + 4;
    const visibleRight = wrapRect.right - 14;

    let nextLeft = wrap.scrollLeft;
    if (elRect.left < visibleLeft) {
      nextLeft -= visibleLeft - elRect.left;
    } else if (elRect.right > visibleRight) {
      nextLeft += elRect.right - visibleRight;
    } else {
      return null;
    }

    const maxLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    return Math.max(0, Math.min(maxLeft, Math.round(nextLeft)));
  }

  private clampScrollBounds(): void {
    const wrap = this.scrollWrapEl;
    const maxY = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    const maxX = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
    if (wrap.scrollTop > maxY) wrap.scrollTop = maxY;
    if (wrap.scrollTop < 0) wrap.scrollTop = 0;
    if (wrap.scrollLeft > maxX) wrap.scrollLeft = maxX;
    if (wrap.scrollLeft < 0) wrap.scrollLeft = 0;
  }

  public updateScrollAffordances(): void {
    const wrap = this.scrollWrapEl;
    const maxY = Math.max(0, wrap.scrollHeight - wrap.clientHeight);
    const maxX = Math.max(0, wrap.scrollWidth - wrap.clientWidth);

    const overflowY = maxY > 3;
    const overflowX = maxX > 3;

    const canScrollUp = overflowY && wrap.scrollTop > 3;
    const canScrollDown = overflowY && wrap.scrollTop < maxY - 3;
    const canScrollLeft = overflowX && wrap.scrollLeft > 3;
    const canScrollRight = overflowX && wrap.scrollLeft < maxX - 3;

    this.viewportEl.classList.toggle('has-scroll-up', canScrollUp);
    this.viewportEl.classList.toggle('has-scroll-down', canScrollDown);
    this.viewportEl.classList.toggle('has-scroll-left', canScrollLeft);
    this.viewportEl.classList.toggle('has-scroll-right', canScrollRight);

    this.chevUpEl.classList.toggle('hidden', !canScrollUp);
    this.chevDownEl.classList.toggle('hidden', !canScrollDown);
    this.chevLeftEl.classList.toggle('hidden', !canScrollLeft);
    this.chevRightEl.classList.toggle('hidden', !canScrollRight);

    // Persistent custom vertical scrollbar thumb
    this.sbVEl.classList.toggle('hidden', !overflowY);
    if (overflowY) {
      const headH = this.getStickyHeaderHeight();
      this.sbVEl.style.top = `${headH + 2}px`;
      const trackH = Math.max(24, wrap.clientHeight - headH - 6);
      const ratio = wrap.clientHeight / Math.max(1, wrap.scrollHeight);
      const thumbH = Math.max(18, Math.round(trackH * ratio));
      const travel = Math.max(0, trackH - thumbH);
      const offset = maxY > 0 ? Math.round((wrap.scrollTop / maxY) * travel) : 0;
      this.sbVThumbEl.style.height = `${thumbH}px`;
      this.sbVThumbEl.style.transform = `translate3d(0, ${offset}px, 0)`;
    }

    // Persistent custom horizontal scrollbar thumb
    this.sbHEl.classList.toggle('hidden', !overflowX);
    if (overflowX) {
      const labelW = this.getStickyLabelWidth();
      this.sbHEl.style.left = `${labelW + 4}px`;
      const trackW = Math.max(24, wrap.clientWidth - labelW - 12);
      const ratio = wrap.clientWidth / Math.max(1, wrap.scrollWidth);
      const thumbW = Math.max(22, Math.round(trackW * ratio));
      const travel = Math.max(0, trackW - thumbW);
      const offset = maxX > 0 ? Math.round((wrap.scrollLeft / maxX) * travel) : 0;
      this.sbHThumbEl.style.width = `${thumbW}px`;
      this.sbHThumbEl.style.transform = `translate3d(${offset}px, 0, 0)`;
    }

    // Floating overflow count badges (shown ONLY when scrolling is active)
    const params = this.lastParams;
    if (!params || (params.program.drops.length === 0 && params.program.washes.length === 0)) {
      this.rowsBadgeEl.classList.add('hidden');
      this.turnsBadgeEl.classList.add('hidden');
      return;
    }

    const totalRows = params.program.drops.length;
    if (overflowY && totalRows > 0) {
      const wrapRect = wrap.getBoundingClientRect();
      const headH = this.getStickyHeaderHeight();
      const visTop = wrapRect.top + headH - 1;
      const visBot = wrapRect.bottom + 1;
      let firstVis = totalRows;
      let lastVis = 0;
      let visibleCount = 0;
      const rowEls = this.gridEl.querySelectorAll<HTMLElement>('.om-row-label');
      rowEls.forEach((el, idx) => {
        const r = el.getBoundingClientRect();
        const overlap = Math.min(r.bottom, visBot) - Math.max(r.top, visTop);
        if (overlap >= r.height * 0.48) {
          visibleCount++;
          if (idx + 1 < firstVis) firstVis = idx + 1;
          if (idx + 1 > lastVis) lastVis = idx + 1;
        }
      });
      if (visibleCount === 0) visibleCount = 1;
      this.rowsBadgeEl.textContent =
        firstVis <= 1 ? `${visibleCount} of ${totalRows} rows` : `${firstVis}–${lastVis} of ${totalRows} rows`;
      this.rowsBadgeEl.classList.remove('hidden');
    } else {
      this.rowsBadgeEl.classList.add('hidden');
    }

    const totalTurns = params.program.washes.length + 1;
    if (overflowX && totalTurns > 1) {
      const wrapRect = wrap.getBoundingClientRect();
      const labelW = this.getStickyLabelWidth();
      const visLeft = wrapRect.left + labelW - 1;
      const visRight = wrapRect.right + 1;
      let firstTurn = totalTurns;
      let lastTurn = 1;
      const thEls = this.gridEl.querySelectorAll<HTMLElement>('.om-turn-head');
      thEls.forEach((el, idx) => {
        const r = el.getBoundingClientRect();
        const overlap = Math.min(r.right, visRight) - Math.max(r.left, visLeft);
        if (overlap >= r.width * 0.45) {
          if (idx + 1 < firstTurn) firstTurn = idx + 1;
          if (idx + 1 > lastTurn) lastTurn = idx + 1;
        }
      });
      this.turnsBadgeEl.textContent =
        firstTurn <= 1 ? `T${lastTurn} of T${totalTurns}` : `T${firstTurn}–T${lastTurn} / T${totalTurns}`;
      this.turnsBadgeEl.classList.remove('hidden');
    } else {
      this.turnsBadgeEl.classList.add('hidden');
    }
  }

  public render(params: TimelineRenderParams): void {
    this.lastParams = params;
    // Don't tear down DOM mid-horizontal-drag!
    if (this.isDraggingHorizontal) return;

    const { program, level, selectedDropId, playheadTurn, disabled } = params;
    const washes = program.washes;
    const drops = program.drops;
    const turnCount = washes.length + 1;
    const activeTurn = Math.max(0, Math.min(washes.length, playheadTurn));

    // Close popovers if their target no longer exists
    if (
      this.openWashPopoverId !== null &&
      !washes.some((w) => w.id === this.openWashPopoverId)
    ) {
      this.openWashPopoverId = null;
      this.popoverEl.classList.add('hidden');
    }
    if (
      this.openInkPopoverDropId !== null &&
      !drops.some((d) => d.id === this.openInkPopoverDropId)
    ) {
      this.openInkPopoverDropId = null;
      this.popoverEl.classList.add('hidden');
    }

    // Preserve scroll offsets across re-renders (respecting any active scrollToDrop target)
    const now = performance.now();
    const usePending = this.pendingScrollTarget && now < this.pendingScrollTarget.expiresAt;
    const prevTop = usePending ? this.pendingScrollTarget!.top : this.scrollWrapEl.scrollTop;
    const prevLeft = usePending ? this.pendingScrollTarget!.left : this.scrollWrapEl.scrollLeft;

    this.host.classList.toggle('is-empty', drops.length === 0);
    this.host.classList.toggle('has-washes', washes.length > 0);
    this.gridEl.innerHTML = '';
    this.gridEl.className = 'om-grid';

    // Build CSS Grid column template with fixed tap-target turn & wash widths:
    // [Row Label] [T0] ([W0] [T1] [W1] [T2] ...)
    const colTracks: string[] = ['var(--om-label-col)'];
    for (let t = 0; t < turnCount; t++) {
      colTracks.push('var(--om-turn-col)');
      if (t < washes.length) {
        colTracks.push('var(--om-wash-col)');
      }
    }
    this.gridEl.style.gridTemplateColumns = colTracks.join(' ');

    // ------------------------------------------------------------------------
    // HEADER ROW: Drops label + Turn headers (T1..Tn) + Draggable/Swappable Wash bars
    // Rendered consistently even when empty (zero floating T1 duplicate, zero instruction line!)
    // ------------------------------------------------------------------------
    const cornerHead = document.createElement('div');
    cornerHead.className = 'om-cell om-corner-head';
    cornerHead.innerHTML = `<span class="om-head-label">Drops</span>`;
    this.gridEl.appendChild(cornerHead);

    for (let t = 0; t < turnCount; t++) {
      const isFinalTurn = t === washes.length;
      const isActiveTurn = t === activeTurn;
      const isFutureTurn = t > activeTurn;

      const th = document.createElement('button');
      th.type = 'button';
      th.className = `om-cell om-turn-head${isActiveTurn ? ' is-active' : ''}${
        isFutureTurn ? ' is-future' : ''
      }${isFinalTurn && isActiveTurn ? ' is-live' : ''}`;
      th.dataset.turnCol = String(t);
      th.textContent = `T${t + 1}`;
      th.title = isActiveTurn
        ? `Turn ${t + 1}`
        : t > activeTurn
          ? `Step forward to Turn ${t + 1}`
          : `Rewind to Turn ${t + 1}`;
      th.disabled = disabled || washes.length === 0;
      th.addEventListener('click', () => {
        this.closePopovers();
        this.callbacks.onSetPlayhead(t);
      });
      this.gridEl.appendChild(th);

      if (t < washes.length) {
        const w = washes[t];
        const wCell = document.createElement('div');
        wCell.className = `om-cell om-wash-head is-${w.solvent}${
          t >= activeTurn ? ' is-future' : ''
        }${t === activeTurn ? ' is-next-wash' : ''}`;
        wCell.dataset.washCol = String(t);

        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `om-wash-pill is-${w.solvent}${
          this.openWashPopoverId === w.id ? ' is-open' : ''
        }`;
        pill.dataset.washId = String(w.id);
        pill.dataset.washIndex = String(t);
        const sChar = w.solvent === 'water' ? 'W' : 'E';
        pill.innerHTML = `<span class="om-wash-text">${sChar}${DIR_META[w.dir].arrow}</span>`;
        pill.title = `${SOLVENT_META[w.solvent].name} ${DIR_META[w.dir].arrow}`;
        pill.disabled = disabled;

        if (!disabled) {
          this.attachWashBarDrag(pill, w, t, washes.length, level, true);
        }

        wCell.appendChild(pill);
        this.gridEl.appendChild(wCell);
      }
    }

    // ------------------------------------------------------------------------
    // DROP ROWS: One row per drop (ink + coord on sticky left, draggable token in turn col)
    // ------------------------------------------------------------------------
    for (const drop of drops) {
      const isSelected = drop.id === selectedDropId;
      const inkMeta = INK_META[drop.ink];
      const coord = formatCoord(drop.x, drop.y);
      const isFutureDrop = drop.turn > activeTurn;
      const isPastDrop = drop.turn < activeTurn;

      // Sticky left row label
      const labelCell = document.createElement('div');
      labelCell.className = `om-cell om-row-label${isSelected ? ' is-selected' : ''}${
        isFutureDrop ? ' is-future' : ''
      }${isPastDrop ? ' is-past' : ''}`;
      labelCell.dataset.dropRow = String(drop.id);
      labelCell.style.setProperty('--drop-color', inkMeta.swatchColor);

      const swatchBtn = document.createElement('button');
      swatchBtn.type = 'button';
      swatchBtn.className = `om-swatch-btn${drop.turn !== activeTurn ? ' is-ghost-swatch' : ''}${
        params.showLetterLabels ? ' is-letters' : ''
      }`;
      swatchBtn.style.setProperty('--drop-color', inkMeta.swatchColor);
      if (params.showLetterLabels) {
        swatchBtn.textContent = drop.ink;
      }
      swatchBtn.title = level.inks.length > 1 ? `${inkMeta.name} — change ink` : `${inkMeta.name}`;
      swatchBtn.setAttribute('aria-label', `${inkMeta.name} ink at ${coord}`);
      swatchBtn.disabled = disabled;
      swatchBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (level.inks.length <= 1) {
          this.callbacks.onSelectDrop(drop.id);
          return;
        }
        this.callbacks.onSelectDrop(drop.id);
        this.toggleInkPopover(drop, swatchBtn, level, program);
      });

      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'om-row-select-btn';
      nameBtn.innerHTML = `<span class="om-row-ink">${inkMeta.name}</span><span class="om-row-coord">${coord}</span>`;
      nameBtn.title = `${inkMeta.name} ${coord} (T${drop.turn + 1})`;
      nameBtn.disabled = disabled;
      nameBtn.addEventListener('click', () => {
        this.closePopovers();
        this.callbacks.onSelectDrop(isSelected ? null : drop.id);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'om-row-del-btn';
      delBtn.textContent = '×';
      delBtn.title = `Remove ${inkMeta.name} ${coord}`;
      delBtn.setAttribute('aria-label', `Remove ${inkMeta.name} at ${coord}`);
      delBtn.disabled = disabled;
      delBtn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        this.closePopovers();
        this.callbacks.onDeleteDrop(drop.id);
      });

      labelCell.appendChild(swatchBtn);
      labelCell.appendChild(nameBtn);
      labelCell.appendChild(delBtn);
      this.gridEl.appendChild(labelCell);

      // Turn slots + draggable/swappable vertical wash gate dividers for this drop row
      for (let t = 0; t < turnCount; t++) {
        const isPlayheadCol = t === activeTurn;
        const slotCell = document.createElement('div');
        slotCell.className = `om-cell om-slot-cell${isSelected ? ' is-selected-row' : ''}${
          t === drop.turn ? ' has-token' : ''
        }${isPlayheadCol ? ' is-playhead-col' : ''}${t > activeTurn ? ' is-future' : ''}`;
        slotCell.dataset.turnCol = String(t);
        slotCell.dataset.dropId = String(drop.id);

        if (t === drop.turn) {
          const token = document.createElement('div');
          const phaseClass = isFutureDrop
            ? ' is-future-token'
            : isPastDrop
              ? ' is-past-token'
              : '';
          token.className = `om-drop-token${isSelected ? ' is-selected' : ''}${phaseClass}`;
          token.dataset.dropToken = String(drop.id);
          token.dataset.turn = String(t);
          token.style.setProperty('--drop-color', inkMeta.swatchColor);
          token.setAttribute('role', 'button');
          token.setAttribute('aria-pressed', String(isSelected));
          token.setAttribute('aria-label', `${inkMeta.name} ${coord} in Turn ${t + 1}`);
          token.innerHTML = `<span class="om-token-grip" aria-hidden="true"></span>`;

          if (!disabled) {
            this.attachTokenDrag(token, drop, washes.length);
          }

          slotCell.appendChild(token);
        } else {
          // Empty slot: tap to jump drop directly into this turn!
          const dotBtn = document.createElement('button');
          dotBtn.type = 'button';
          dotBtn.className = 'om-slot-dot-btn';
          dotBtn.title = `Move ${inkMeta.name} ${coord} to Turn ${t + 1}`;
          dotBtn.setAttribute('aria-label', `Move ${inkMeta.name} ${coord} to Turn ${t + 1}`);
          dotBtn.disabled = disabled;
          dotBtn.addEventListener('click', () => {
            this.closePopovers();
            this.callbacks.onClickTurnSlot(drop.id, t);
          });
          slotCell.appendChild(dotBtn);
        }

        this.gridEl.appendChild(slotCell);

        if (t < washes.length) {
          const w = washes[t];
          const divider = document.createElement('div');
          divider.className = `om-cell om-wash-divider is-${w.solvent}${
            isSelected ? ' is-selected-row' : ''
          }${t >= activeTurn ? ' is-future' : ''}${t === activeTurn ? ' is-next-wash' : ''}`;
          divider.dataset.washCol = String(t);
          divider.dataset.washId = String(w.id);
          divider.title = `${SOLVENT_META[w.solvent].name} ${DIR_META[w.dir].arrow}`;
          if (!disabled) {
            this.attachWashBarDrag(divider, w, t, washes.length, level, false);
          }
          this.gridEl.appendChild(divider);
        }
      }
    }

    // Restore clamped scroll offsets immediately after DOM rebuild
    this.scrollWrapEl.scrollTop = prevTop;
    this.scrollWrapEl.scrollLeft = prevLeft;
    this.clampScrollBounds();

    // Re-anchor open popover if still valid
    if (this.openWashPopoverId !== null) {
      const wIdx = washes.findIndex((w) => w.id === this.openWashPopoverId);
      const pill = this.gridEl.querySelector<HTMLElement>(
        `.om-wash-pill[data-wash-id="${this.openWashPopoverId}"]`
      );
      if (wIdx >= 0 && pill) {
        this.renderWashPopover(washes[wIdx], wIdx, pill, level, washes.length);
      }
    } else if (this.openInkPopoverDropId !== null) {
      const d = drops.find((x) => x.id === this.openInkPopoverDropId);
      const row = this.gridEl.querySelector<HTMLElement>(
        `[data-drop-row="${this.openInkPopoverDropId}"] .om-swatch-btn`
      );
      if (d && row) {
        this.renderInkPopover(d, row, level, program);
      }
    }

    requestAnimationFrame(() => {
      this.clampScrollBounds();
      this.updateScrollAffordances();
    });
  }

  /**
   * Measure every turn column's content-space X coordinates relative to `scrollWrapEl`
   * so snapping remains 100% exact even with sticky playhead and edge auto-scroll.
   */
  private measureTurnColumnsInContentSpace(washCount: number): TurnColumnMetric[] {
    const wrapRect = this.scrollWrapEl.getBoundingClientRect();
    const scrollLeft = this.scrollWrapEl.scrollLeft;
    const metrics: TurnColumnMetric[] = [];
    for (let t = 0; t <= washCount; t++) {
      const el =
        this.gridEl.querySelector<HTMLElement>(`.om-slot-cell[data-turn-col="${t}"]`) ??
        this.gridEl.querySelector<HTMLElement>(`.om-turn-head[data-turn-col="${t}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const left = r.left - wrapRect.left + scrollLeft;
      const right = r.right - wrapRect.left + scrollLeft;
      metrics.push({ turn: t, left, right, center: (left + right) / 2 });
    }
    return metrics;
  }

  /**
   * Measure every wash gate column's content-space X coordinates relative to `scrollWrapEl`
   * so dragging a wash bar past a neighbour's centre slides that neighbour aside cleanly.
   */
  private measureWashGatesInContentSpace(washCount: number): WashGateMetric[] {
    const wrapRect = this.scrollWrapEl.getBoundingClientRect();
    const scrollLeft = this.scrollWrapEl.scrollLeft;
    const metrics: WashGateMetric[] = [];
    for (let w = 0; w < washCount; w++) {
      const wh = this.gridEl.querySelector<HTMLElement>(`.om-wash-head[data-wash-col="${w}"]`);
      if (!wh) continue;
      const r = wh.getBoundingClientRect();
      const left = r.left - wrapRect.left + scrollLeft;
      const right = r.right - wrapRect.left + scrollLeft;
      metrics.push({ index: w, left, right, center: (left + right) / 2 });
    }
    return metrics;
  }

  /**
   * Start a smooth rAF edge auto-scroll loop while dragging horizontally.
   */
  private createEdgeAutoScroller(onScrolled: () => void): {
    updatePointer: (clientX: number) => void;
    stop: () => void;
  } {
    let rafHandle: number | null = null;
    let currentClientX = 0;
    let active = false;
    const EDGE_ZONE_PX = 38;
    const MAX_SPEED_PX = 8;

    const tick = () => {
      rafHandle = null;
      if (!active) return;
      const wrap = this.scrollWrapEl;
      const maxX = Math.max(0, wrap.scrollWidth - wrap.clientWidth);
      if (maxX > 1) {
        const wrapRect = wrap.getBoundingClientRect();
        const labelW = this.getStickyLabelWidth();
        const leftZoneEdge = wrapRect.left + labelW + EDGE_ZONE_PX;
        const rightZoneEdge = wrapRect.right - EDGE_ZONE_PX;

        let step = 0;
        if (currentClientX > rightZoneEdge && wrap.scrollLeft < maxX) {
          const frac = Math.min(1, (currentClientX - rightZoneEdge) / EDGE_ZONE_PX);
          step = Math.max(1.5, frac * MAX_SPEED_PX);
        } else if (currentClientX < leftZoneEdge && wrap.scrollLeft > 0) {
          const frac = Math.min(1, (leftZoneEdge - currentClientX) / EDGE_ZONE_PX);
          step = -Math.max(1.5, frac * MAX_SPEED_PX);
        }

        if (step !== 0) {
          const prev = wrap.scrollLeft;
          wrap.scrollLeft = Math.max(0, Math.min(maxX, prev + step));
          if (wrap.scrollLeft !== prev) {
            this.updateScrollAffordances();
            onScrolled();
          }
        }
      }
      rafHandle = requestAnimationFrame(tick);
    };

    return {
      updatePointer: (clientX: number) => {
        currentClientX = clientX;
        if (!active) {
          active = true;
          rafHandle = requestAnimationFrame(tick);
        }
      },
      stop: () => {
        active = false;
        if (rafHandle !== null) {
          cancelAnimationFrame(rafHandle);
          rafHandle = null;
        }
      },
    };
  }

  /**
   * Horizontal pill drag with directional intent lock (vertical swipe scrolls rows cleanly!),
   * scroll-space snapping, and edge auto-scroll to reach off-screen turns in one gesture.
   */
  private attachTokenDrag(token: HTMLElement, drop: ProgramDrop, washCount: number): void {
    const DRAG_THRESHOLD_PX = 6;

    token.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (ev.pointerType === 'mouse') {
        ev.preventDefault();
      }
      ev.stopPropagation();
      this.closePopovers();

      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const startY = ev.clientY;
      const startScrollLeft = this.scrollWrapEl.scrollLeft;
      const originTurn = drop.turn;
      let targetTurn = originTurn;
      let lastClientX = startX;
      let mode: 'pending' | 'dragging' | 'scrolling' = 'pending';

      const turnCols = this.measureTurnColumnsInContentSpace(washCount);
      const originCol = turnCols.find((c) => c.turn === originTurn);
      const minCenter = turnCols[0]?.center ?? 0;
      const maxCenter = turnCols[turnCols.length - 1]?.center ?? 0;

      const highlightTargetCol = (t: number | null) => {
        this.gridEl.querySelectorAll('.om-slot-cell.is-drop-target').forEach((el) => {
          el.classList.remove('is-drop-target');
        });
        if (t !== null) {
          const targetSlot = this.gridEl.querySelector<HTMLElement>(
            `.om-slot-cell[data-drop-id="${drop.id}"][data-turn-col="${t}"]`
          );
          targetSlot?.classList.add('is-drop-target');
        }
      };

      const resolveTurnFromClientX = (clientX: number): number => {
        if (turnCols.length === 0) return originTurn;
        const wrapRect = this.scrollWrapEl.getBoundingClientRect();
        const contentX = clientX - wrapRect.left + this.scrollWrapEl.scrollLeft;
        let best = originTurn;
        let bestDist = Infinity;
        for (const col of turnCols) {
          const d = Math.abs(contentX - col.center);
          if (d < bestDist) {
            bestDist = d;
            best = col.turn;
          }
        }
        return best;
      };

      const applyDragFrame = () => {
        const scrollDelta = this.scrollWrapEl.scrollLeft - startScrollLeft;
        const dx = lastClientX - startX + scrollDelta;

        if (washCount === 0) {
          const damped = Math.max(-16, Math.min(16, dx * 0.28));
          token.style.transform = `translate3d(${damped}px, 0, 0) scale(1.08)`;
          return;
        }

        const originCenter = originCol?.center ?? 0;
        const minDx = minCenter - originCenter - 8;
        const maxDx = maxCenter - originCenter + 8;
        const clampedDx = Math.max(minDx, Math.min(maxDx, dx));
        token.style.transform = `translate3d(${clampedDx}px, 0, 0) scale(1.08)`;

        const nextTurn = resolveTurnFromClientX(lastClientX);
        highlightTargetCol(nextTurn);

        if (nextTurn !== targetTurn) {
          targetTurn = nextTurn;
          this.callbacks.onDragTurnPreview(drop.id, targetTurn);
        }
      };

      const autoScroller = this.createEdgeAutoScroller(() => {
        if (mode === 'dragging') applyDragFrame();
      });

      const onMove = (moveEv: PointerEvent) => {
        if (moveEv.pointerId !== pointerId) return;
        if (mode === 'scrolling') return;

        lastClientX = moveEv.clientX;
        const rawDx = moveEv.clientX - startX;
        const rawDy = moveEv.clientY - startY;

        if (mode === 'pending') {
          if (Math.abs(rawDy) >= DRAG_THRESHOLD_PX && Math.abs(rawDy) > Math.abs(rawDx) * 1.15) {
            // Vertical intent: yield completely to vertical row scrolling!
            mode = 'scrolling';
            return;
          }
          if (Math.abs(rawDx) >= DRAG_THRESHOLD_PX && Math.abs(rawDx) >= Math.abs(rawDy)) {
            mode = 'dragging';
            this.isDraggingHorizontal = true;
            token.classList.add('is-dragging');
            try {
              token.setPointerCapture(pointerId);
            } catch {
              // Synthetic test events may omit active pointer capture
            }
            this.callbacks.onDragTurnStart(drop.id);
          } else {
            return;
          }
        }

        moveEv.preventDefault();
        autoScroller.updatePointer(moveEv.clientX);
        applyDragFrame();
      };

      const finish = (endEv: PointerEvent, canceled: boolean) => {
        if (endEv.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        autoScroller.stop();

        token.classList.remove('is-dragging');
        token.style.transform = '';
        highlightTargetCol(null);

        if (mode === 'dragging') {
          this.isDraggingHorizontal = false;
          const finalTurn = canceled ? originTurn : targetTurn;
          this.callbacks.onDragTurnCommit(drop.id, originTurn, finalTurn);
        } else if (mode === 'pending' && !canceled) {
          // Clean tap on pill visibly toggles selection
          const wasSelected = this.lastParams?.selectedDropId === drop.id;
          this.callbacks.onSelectDrop(wasSelected ? null : drop.id);
        }
      };

      const onUp = (upEv: PointerEvent) => finish(upEv, false);
      const onCancel = (cancelEv: PointerEvent) => finish(cancelEv, true);

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
  }

  /**
   * Draggable & Swappable Solvent Bar (§7):
   * - Dragging past a neighbour wash bar's centre SWAPS their order: the neighbour bar smoothly
   *   slides aside into the vacated slot, drops keep their exact turns, board re-simulates live,
   *   and playhead turn stays unchanged.
   * - Dragging only across an adjacent turn column (without crossing a neighbour bar) regroups
   *   drops in that turn relative to this wash.
   * - Short tap opens the wash edit/swap/delete popover.
   */
  private attachWashBarDrag(
    handleEl: HTMLElement,
    wash: ProgramWash,
    washIndex: number,
    totalWashes: number,
    level: LevelDef,
    isHeaderPill: boolean
  ): void {
    const DRAG_THRESHOLD_PX = 6;

    handleEl.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      if (ev.pointerType === 'mouse') {
        ev.preventDefault();
      }
      ev.stopPropagation();

      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const startY = ev.clientY;
      let lastClientX = startX;
      let mode: 'pending' | 'dragging' | 'scrolling' = 'pending';
      let currentDelta: -1 | 0 | 1 = 0;
      let currentSwapTarget: number = washIndex;

      const turnCols = this.measureTurnColumnsInContentSpace(totalWashes);
      const gateMetrics = this.measureWashGatesInContentSpace(totalWashes);
      const leftCol = turnCols.find((c) => c.turn === washIndex);
      const rightCol = turnCols.find((c) => c.turn === washIndex + 1);
      const thisGate = gateMetrics.find((g) => g.index === washIndex);
      const gateCenterContentX = thisGate
        ? thisGate.center
        : leftCol && rightCol
          ? (leftCol.right + rightCol.left) / 2
          : 0;

      const firstColLeft = turnCols[0]?.left ?? gateCenterContentX - 40;
      const lastColRight = turnCols[turnCols.length - 1]?.right ?? gateCenterContentX + 40;
      const leftSnapThreshold = leftCol ? leftCol.center : gateCenterContentX - 18;
      const rightSnapThreshold = rightCol ? rightCol.center : gateCenterContentX + 18;

      const clearSweepHighlight = () => {
        this.gridEl.querySelectorAll('.is-wash-sweep-target').forEach((el) => {
          el.classList.remove('is-wash-sweep-target', 'sweep-right', 'sweep-left');
        });
      };

      const setSweepHighlight = (delta: -1 | 0 | 1) => {
        clearSweepHighlight();
        if (delta !== 0) {
          const sweptTurn = delta === 1 ? washIndex + 1 : washIndex;
          const dirClass = delta === 1 ? 'sweep-left' : 'sweep-right';
          this.gridEl
            .querySelectorAll(`[data-turn-col="${sweptTurn}"]`)
            .forEach((el) => el.classList.add('is-wash-sweep-target', dirClass));
        }
      };

      const applyNeighbourSlideTransforms = (targetIndex: number) => {
        for (let k = 0; k < totalWashes; k++) {
          if (k === washIndex) continue;
          let shiftPx = 0;
          if (targetIndex > washIndex && k > washIndex && k <= targetIndex) {
            const fromG = gateMetrics[k];
            const toG = gateMetrics[k - 1];
            if (fromG && toG) shiftPx = toG.center - fromG.center;
          } else if (targetIndex < washIndex && k >= targetIndex && k < washIndex) {
            const fromG = gateMetrics[k];
            const toG = gateMetrics[k + 1];
            if (fromG && toG) shiftPx = toG.center - fromG.center;
          }
          const els = this.gridEl.querySelectorAll<HTMLElement>(`[data-wash-col="${k}"]`);
          els.forEach((el) => {
            if (shiftPx !== 0) {
              el.style.transform = `translate3d(${Math.round(shiftPx)}px, 0, 0)`;
              el.classList.add('is-swap-shifted');
            } else {
              el.style.transform = '';
              el.classList.remove('is-swap-shifted');
            }
          });
        }
      };

      const clearNeighbourSlideTransforms = () => {
        this.gridEl.querySelectorAll<HTMLElement>('[data-wash-col]').forEach((el) => {
          el.style.transform = '';
          el.classList.remove('is-swap-shifted');
        });
      };

      const resolveSwapTarget = (pointerContentX: number): number => {
        if (totalWashes <= 1) return washIndex;
        let target = washIndex;
        if (pointerContentX > gateCenterContentX) {
          for (let j = washIndex + 1; j < gateMetrics.length; j++) {
            if (pointerContentX >= gateMetrics[j].center) {
              target = j;
            }
          }
        } else if (pointerContentX < gateCenterContentX) {
          for (let j = washIndex - 1; j >= 0; j--) {
            if (pointerContentX <= gateMetrics[j].center) {
              target = j;
            }
          }
        }
        return target;
      };

      const applyWashDragFrame = () => {
        const wrapRect = this.scrollWrapEl.getBoundingClientRect();
        const labelW = this.getStickyLabelWidth();
        const pointerContentX = lastClientX - wrapRect.left + this.scrollWrapEl.scrollLeft;

        // Free to drag across all wash bars within timeline bounds
        const visualContentX = Math.max(
          firstColLeft + 4,
          Math.min(lastColRight - 4, pointerContentX)
        );
        const viewportX = visualContentX - this.scrollWrapEl.scrollLeft;
        const clampedViewportX = Math.max(labelW + 2, Math.min(wrapRect.width - 4, viewportX));
        this.dragGhostEl.style.left = `${clampedViewportX}px`;

        const nextSwapTarget = resolveSwapTarget(pointerContentX);
        if (nextSwapTarget !== washIndex) {
          // SWAP MODE: neighbour slides aside; drops keep their turns!
          clearSweepHighlight();
          applyNeighbourSlideTransforms(nextSwapTarget);
          currentDelta = 0;
          if (nextSwapTarget !== currentSwapTarget) {
            currentSwapTarget = nextSwapTarget;
            this.callbacks.onDragWashSwapPreview(washIndex, currentSwapTarget);
          }
          return;
        }

        // Between neighbour bars -> reset slides and evaluate single-turn regroup delta
        if (currentSwapTarget !== washIndex) {
          currentSwapTarget = washIndex;
          clearNeighbourSlideTransforms();
          this.callbacks.onDragWashSwapPreview(washIndex, washIndex);
        }

        let nextDelta: -1 | 0 | 1 = 0;
        if (pointerContentX < leftSnapThreshold) {
          nextDelta = -1;
        } else if (pointerContentX > rightSnapThreshold) {
          nextDelta = 1;
        }

        setSweepHighlight(nextDelta);

        if (nextDelta !== currentDelta) {
          currentDelta = nextDelta;
          this.callbacks.onDragWashPreview(washIndex, currentDelta);
        }
      };

      const autoScroller = this.createEdgeAutoScroller(() => {
        if (mode === 'dragging') applyWashDragFrame();
      });

      const onMove = (moveEv: PointerEvent) => {
        if (moveEv.pointerId !== pointerId) return;
        if (mode === 'scrolling') return;

        lastClientX = moveEv.clientX;
        const rawDx = moveEv.clientX - startX;
        const rawDy = moveEv.clientY - startY;

        if (mode === 'pending') {
          if (Math.abs(rawDy) >= DRAG_THRESHOLD_PX && Math.abs(rawDy) > Math.abs(rawDx) * 1.15) {
            mode = 'scrolling';
            return;
          }
          if (Math.abs(rawDx) >= DRAG_THRESHOLD_PX && Math.abs(rawDx) >= Math.abs(rawDy)) {
            mode = 'dragging';
            this.closePopovers();
            this.isDraggingHorizontal = true;
            this.gridEl
              .querySelectorAll(`[data-wash-col="${washIndex}"]`)
              .forEach((el) => el.classList.add('is-dragging-wash'));

            const sChar = wash.solvent === 'water' ? 'W' : 'E';
            this.dragGhostEl.className = `om-wash-drag-ghost is-${wash.solvent}`;
            this.dragGhostEl.innerHTML = `<span class="om-wash-drag-pill">${sChar}${DIR_META[wash.dir].arrow}</span>`;
            this.dragGhostEl.classList.remove('hidden');

            try {
              handleEl.setPointerCapture(pointerId);
            } catch {
              // Synthetic events may omit capture
            }
            this.callbacks.onDragWashStart(washIndex);
          } else {
            return;
          }
        }

        moveEv.preventDefault();
        autoScroller.updatePointer(moveEv.clientX);
        applyWashDragFrame();
      };

      const finish = (endEv: PointerEvent, canceled: boolean) => {
        if (endEv.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);
        autoScroller.stop();

        this.dragGhostEl.classList.add('hidden');
        this.gridEl.querySelectorAll('.is-dragging-wash').forEach((el) => {
          el.classList.remove('is-dragging-wash');
        });
        clearSweepHighlight();
        clearNeighbourSlideTransforms();

        if (mode === 'dragging') {
          this.isDraggingHorizontal = false;
          if (!canceled && currentSwapTarget !== washIndex) {
            this.callbacks.onDragWashSwapCommit(washIndex, currentSwapTarget);
          } else {
            const finalDelta: -1 | 0 | 1 = canceled ? 0 : currentDelta;
            this.callbacks.onDragWashCommit(washIndex, finalDelta);
          }
        } else if (mode === 'pending' && !canceled) {
          // Short tap on wash pill (or divider) opens the wash edit/swap/delete popover
          const anchor = isHeaderPill
            ? handleEl
            : this.gridEl.querySelector<HTMLElement>(`.om-wash-pill[data-wash-id="${wash.id}"]`) ??
              handleEl;
          this.toggleWashPopover(wash, washIndex, anchor, level, totalWashes);
        }
      };

      const onUp = (upEv: PointerEvent) => finish(upEv, false);
      const onCancel = (cancelEv: PointerEvent) => finish(cancelEv, true);

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    });
  }

  private toggleWashPopover(
    wash: ProgramWash,
    index: number,
    anchor: HTMLElement,
    level: LevelDef,
    totalWashes: number
  ): void {
    if (this.openWashPopoverId === wash.id) {
      this.closePopovers();
      return;
    }
    this.openInkPopoverDropId = null;
    this.openWashPopoverId = wash.id;
    this.renderWashPopover(wash, index, anchor, level, totalWashes);
  }

  private renderWashPopover(
    wash: ProgramWash,
    index: number,
    anchor: HTMLElement,
    level: LevelDef,
    totalWashes: number
  ): void {
    this.popoverEl.innerHTML = '';
    this.popoverEl.classList.remove('hidden');

    const title = document.createElement('span');
    title.className = 'om-pop-title';
    title.textContent = `Wash ${index + 1}`;
    this.popoverEl.appendChild(title);

    if (level.solvents.length > 1) {
      const solvGroup = document.createElement('div');
      solvGroup.className = 'om-pop-group';
      for (const solv of level.solvents) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `om-pop-btn${solv === wash.solvent ? ' active' : ''}`;
        b.textContent = SOLVENT_META[solv].name;
        b.addEventListener('click', () => {
          this.callbacks.onUpdateWash(wash.id, { solvent: solv });
        });
        solvGroup.appendChild(b);
      }
      this.popoverEl.appendChild(solvGroup);
    }

    if (level.directions.length > 1) {
      const dirGroup = document.createElement('div');
      dirGroup.className = 'om-pop-group';
      for (const dir of ['W', 'N', 'S', 'E'] as Direction[]) {
        if (!level.directions.includes(dir)) continue;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `om-pop-btn${dir === wash.dir ? ' active' : ''}`;
        b.textContent = DIR_META[dir].arrow;
        b.title = DIR_META[dir].label;
        b.addEventListener('click', () => {
          this.callbacks.onUpdateWash(wash.id, { dir });
        });
        dirGroup.appendChild(b);
      }
      this.popoverEl.appendChild(dirGroup);
    }

    if (totalWashes > 1) {
      const orderGroup = document.createElement('div');
      orderGroup.className = 'om-pop-group';
      const leftBtn = document.createElement('button');
      leftBtn.type = 'button';
      leftBtn.className = 'om-pop-btn';
      leftBtn.textContent = '‹';
      leftBtn.title = 'Swap earlier';
      leftBtn.disabled = index === 0;
      leftBtn.addEventListener('click', () => {
        this.callbacks.onSwapWashes(index - 1, index);
      });

      const rightBtn = document.createElement('button');
      rightBtn.type = 'button';
      rightBtn.className = 'om-pop-btn';
      rightBtn.textContent = '›';
      rightBtn.title = 'Swap later';
      rightBtn.disabled = index === totalWashes - 1;
      rightBtn.addEventListener('click', () => {
        this.callbacks.onSwapWashes(index, index + 1);
      });

      orderGroup.appendChild(leftBtn);
      orderGroup.appendChild(rightBtn);
      this.popoverEl.appendChild(orderGroup);
    }

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'om-pop-btn om-pop-danger';
    delBtn.textContent = '✕';
    delBtn.title = 'Remove wash';
    delBtn.setAttribute('aria-label', 'Remove wash');
    delBtn.addEventListener('click', () => {
      this.closePopovers();
      this.callbacks.onDeleteWash(wash.id);
    });
    this.popoverEl.appendChild(delBtn);

    this.positionPopoverAbove(anchor);
  }

  private toggleInkPopover(
    drop: ProgramDrop,
    anchor: HTMLElement,
    level: LevelDef,
    program: ProgramState
  ): void {
    if (this.openInkPopoverDropId === drop.id) {
      this.closePopovers();
      return;
    }
    this.openWashPopoverId = null;
    this.openInkPopoverDropId = drop.id;
    this.renderInkPopover(drop, anchor, level, program);
  }

  private renderInkPopover(
    drop: ProgramDrop,
    anchor: HTMLElement,
    level: LevelDef,
    program: ProgramState
  ): void {
    this.popoverEl.innerHTML = '';
    this.popoverEl.classList.remove('hidden');

    const title = document.createElement('span');
    title.className = 'om-pop-title';
    title.textContent = `${formatCoord(drop.x, drop.y)}`;
    this.popoverEl.appendChild(title);

    const showLetters = Boolean(this.lastParams?.showLetterLabels);
    const group = document.createElement('div');
    group.className = 'om-pop-group';
    for (const inkId of level.inks) {
      const meta = INK_META[inkId];
      const check =
        inkId === drop.ink ? { changed: false, rejectedReason: undefined } : changeDropInk(program, drop.id, inkId, level);
      const blocked = inkId !== drop.ink && !check.changed;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `om-pop-btn${inkId === drop.ink ? ' active' : ''}`;
      b.disabled = blocked;
      b.title = blocked ? (check.rejectedReason ?? `${meta.name} conflicts here`) : meta.name;
      const recipeText = meta.pigments
        .map((p) => (showLetters ? p : PIGMENT_META[p].symbol))
        .join('');
      b.innerHTML = `<span class="om-pop-swatch" style="background:${meta.swatchColor}"></span><span>${meta.name}</span><span class="om-pop-recipe">${recipeText}</span>`;
      b.addEventListener('click', () => {
        this.closePopovers();
        this.callbacks.onChangeDropInk(drop.id, inkId);
      });
      group.appendChild(b);
    }
    this.popoverEl.appendChild(group);

    this.positionPopoverAbove(anchor);
  }

  private positionPopoverAbove(anchor: HTMLElement): void {
    const hostRect = this.host.getBoundingClientRect();
    const anchorRect = anchor.getBoundingClientRect();
    const center = anchorRect.left - hostRect.left + anchorRect.width / 2;
    this.popoverEl.style.left = `${Math.max(8, center)}px`;
    this.popoverEl.style.transform = 'translateX(-50%)';

    requestAnimationFrame(() => {
      const popRect = this.popoverEl.getBoundingClientRect();
      if (popRect.left < hostRect.left + 4) {
        this.popoverEl.style.left = '4px';
        this.popoverEl.style.transform = 'none';
      } else if (popRect.right > hostRect.right - 4) {
        this.popoverEl.style.left = 'auto';
        this.popoverEl.style.right = '4px';
        this.popoverEl.style.transform = 'none';
      } else {
        this.popoverEl.style.right = 'auto';
      }
    });
  }
}
