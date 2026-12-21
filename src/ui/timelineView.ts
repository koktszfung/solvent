import {
  DIR_META,
  Direction,
  INK_META,
  InkId,
  LevelDef,
  SOLVENT_META,
  SolventId,
  formatCoord,
} from '../engine/types';
import { ProgramDrop, ProgramState, ProgramWash, hasSameInkAtCell } from '../engine/timeline';

export interface TimelineViewCallbacks {
  onSelectDrop: (dropId: number | null) => void;
  onDeleteDrop: (dropId: number) => void;
  onChangeDropInk: (dropId: number, newInk: InkId) => void;
  onDragTurnStart: (dropId: number) => void;
  onDragTurnPreview: (dropId: number, targetTurn: number) => void;
  onDragTurnCommit: (dropId: number, originalTurn: number, targetTurn: number) => void;
  onClickTurnSlot: (dropId: number, targetTurn: number) => void;
  onInspectTurn: (turn: number | null) => void;
  onUpdateWash: (washId: number, patch: { solvent?: SolventId; dir?: Direction }) => void;
  onSwapWashes: (indexA: number, indexB: number) => void;
  onDeleteWash: (washId: number) => void;
}

export interface TimelineRenderParams {
  program: ProgramState;
  level: LevelDef;
  selectedDropId: number | null;
  /** null = viewing live end of programme; 0..washes.length-1 = inspecting an earlier turn */
  inspectTurn: number | null;
  disabled: boolean;
}

/**
 * Opus Magnum-style Programme Timeline:
 * - X axis = Time: Turn columns (T1, T2, ...) separated by vertical solvent Wash gates (W→, E↓).
 * - Y axis = Ink drops: one row per drop, uniquely identified by (ink, cell).
 * - Drag any drop token horizontally across wash gates to change which turn it enters
 *   (board re-simulates live as it crosses each boundary!).
 * - Tap a row to select that drop (highlighting its cell & pigment trails on the paper).
 * - Tap a wash gate pill to edit its solvent/direction, swap order, or delete it (floating popover).
 * - Tap a turn header to inspect that intermediate turn (or return to Live).
 */
export class OpusTimelineView {
  private readonly host: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly popoverEl: HTMLElement;
  private readonly callbacks: TimelineViewCallbacks;

  private openWashPopoverId: number | null = null;
  private openInkPopoverDropId: number | null = null;
  private lastParams: TimelineRenderParams | null = null;
  private isDraggingToken = false;

  constructor(host: HTMLElement, callbacks: TimelineViewCallbacks) {
    this.host = host;
    this.callbacks = callbacks;

    this.host.innerHTML = `
      <div class="om-scroll-wrap" id="om-scroll-wrap">
        <div class="om-grid" id="om-grid" role="grid" aria-label="Programme timeline"></div>
      </div>
      <div class="om-popover hidden" id="om-popover" role="dialog" aria-label="Timeline edit popover"></div>
    `;

    this.gridEl = this.host.querySelector<HTMLElement>('#om-grid')!;
    this.popoverEl = this.host.querySelector<HTMLElement>('#om-popover')!;

    this.host.addEventListener('contextmenu', (ev) => ev.preventDefault());

    document.addEventListener('pointerdown', (ev) => {
      if (this.popoverEl.classList.contains('hidden')) return;
      const target = ev.target as Node;
      if (!this.popoverEl.contains(target) && !this.host.contains(target)) {
        this.closePopovers();
      }
    });
  }

  public closePopovers(): void {
    if (this.openWashPopoverId !== null || this.openInkPopoverDropId !== null) {
      this.openWashPopoverId = null;
      this.openInkPopoverDropId = null;
      this.popoverEl.classList.add('hidden');
      this.popoverEl.innerHTML = '';
    }
  }

  public render(params: TimelineRenderParams): void {
    this.lastParams = params;
    // Don't tear down DOM mid-horizontal-drag!
    if (this.isDraggingToken) return;

    const { program, level, selectedDropId, inspectTurn, disabled } = params;
    const washes = program.washes;
    const drops = program.drops;
    const turnCount = washes.length + 1;
    const activeTurn = inspectTurn ?? washes.length;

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

    this.gridEl.innerHTML = '';

    // Empty state: serene 1-turn preview track
    if (drops.length === 0 && washes.length === 0) {
      this.gridEl.className = 'om-grid is-empty';
      this.gridEl.style.gridTemplateColumns = '';
      this.gridEl.innerHTML = `
        <div class="om-empty-state">
          <span class="om-empty-badge">T1</span>
          <span class="om-empty-copy">Tap paper to drop ink · drag across washes to shift timing</span>
        </div>
      `;
      return;
    }

    this.gridEl.className = 'om-grid';

    // Build CSS Grid column template:
    // [Row Label] [T0] ([W0] [T1] [W1] [T2] ...)
    const colTracks: string[] = ['var(--om-label-col)'];
    for (let t = 0; t < turnCount; t++) {
      colTracks.push('minmax(var(--om-turn-min), 1fr)');
      if (t < washes.length) {
        colTracks.push('var(--om-wash-col)');
      }
    }
    this.gridEl.style.gridTemplateColumns = colTracks.join(' ');

    // ------------------------------------------------------------------------
    // HEADER ROW: Drops label + Turn headers (T1..Tn) + Wash gate pills (W→, E↓)
    // ------------------------------------------------------------------------
    const cornerHead = document.createElement('div');
    cornerHead.className = 'om-cell om-corner-head';
    if (inspectTurn !== null) {
      cornerHead.innerHTML = `<button type="button" class="om-live-btn" title="Return to live end of programme">▶ Live</button>`;
      cornerHead.querySelector('button')!.addEventListener('click', () => {
        this.closePopovers();
        this.callbacks.onInspectTurn(null);
      });
    } else {
      cornerHead.innerHTML = `<span class="om-head-label">Drops</span>`;
    }
    this.gridEl.appendChild(cornerHead);

    for (let t = 0; t < turnCount; t++) {
      const isFinalTurn = t === washes.length;
      const isActiveTurn = t === activeTurn;
      const isFutureTurn = t > activeTurn;

      const th = document.createElement('button');
      th.type = 'button';
      th.className = `om-cell om-turn-head${isActiveTurn ? ' is-active' : ''}${
        isFutureTurn ? ' is-future' : ''
      }${isFinalTurn && inspectTurn === null ? ' is-live' : ''}`;
      th.dataset.turnCol = String(t);
      th.textContent = `T${t + 1}`;
      th.title = isFinalTurn
        ? `Turn ${t + 1} (Live end of programme)`
        : `Tap to inspect Turn ${t + 1} (before wash ${t + 1})`;
      th.disabled = disabled;
      th.addEventListener('click', () => {
        this.closePopovers();
        if (isFinalTurn || inspectTurn === t) {
          this.callbacks.onInspectTurn(null);
        } else {
          this.callbacks.onInspectTurn(t);
        }
      });
      this.gridEl.appendChild(th);

      if (t < washes.length) {
        const w = washes[t];
        const wCell = document.createElement('div');
        wCell.className = `om-cell om-wash-head is-${w.solvent}${
          t >= activeTurn ? ' is-future' : ''
        }`;
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `om-wash-pill is-${w.solvent}${
          this.openWashPopoverId === w.id ? ' is-open' : ''
        }`;
        pill.dataset.washId = String(w.id);
        const sChar = w.solvent === 'water' ? 'W' : 'E';
        pill.textContent = `${sChar}${DIR_META[w.dir].arrow}`;
        pill.title = `Wash ${t + 1}: ${SOLVENT_META[w.solvent].name} ${DIR_META[w.dir].arrow} (tap to edit or remove)`;
        pill.disabled = disabled;
        pill.addEventListener('click', (ev) => {
          ev.stopPropagation();
          this.toggleWashPopover(w, t, pill, level, washes.length);
        });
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

      // Sticky left row label
      const labelCell = document.createElement('div');
      labelCell.className = `om-cell om-row-label${isSelected ? ' is-selected' : ''}${
        isFutureDrop ? ' is-future' : ''
      }`;
      labelCell.dataset.dropRow = String(drop.id);

      const swatchBtn = document.createElement('button');
      swatchBtn.type = 'button';
      swatchBtn.className = 'om-swatch-btn';
      swatchBtn.style.background = inkMeta.swatchColor;
      swatchBtn.title =
        level.inks.length > 1
          ? `${inkMeta.name} — tap swatch to swap ink`
          : `${inkMeta.name}`;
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
      nameBtn.innerHTML = `<span class="om-row-ink">${inkMeta.shortName}</span><span class="om-row-coord">${coord}</span>`;
      nameBtn.title = `${inkMeta.name} at ${coord} (Turn ${drop.turn + 1}) — tap to select & drag on paper`;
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

      // Turn slots + vertical wash gate dividers for this drop row
      for (let t = 0; t < turnCount; t++) {
        const slotCell = document.createElement('div');
        slotCell.className = `om-cell om-slot-cell${isSelected ? ' is-selected-row' : ''}${
          t === drop.turn ? ' has-token' : ''
        }${t > activeTurn ? ' is-future' : ''}`;
        slotCell.dataset.turnCol = String(t);
        slotCell.dataset.dropId = String(drop.id);

        if (t === drop.turn) {
          const token = document.createElement('div');
          token.className = `om-drop-token${isSelected ? ' is-selected' : ''}`;
          token.dataset.dropToken = String(drop.id);
          token.dataset.turn = String(t);
          token.style.setProperty('--drop-color', inkMeta.swatchColor);
          token.setAttribute('role', 'button');
          token.setAttribute(
            'aria-label',
            `${inkMeta.name} ${coord} in Turn ${t + 1}. Drag horizontally across washes to change timing.`
          );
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
          }${t >= activeTurn ? ' is-future' : ''}`;
          divider.setAttribute('aria-hidden', 'true');
          this.gridEl.appendChild(divider);
        }
      }
    }

    // Re-anchor open popover if still valid
    if (this.openWashPopoverId !== null) {
      const wIdx = washes.findIndex((w) => w.id === this.openWashPopoverId);
      const pill = this.gridEl.querySelector<HTMLElement>(
        `[data-wash-id="${this.openWashPopoverId}"]`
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
  }

  private attachTokenDrag(token: HTMLElement, drop: ProgramDrop, washCount: number): void {
    const DRAG_THRESHOLD_PX = 6;

    token.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      ev.preventDefault();
      ev.stopPropagation();
      this.closePopovers();

      const pointerId = ev.pointerId;
      const startX = ev.clientX;
      const originTurn = drop.turn;
      let targetTurn = originTurn;
      let dragging = false;

      // Measure turn column X centers once at drag start
      const turnRects: Array<{ turn: number; left: number; right: number; center: number }> = [];
      for (let t = 0; t <= washCount; t++) {
        const slot = this.gridEl.querySelector<HTMLElement>(
          `.om-slot-cell[data-drop-id="${drop.id}"][data-turn-col="${t}"]`
        );
        if (slot) {
          const r = slot.getBoundingClientRect();
          turnRects.push({
            turn: t,
            left: r.left,
            right: r.right,
            center: (r.left + r.right) / 2,
          });
        }
      }
      const originRect = turnRects.find((r) => r.turn === originTurn);
      const minCenter = turnRects[0]?.center ?? startX;
      const maxCenter = turnRects[turnRects.length - 1]?.center ?? startX;

      try {
        token.setPointerCapture(pointerId);
      } catch {
        // Synthetic test events may not have an active pointer to capture
      }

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

      const resolveTurnFromX = (clientX: number): number => {
        if (turnRects.length === 0) return originTurn;
        let best = originTurn;
        let bestDist = Infinity;
        for (const tr of turnRects) {
          const d = Math.abs(clientX - tr.center);
          if (d < bestDist) {
            bestDist = d;
            best = tr.turn;
          }
        }
        return best;
      };

      const onMove = (moveEv: PointerEvent) => {
        if (moveEv.pointerId !== pointerId) return;
        const dx = moveEv.clientX - startX;

        if (!dragging && Math.abs(dx) >= DRAG_THRESHOLD_PX) {
          dragging = true;
          this.isDraggingToken = true;
          token.classList.add('is-dragging');
          this.callbacks.onDragTurnStart(drop.id);
        }

        if (!dragging) return;

        // Smooth X follow with gentle elastic resistance if only 1 turn exists
        if (washCount === 0) {
          const damped = Math.max(-16, Math.min(16, dx * 0.28));
          token.style.transform = `translate3d(${damped}px, 0, 0) scale(1.08)`;
          return;
        }

        const originCenter = originRect?.center ?? startX;
        const minDx = minCenter - originCenter - 8;
        const maxDx = maxCenter - originCenter + 8;
        const clampedDx = Math.max(minDx, Math.min(maxDx, dx));
        token.style.transform = `translate3d(${clampedDx}px, 0, 0) scale(1.08)`;

        const nextTurn = resolveTurnFromX(moveEv.clientX);
        highlightTargetCol(nextTurn);

        if (nextTurn !== targetTurn) {
          targetTurn = nextTurn;
          this.callbacks.onDragTurnPreview(drop.id, targetTurn);
        }
      };

      const finish = (endEv: PointerEvent, canceled: boolean) => {
        if (endEv.pointerId !== pointerId) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onCancel);

        token.classList.remove('is-dragging');
        token.style.transform = '';
        highlightTargetCol(null);

        if (dragging) {
          this.isDraggingToken = false;
          const finalTurn = canceled ? originTurn : targetTurn;
          this.callbacks.onDragTurnCommit(drop.id, originTurn, finalTurn);
        } else if (!canceled) {
          // Tap on token selects (or deselects) this drop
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
        b.textContent = SOLVENT_META[solv].formula;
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
    title.textContent = `Ink at ${formatCoord(drop.x, drop.y)}`;
    this.popoverEl.appendChild(title);

    const group = document.createElement('div');
    group.className = 'om-pop-group';
    for (const inkId of level.inks) {
      const meta = INK_META[inkId];
      const occupied = hasSameInkAtCell(program, inkId, drop.x, drop.y, drop.id);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `om-pop-btn${inkId === drop.ink ? ' active' : ''}`;
      b.disabled = occupied;
      b.title = occupied
        ? `${meta.name} is already placed at ${formatCoord(drop.x, drop.y)}`
        : `Switch to ${meta.name}`;
      b.innerHTML = `<span class="om-pop-swatch" style="background:${meta.swatchColor}"></span>${meta.shortName}`;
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
