import {
  BoardState,
  CellState,
  INK_META,
  InkId,
  PIGMENTS,
  PIGMENT_META,
  Pigment,
  SOLVENT_META,
  WashResult,
} from '../engine/types';
import {
  cellHasAny,
  cellsEqual,
  checkDropLegality,
  emptyCell,
} from '../engine/simulator';
import { ProgramDrop } from '../engine/timeline';
import {
  PlaybackStep,
  RecordedDropBeatStep,
  RecordedWashStep,
  easeOutCubic,
  evaluateDropBeatFrame,
  evaluateWashFrame,
} from '../engine/animation';

export interface ActivePlaybackVisual {
  step: PlaybackStep;
  canonicalU: number;
}

export interface ReplayRibbon {
  pigment: Pigment;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  washIndex: number;
}

export interface FinishPerformanceVisual {
  ribbons: readonly ReplayRibbon[];
  ribbonAlpha: number;
  targetBracketAlpha: number;
  originAlpha: number;
  dryAmount: number;
}

export interface DotRipple {
  x: number;
  y: number;
  color: string;
  startTime: number;
  durationMs: number;
}

export interface BoardDragVisual {
  dropId: number;
  ink: InkId;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  blocked: boolean;
  isGhost?: boolean;
}

export interface BottleDragOverlay {
  ink: InkId;
  targetCell: { x: number; y: number } | null;
  legal: boolean;
}

export interface RenderOptions {
  board: BoardState;
  targetBoard: BoardState;
  /** Current playhead turn index in [0..washes.length] */
  playheadTurn: number;
  hoverCell: { x: number; y: number } | null;
  /** Currently armed one-shot ink bottle (null = default select/inspect mode) */
  armedInk: InkId | null;
  /** Active bottle drag-out from dock onto board */
  bottleDrag?: BottleDragOverlay | null;
  showLetterLabels: boolean;
  animation: ActivePlaybackVisual | null;
  ripples: DotRipple[];
  now: number;
  solvedPulseAt: number | null;
  isSolved: boolean;
  /** ALL drops in the programme (used ONLY for current-turn hairline ring & selected-drop visuals) */
  programDrops: readonly ProgramDrop[];
  /** Currently selected drop ID (illuminated with focus frame + single K/G/V/O badge; ghost if other turn) */
  selectedDropId: number | null;
  /** Present-moment pigment cells owned by the selected drop (at playheadTurn only) */
  selectedSpotCells?: ReadonlyArray<{ x: number; y: number }>;
  /** Single-direction opening-level landing preview (1-1 & 1-2 only; drawn BEHIND glyphs) */
  landingPreview?: WashResult | null;
  /** Finish Replay performance & dried-chromatogram visual parameters */
  finishPerformance?: FinishPerformanceVisual | null;
  /** Active board drop drag state */
  boardDrag?: BoardDragVisual | null;
  /** True when playhead is earlier than the end of the programme (washes still queued ahead) */
  isInspectingEarlierTurn?: boolean;
  /** True while finish playback or mid-drag suppresses final-turn match frames */
  suppressMatchTicks?: boolean;
}

export interface BoardGeometry {
  marginLeft: number;
  marginTop: number;
  marginRight: number;
  marginBottom: number;
  cellSize: number;
  gridX: number;
  gridY: number;
  gridW: number;
  gridH: number;
}

export const TARGET_MISMATCH_FRAME_COLOR = '#685D4E';
export const TARGET_MATCHED_FRAME_COLOR = '#1E7246';

export function computeBoardGeometry(
  cssWidth: number,
  cssHeight: number,
  cols: number,
  rows: number
): BoardGeometry {
  const pad = Math.max(15, Math.min(24, Math.round(Math.min(cssWidth, cssHeight) * 0.048)));
  const availW = cssWidth - pad * 2;
  const availH = cssHeight - pad * 2;
  const cellSize = Math.floor(Math.min(availW / cols, availH / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const gridX = Math.floor((cssWidth - gridW) / 2);
  const gridY = Math.floor((cssHeight - gridH) / 2);
  return {
    marginLeft: gridX,
    marginTop: gridY,
    marginRight: cssWidth - gridX - gridW,
    marginBottom: cssHeight - gridY - gridH,
    cellSize,
    gridX,
    gridY,
    gridW,
    gridH,
  };
}

export function pixelToCell(
  px: number,
  py: number,
  geom: BoardGeometry,
  cols: number,
  rows: number
): { x: number; y: number } | null {
  const gx = Math.floor((px - geom.gridX) / geom.cellSize);
  const gy = Math.floor((py - geom.gridY) / geom.cellSize);
  if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) return null;
  return { x: gx, y: gy };
}

export function cellCenterPx(
  x: number,
  y: number,
  geom: BoardGeometry
): { cx: number; cy: number } {
  return {
    cx: geom.gridX + (x + 0.5) * geom.cellSize,
    cy: geom.gridY + (y + 0.5) * geom.cellSize,
  };
}

/**
 * Fixed B | P | Y horizontal slot X offset inside a cell of width `cellSize`.
 * Slot 0 (left) = Blue, Slot 1 (middle) = Pink, Slot 2 (right) = Yellow.
 */
export function getPigmentSlotOffsetX(pigment: Pigment, cellSize: number): number {
  const slotStep = cellSize * 0.275;
  if (pigment === 'B') return -slotStep;
  if (pigment === 'Y') return slotStep;
  return 0;
}

function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: 'circle' | 'diamond' | 'triangle',
  cx: number,
  cy: number,
  r: number,
  mode: 'fill' | 'stroke'
) {
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
  } else if (shape === 'diamond') {
    const d = r * 1.18;
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
  } else {
    const h = r * 1.14;
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + h * 1.04, cy + h * 0.84);
    ctx.lineTo(cx - h * 1.04, cy + h * 0.84);
    ctx.closePath();
  }
  if (mode === 'fill') ctx.fill();
  else ctx.stroke();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/**
 * Clean matte beeswax tile (NO diagonal stripes so wax is visually distinct from banned-cell hatch).
 */
function drawWaxCell(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const pad = Math.max(2, s * 0.08);
  const rx = x + pad;
  const ry = y + pad;
  const rw = s - pad * 2;
  const rh = s - pad * 2;
  const rad = Math.max(4, s * 0.14);

  ctx.save();
  // Soft matte ground shadow
  ctx.fillStyle = 'rgba(92, 74, 38, 0.12)';
  roundRectPath(ctx, rx + 0.8, ry + 1.5, rw, rh, rad);
  ctx.fill();

  // Flat warm matte beeswax body
  ctx.fillStyle = '#E5D39E';
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.fill();

  // Subtle recessed matte inner bezel
  const innerPad = Math.max(2.5, s * 0.09);
  roundRectPath(
    ctx,
    rx + innerPad,
    ry + innerPad,
    Math.max(2, rw - innerPad * 2),
    Math.max(2, rh - innerPad * 2),
    Math.max(2, rad * 0.6)
  );
  ctx.fillStyle = '#DCC68B';
  ctx.fill();

  // Crisp matte border
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.strokeStyle = '#AE914C';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Tiny subtle matte wax seal dimple at centre (readable in greyscale as solid blocked tile)
  ctx.beginPath();
  ctx.arc(x + s * 0.5, y + s * 0.5, Math.max(2.2, s * 0.075), 0, Math.PI * 2);
  ctx.fillStyle = '#C7AE6E';
  ctx.fill();
  ctx.restore();
}

/**
 * Draw a faint diagonal hatch inside cells banned for the currently armed/dragged bottle.
 * Drawn underneath glyphs so cell chemistry remains 100% legible.
 */
function drawBannedCellHatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number
) {
  const pad = 1.5;
  const rx = x + pad;
  const ry = y + pad;
  const rw = s - pad * 2;
  const rh = s - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  ctx.fillStyle = 'rgba(138, 92, 72, 0.065)';
  ctx.fillRect(rx, ry, rw, rh);

  ctx.strokeStyle = 'rgba(128, 76, 58, 0.25)';
  ctx.lineWidth = 1.15;
  const step = Math.max(5.5, s * 0.175);
  for (let d = -rh; d < rw + rh; d += step) {
    ctx.beginPath();
    ctx.moveTo(rx + d, ry + rh);
    ctx.lineTo(rx + d + rh, ry);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Draw a single solid live pigment glyph (● ◆ ▲) OR solid letter box (B P Y) in its fixed slot.
 */
function drawLivePigmentGlyph(
  ctx: CanvasRenderingContext2D,
  pigment: Pigment,
  gx: number,
  gy: number,
  cellSize: number,
  showLetterLabels: boolean,
  alpha = 1,
  scale = 1,
  dryAmount = 0
) {
  const meta = PIGMENT_META[pigment];
  const dry = Math.max(0, Math.min(1, dryAmount));

  ctx.save();
  ctx.globalAlpha = alpha;
  if (scale !== 1) {
    ctx.translate(gx, gy);
    ctx.scale(scale, scale);
    ctx.translate(-gx, -gy);
  }

  if (showLetterLabels) {
    // Fixed-slot solid letter chip in the exact same B|P|Y slot box
    const boxW = Math.max(8.5, cellSize * 0.255);
    const boxH = Math.max(11, cellSize * 0.34);
    const rad = Math.max(2.5, boxW * 0.28);

    // Subtle paper backing halo
    roundRectPath(ctx, gx - boxW / 2 - 1, gy - boxH / 2 - 1, boxW + 2, boxH + 2, rad + 0.8);
    ctx.fillStyle = '#FAF7F0';
    ctx.fill();

    // Solid pigment-coloured slot box
    roundRectPath(ctx, gx - boxW / 2, gy - boxH / 2, boxW, boxH, rad);
    ctx.fillStyle = pigment === 'Y' ? '#C77E00' : meta.color;
    ctx.fill();
    ctx.strokeStyle = meta.deepColor;
    ctx.lineWidth = 1 + dry * 0.35;
    ctx.stroke();

    const fontSize = Math.max(8.5, Math.round(cellSize * 0.255));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#FAF7F0';
    ctx.fillText(pigment, gx, gy + 0.5);
  } else {
    const r = Math.max(3.6, cellSize * 0.125);
    // Crisp paper halo behind glyph so it reads cleanly over preview trails & banned hatches
    ctx.fillStyle = '#FAF7F0';
    drawShape(ctx, meta.shape, gx, gy, r + 1.45, 'fill');

    // Solid filled shape
    ctx.fillStyle = meta.color;
    drawShape(ctx, meta.shape, gx, gy, r, 'fill');

    // Crisp rim stroke (sharpens subtly as sheet dries; keeps Yellow high-contrast in greyscale)
    ctx.strokeStyle = meta.strokeColor;
    ctx.lineWidth = Math.max(1.0, cellSize * 0.032) + dry * 0.45;
    drawShape(ctx, meta.shape, gx, gy, r, 'stroke');
  }

  ctx.restore();
}

/**
 * Draw all live pigments in a cell in their fixed B | P | Y horizontal slots.
 * No per-drop circular discs, no Deep ×2, no counts.
 */
function drawLiveCellPigments(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  cell: CellState,
  showLetterLabels: boolean,
  alpha = 1,
  scale = 1,
  dryAmount = 0,
  yShift = 0
) {
  for (const p of PIGMENTS) {
    if (!cell[p]) continue;
    const gx = cx + getPigmentSlotOffsetX(p, cellSize);
    const gy = cy + yShift;
    drawLivePigmentGlyph(ctx, p, gx, gy, cellSize, showLetterLabels, alpha, scale, dryAmount);
  }
}

/**
 * Draw hollow target glyph (empty target cell):
 * - Shapes mode: hollow stroked ● ◆ ▲ in fixed B|P|Y slot.
 * - Letters mode: hollow stroked shape paired with pigment letter B/P/Y in the same fixed slot box!
 */
function drawHollowTargetSlot(
  ctx: CanvasRenderingContext2D,
  pigment: Pigment,
  gx: number,
  cy: number,
  cellSize: number,
  showLetterLabels: boolean,
  opacityScale: number
) {
  const meta = PIGMENT_META[pigment];
  ctx.save();

  if (showLetterLabels) {
    // Hollow shape above + crisp letter below, both inside the same fixed B|P|Y slot column
    const shapeR = Math.max(2.9, cellSize * 0.095);
    const shapeY = cy - cellSize * 0.125;
    const letterY = cy + cellSize * 0.145;

    ctx.globalAlpha = 0.14 * opacityScale;
    ctx.fillStyle = meta.color;
    drawShape(ctx, meta.shape, gx, shapeY, shapeR, 'fill');

    ctx.globalAlpha = 0.92 * opacityScale;
    ctx.strokeStyle = meta.deepColor;
    ctx.lineWidth = Math.max(1.35, cellSize * 0.04);
    drawShape(ctx, meta.shape, gx, shapeY, shapeR, 'stroke');

    const fontSize = Math.max(8, Math.round(cellSize * 0.22));
    ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = 'rgba(250, 247, 240, 0.96)';
    ctx.strokeText(pigment, gx, letterY);
    ctx.fillStyle = meta.deepColor;
    ctx.fillText(pigment, gx, letterY);
  } else {
    const r = Math.max(3.6, cellSize * 0.125);
    ctx.globalAlpha = 0.13 * opacityScale;
    ctx.fillStyle = meta.color;
    drawShape(ctx, meta.shape, gx, cy, r, 'fill');

    ctx.globalAlpha = 0.9 * opacityScale;
    ctx.strokeStyle = meta.strokeColor;
    ctx.lineWidth = Math.max(1.55, cellSize * 0.046);
    drawShape(ctx, meta.shape, gx, cy, r, 'stroke');
  }

  ctx.restore();
}

/**
 * Compact top pip rail rendered on OCCUPIED MISMATCHED target cells so the player can read
 * the required target subset right above the cell's live B|P|Y slots.
 * Hidden immediately when matched!
 */
function drawTargetTopPipRail(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cellTop: number,
  cellSize: number,
  target: CellState,
  showLetterLabels: boolean,
  opacityScale: number
) {
  const pad = Math.max(2, cellSize * 0.07);
  const railH = Math.max(7, cellSize * 0.195);
  const railY = cellTop + pad + railH * 0.5 + 0.8;
  const railW = cellSize - pad * 2 - 4;

  ctx.save();
  ctx.globalAlpha = 0.92 * opacityScale;
  roundRectPath(ctx, cx - railW / 2, railY - railH / 2, railW, railH, Math.max(2.5, railH * 0.35));
  ctx.fillStyle = 'rgba(250, 247, 240, 0.94)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(104, 93, 78, 0.28)';
  ctx.lineWidth = 0.85;
  ctx.stroke();

  for (const p of PIGMENTS) {
    const gx = cx + getPigmentSlotOffsetX(p, cellSize);
    if (!target[p]) {
      // Faint slot tick to preserve fixed B|P|Y alignment visually
      ctx.globalAlpha = 0.22 * opacityScale;
      ctx.fillStyle = '#685D4E';
      ctx.beginPath();
      ctx.arc(gx, railY, 1.1, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const meta = PIGMENT_META[p];
    if (showLetterLabels) {
      ctx.globalAlpha = 0.95 * opacityScale;
      const fontSize = Math.max(7.2, Math.round(cellSize * 0.19));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = meta.deepColor;
      ctx.fillText(p, gx, railY + 0.4);
    } else {
      const r = Math.max(2.3, cellSize * 0.068);
      ctx.globalAlpha = 0.22 * opacityScale;
      ctx.fillStyle = meta.color;
      drawShape(ctx, meta.shape, gx, railY, r, 'fill');

      ctx.globalAlpha = 0.95 * opacityScale;
      ctx.strokeStyle = meta.strokeColor;
      ctx.lineWidth = 1.25;
      drawShape(ctx, meta.shape, gx, railY, r, 'stroke');
    }
  }

  ctx.restore();
}

/**
 * Draw target cell frame & indicators:
 * - Empty target: dashed frame + full hollow glyphs/shape+letters in fixed B|P|Y slots.
 * - Occupied mismatched target: dashed frame + compact top pip rail (non-colour-only!).
 * - Matched target: solid continuous frame + soft emerald wash + check badge; top rail HIDDEN!
 */
function drawTargetCell(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  target: CellState,
  live: CellState,
  matched: boolean,
  showLetterLabels: boolean,
  opacityScale: number
) {
  if (!cellHasAny(target) || opacityScale <= 0.01) return;

  const cx = x + s * 0.5;
  const cy = y + s * 0.5;
  const pad = Math.max(2, s * 0.075);
  const box = s - pad * 2;
  const rad = Math.max(4, s * 0.13);
  const isOccupied = cellHasAny(live);

  ctx.save();
  if (matched) {
    // Solid continuous frame + subtle fill (rail hidden!)
    roundRectPath(ctx, x + pad, y + pad, box, box, rad);
    ctx.fillStyle = `rgba(30, 114, 70, ${0.095 * opacityScale})`;
    ctx.fill();

    ctx.strokeStyle = TARGET_MATCHED_FRAME_COLOR;
    ctx.globalAlpha = 0.88 * opacityScale;
    ctx.lineWidth = Math.max(1.85, s * 0.055);
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Unmatched (empty OR occupied mismatched): crisp dashed frame (not colour-only!)
  roundRectPath(ctx, x + pad, y + pad, box, box, rad);
  ctx.fillStyle = `rgba(104, 93, 78, ${isOccupied ? 0.045 : 0.03} * ${opacityScale})`;
  ctx.fillStyle = `rgba(104, 93, 78, ${(isOccupied ? 0.05 : 0.03) * opacityScale})`;
  ctx.fill();

  ctx.strokeStyle = TARGET_MISMATCH_FRAME_COLOR;
  ctx.globalAlpha = (isOccupied ? 0.86 : 0.72) * opacityScale;
  ctx.lineWidth = Math.max(1.5, s * 0.044);
  ctx.setLineDash([4, 2.5]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!isOccupied) {
    // Empty cell: full hollow glyphs (or hollow shape + letter in letters mode) at centre
    for (const p of PIGMENTS) {
      if (!target[p]) continue;
      const gx = cx + getPigmentSlotOffsetX(p, s);
      drawHollowTargetSlot(ctx, p, gx, cy, s, showLetterLabels, opacityScale);
    }
  } else {
    // Occupied mismatched cell: compact top pip rail above live glyphs
    drawTargetTopPipRail(ctx, cx, y, s, target, showLetterLabels, opacityScale);
  }

  ctx.restore();
}

function drawMatchedCheckBadge(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  ctx.save();
  ctx.globalAlpha = 0.96;
  const tx = x + s - Math.max(5.5, s * 0.16);
  const ty = y + s - Math.max(5.5, s * 0.16);
  const r = Math.max(4.4, s * 0.105);

  ctx.beginPath();
  ctx.arc(tx, ty, r + 1.1, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(tx, ty, r, 0, Math.PI * 2);
  ctx.fillStyle = TARGET_MATCHED_FRAME_COLOR;
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.3, s * 0.038);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tx - r * 0.44, ty);
  ctx.lineTo(tx - r * 0.1, ty + r * 0.36);
  ctx.lineTo(tx + r * 0.46, ty - r * 0.36);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw subtle hairline ring on current-turn drop origin cells ONLY (no corner dots, no discs).
 */
function drawCurrentTurnDropOrigins(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drops: readonly ProgramDrop[],
  playheadTurn: number,
  originAlpha: number
) {
  if (originAlpha <= 0.01) return;
  const { gridX, gridY, cellSize } = geom;

  for (const d of drops) {
    if (d.turn !== playheadTurn) continue;
    const cx = gridX + (d.x + 0.5) * cellSize;
    const cy = gridY + (d.y + 0.5) * cellSize;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * 0.425, 0, Math.PI * 2);
    ctx.strokeStyle = INK_META[d.ink].bottleColor;
    ctx.globalAlpha = 0.34 * originAlpha;
    ctx.lineWidth = 1.15;
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw Selected Drop focus frame + single bottle badge (K/G/V/O) on cell corner.
 * If the selected drop belongs to ANOTHER turn, also draw a transient ghost drop indicator!
 * (Ghost drops NEVER appear unless selecting a timeline row from another turn.)
 */
function drawSelectedDropOverlay(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  selectedDrop: ProgramDrop,
  playheadTurn: number
) {
  const { gridX, gridY, cellSize } = geom;
  const x = gridX + selectedDrop.x * cellSize;
  const y = gridY + selectedDrop.y * cellSize;
  const cx = x + cellSize * 0.5;
  const cy = y + cellSize * 0.5;
  const meta = INK_META[selectedDrop.ink];
  const isOtherTurn = selectedDrop.turn !== playheadTurn;

  ctx.save();

  // Ghost drop ring ONLY while selecting a timeline row from another turn
  if (isOtherTurn) {
    const r = cellSize * 0.33;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = meta.bottleColor;
    ctx.globalAlpha = 0.1;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = meta.bottleColor;
    ctx.globalAlpha = 0.78;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 2.5]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Crisp focus frame around the selected drop's origin cell
  const pad = 1.5;
  roundRectPath(ctx, x + pad, y + pad, cellSize - pad * 2, cellSize - pad * 2, Math.max(4, cellSize * 0.15));
  ctx.fillStyle = meta.bottleColor;
  ctx.globalAlpha = isOtherTurn ? 0.06 : 0.09;
  ctx.fill();

  ctx.globalAlpha = 0.94;
  ctx.strokeStyle = meta.bottleColor;
  ctx.lineWidth = 2.1;
  if (isOtherTurn) ctx.setLineDash([4.5, 2.5]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Single bottle badge K / G / V / O on top-right cell corner
  const badgeW = Math.max(12, Math.round(cellSize * 0.34));
  const badgeH = Math.max(12, Math.round(cellSize * 0.34));
  const bx = x + cellSize - badgeW - 1;
  const by = y + 1;

  ctx.globalAlpha = 1;
  roundRectPath(ctx, bx - 1, by - 1, badgeW + 2, badgeH + 2, 4.5);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();

  roundRectPath(ctx, bx, by, badgeW, badgeH, 3.8);
  ctx.fillStyle = meta.bottleColor;
  ctx.fill();

  ctx.fillStyle = '#FAF7F0';
  ctx.font = `700 ${Math.max(8, Math.round(badgeH * 0.7))}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(selectedDrop.ink, bx + badgeW / 2, by + badgeH / 2 + 0.5);

  ctx.restore();
}

/**
 * Draw active board drop drag overlay (repositioning an existing drop on the board).
 */
function drawBoardDragOverlay(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drag: BoardDragVisual
) {
  const { gridX, gridY, cellSize } = geom;
  const inkMeta = INK_META[drag.ink];

  ctx.save();
  if (drag.fromX !== drag.toX || drag.fromY !== drag.toY) {
    const ox = gridX + (drag.fromX + 0.5) * cellSize;
    const oy = gridY + (drag.fromY + 0.5) * cellSize;
    ctx.beginPath();
    ctx.arc(ox, oy, cellSize * 0.24, 0, Math.PI * 2);
    ctx.strokeStyle = inkMeta.swatchColor;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const tx = gridX + drag.toX * cellSize;
  const ty = gridY + drag.toY * cellSize;
  const tcx = tx + cellSize * 0.5;
  const tcy = ty + cellSize * 0.5;

  if (drag.blocked) {
    roundRectPath(ctx, tx + 2, ty + 2, cellSize - 4, cellSize - 4, 6);
    ctx.fillStyle = 'rgba(176, 48, 48, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#A82626';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const r = cellSize * 0.18;
    ctx.beginPath();
    ctx.moveTo(tcx - r, tcy - r);
    ctx.lineTo(tcx + r, tcy + r);
    ctx.moveTo(tcx + r, tcy - r);
    ctx.lineTo(tcx - r, tcy + r);
    ctx.strokeStyle = '#A82626';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.stroke();
  } else {
    roundRectPath(ctx, tx + 1.5, ty + 1.5, cellSize - 3, cellSize - 3, 6);
    ctx.fillStyle = inkMeta.swatchColor;
    ctx.globalAlpha = drag.isGhost ? 0.1 : 0.14;
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = inkMeta.swatchColor;
    ctx.lineWidth = 2.4;
    if (drag.isGhost) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.restore();
}

/**
 * Draw active bottle drag-out target highlight on the board (valid highlight vs invalid no-drop).
 */
function drawBottleDragBoardHighlight(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drag: BottleDragOverlay,
  showLetterLabels: boolean
) {
  if (!drag.targetCell) return;
  const { gridX, gridY, cellSize } = geom;
  const { x, y } = drag.targetCell;
  const tx = gridX + x * cellSize;
  const ty = gridY + y * cellSize;
  const cx = tx + cellSize * 0.5;
  const cy = ty + cellSize * 0.5;
  const meta = INK_META[drag.ink];

  ctx.save();
  if (drag.legal) {
    roundRectPath(ctx, tx + 1.5, ty + 1.5, cellSize - 3, cellSize - 3, 6);
    ctx.fillStyle = meta.bottleColor;
    ctx.globalAlpha = 0.12;
    ctx.fill();
    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = meta.bottleColor;
    ctx.lineWidth = 2.3;
    ctx.stroke();

    // Subtle preview of the pigments that will enter their B|P|Y slots
    const previewCell = emptyCell();
    for (const p of meta.pigments) previewCell[p] = true;
    drawLiveCellPigments(ctx, cx, cy, cellSize, previewCell, showLetterLabels, 0.52, 0.94);
  } else {
    roundRectPath(ctx, tx + 2, ty + 2, cellSize - 4, cellSize - 4, 6);
    ctx.fillStyle = 'rgba(176, 48, 48, 0.16)';
    ctx.fill();
    ctx.strokeStyle = '#A82626';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    const r = cellSize * 0.16;
    ctx.beginPath();
    ctx.moveTo(cx - r, cy - r);
    ctx.lineTo(cx + r, cy + r);
    ctx.moveTo(cx + r, cy - r);
    ctx.lineTo(cx - r, cy + r);
    ctx.strokeStyle = '#A82626';
    ctx.lineWidth = 2.1;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawAnimatedWashTint(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  step: RecordedWashStep,
  canonicalU: number
) {
  const { gridX, gridY, gridW, gridH } = geom;
  const frame = evaluateWashFrame(step, canonicalU);
  const fillAlpha = frame.frontAlpha * 0.72;
  if (fillAlpha <= 0.01 || frame.frontEase <= 0.002) return;

  const sMeta = SOLVENT_META[step.run.solvent];

  ctx.save();
  ctx.globalAlpha = fillAlpha;
  ctx.fillStyle = sMeta.tint;
  if (step.run.dir === 'E') {
    ctx.fillRect(gridX, gridY, gridW * frame.frontEase, gridH);
  } else if (step.run.dir === 'W') {
    const w = gridW * frame.frontEase;
    ctx.fillRect(gridX + gridW - w, gridY, w, gridH);
  } else if (step.run.dir === 'S') {
    ctx.fillRect(gridX, gridY, gridW, gridH * frame.frontEase);
  } else {
    const h = gridH * frame.frontEase;
    ctx.fillRect(gridX, gridY + gridH - h, gridW, h);
  }
  ctx.restore();
}

function drawMeniscusLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  alpha: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.globalAlpha = alpha * 0.68;
  ctx.lineWidth = 2.6;
  ctx.stroke();
  ctx.restore();
}

function drawReplayRibbons(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  ribbons: readonly ReplayRibbon[],
  ribbonAlpha: number
) {
  if (ribbons.length === 0 || ribbonAlpha <= 0.01) return;
  const { gridX, gridY, cellSize } = geom;

  for (const rb of ribbons) {
    if (rb.fromX === rb.toX && rb.fromY === rb.toY) continue;
    const slotDx = getPigmentSlotOffsetX(rb.pigment, cellSize);
    const x0 = gridX + (rb.fromX + 0.5) * cellSize + slotDx;
    const y0 = gridY + (rb.fromY + 0.5) * cellSize;
    const x1 = gridX + (rb.toX + 0.5) * cellSize + slotDx;
    const y1 = gridY + (rb.toY + 0.5) * cellSize;
    const meta = PIGMENT_META[rb.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.18, meta.lightFill);
    grad.addColorStop(1, meta.color);

    ctx.globalAlpha = 0.34 * ribbonAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.globalAlpha = 0.24 * ribbonAlpha;
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = Math.max(1.4, cellSize * 0.048);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw 1-wash landing preview ONLY on 1-1 & 1-2, strictly BEHIND live glyphs & targets.
 */
function drawLandingPreview(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  preview: WashResult
) {
  const { gridX, gridY, cellSize } = geom;

  for (const m of preview.motions) {
    if (m.actualSteps === 0) continue;
    const slotDx = getPigmentSlotOffsetX(m.pigment, cellSize);
    const x0 = gridX + (m.fromX + 0.5) * cellSize + slotDx;
    const y0 = gridY + (m.fromY + 0.5) * cellSize;
    const x1 = gridX + (m.toX + 0.5) * cellSize + slotDx;
    const y1 = gridY + (m.toY + 0.5) * cellSize;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.38;
    ctx.lineWidth = Math.max(1.4, cellSize * 0.042);
    ctx.setLineDash([3, 3]);
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft dotted landing marker behind glyphs in destination slot
    ctx.beginPath();
    ctx.arc(x1, y1, Math.max(4.2, cellSize * 0.145), 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.globalAlpha = 0.1;
    ctx.fill();
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.62;
    ctx.lineWidth = 1.35;
    ctx.setLineDash([2.4, 2]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
  }
}

function drawAnimatedWash(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  step: RecordedWashStep,
  canonicalU: number,
  showLetterLabels: boolean,
  lingerTrails = false
) {
  const { gridX, gridY, gridW, gridH, cellSize } = geom;
  const frame = evaluateWashFrame(step, canonicalU);
  const sMeta = SOLVENT_META[step.run.solvent];
  const cols = step.postWashBoard.width;
  const rows = step.postWashBoard.height;

  // 1. Solvent meniscus front
  if (frame.frontAlpha > 0.01 && frame.frontEase > 0.002) {
    if (step.run.dir === 'E') {
      const w = gridW * frame.frontEase;
      drawMeniscusLine(ctx, gridX + w, gridY, gridX + w, gridY + gridH, sMeta.waveColor, frame.frontAlpha);
    } else if (step.run.dir === 'W') {
      const w = gridW * frame.frontEase;
      drawMeniscusLine(
        ctx,
        gridX + gridW - w,
        gridY,
        gridX + gridW - w,
        gridY + gridH,
        sMeta.waveColor,
        frame.frontAlpha
      );
    } else if (step.run.dir === 'S') {
      const h = gridH * frame.frontEase;
      drawMeniscusLine(ctx, gridX, gridY + h, gridX + gridW, gridY + h, sMeta.waveColor, frame.frontAlpha);
    } else {
      const h = gridH * frame.frontEase;
      drawMeniscusLine(
        ctx,
        gridX,
        gridY + gridH - h,
        gridX + gridW,
        gridY + gridH - h,
        sMeta.waveColor,
        frame.frontAlpha
      );
    }
  }

  // 2. Capillary trails from origin slot -> current interpolated slot
  const effectiveTrailAlpha = lingerTrails ? Math.max(0.34, frame.trailAlpha) : frame.trailAlpha;
  for (const sample of frame.motionSamples) {
    const m = sample.motion;
    if (m.actualSteps === 0 || effectiveTrailAlpha <= 0.01 || sample.localP <= 0.01) continue;

    const slotDx = getPigmentSlotOffsetX(m.pigment, cellSize);
    const x0 = gridX + (m.fromX + 0.5) * cellSize + slotDx;
    const y0 = gridY + (m.fromY + 0.5) * cellSize;
    const curX = gridX + (sample.gridX + 0.5) * cellSize + slotDx;
    const curY = gridY + (sample.gridY + 0.5) * cellSize;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, curX, curY);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.22, meta.lightFill);
    grad.addColorStop(1, meta.color);
    ctx.globalAlpha = effectiveTrailAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(curX, curY);
    ctx.stroke();

    if (lingerTrails) {
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = Math.max(1.4, cellSize * 0.048);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(curX, curY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Binary fixed-slot glyphs gliding smoothly along their lane
  if (!frame.inSettledPhase) {
    for (const sample of frame.motionSamples) {
      const m = sample.motion;
      const slotDx = getPigmentSlotOffsetX(m.pigment, cellSize);
      const gx = gridX + (sample.gridX + 0.5) * cellSize + slotDx;
      const gy = gridY + (sample.gridY + 0.5) * cellSize;
      drawLivePigmentGlyph(ctx, m.pigment, gx, gy, cellSize, showLetterLabels, 0.96, 1, 0);

      if ((m.hitWax || m.hitQueue) && sample.localP > 0.85) {
        const pulse = (sample.localP - 0.85) / 0.15;
        ctx.save();
        ctx.beginPath();
        ctx.arc(gx, gy, cellSize * (0.16 + pulse * 0.12), 0, Math.PI * 2);
        ctx.strokeStyle = m.hitWax ? '#AE914C' : PIGMENT_META[m.pigment].color;
        ctx.globalAlpha = (1 - pulse) * 0.65;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
  } else {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = step.postWashBoard.cells[y * cols + x];
        if (!cellHasAny(c)) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawLiveCellPigments(ctx, cx, cy, cellSize, c, showLetterLabels, 1);
      }
    }
  }
}

function drawAnimatedDropBeat(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  step: RecordedDropBeatStep,
  canonicalU: number,
  showLetterLabels: boolean
) {
  const { gridX, gridY, cellSize } = geom;
  const frame = evaluateDropBeatFrame(canonicalU);
  const cols = step.baseBoard.width;
  const rows = step.baseBoard.height;

  // 1. Base pigments already on paper before these drops land
  const animatedCellKeys = new Set(step.drops.map((d) => `${d.x},${d.y}`));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const c =
        canonicalU >= 0.96 && animatedCellKeys.has(`${x},${y}`)
          ? step.afterBoard.cells[y * cols + x]
          : step.baseBoard.cells[y * cols + x];
      if (!cellHasAny(c)) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      drawLiveCellPigments(ctx, cx, cy, cellSize, c, showLetterLabels, 1);
    }
  }

  // 2. Entering (forward) or retracting (reverse) drop pigments
  if (canonicalU < 0.96) {
    for (const d of step.drops) {
      const cx = gridX + (d.x + 0.5) * cellSize;
      const cy = gridY + (d.y + 0.5) * cellSize;
      const dropCell = emptyCell();
      for (const p of INK_META[d.ink].pigments) dropCell[p] = true;

      drawLiveCellPigments(
        ctx,
        cx,
        cy,
        cellSize,
        dropCell,
        showLetterLabels,
        frame.alpha,
        frame.scale
      );

      if (frame.rippleProgress > 0.02 && frame.rippleProgress < 0.98) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(
          cx,
          cy,
          cellSize * (0.18 + easeOutCubic(frame.rippleProgress) * 0.3),
          0,
          Math.PI * 2
        );
        ctx.strokeStyle = INK_META[d.ink].bottleColor;
        ctx.globalAlpha = (1 - frame.rippleProgress) * 0.55;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
    }
  }
}

/**
 * Main chromatography paper renderer (High-DPI canvas, binary saturation visual grammar).
 */
export function renderPaperCanvas(
  canvas: HTMLCanvasElement,
  opts: RenderOptions
): BoardGeometry {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  const targetW = Math.max(1, Math.round(cssW * dpr));
  const targetH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return computeBoardGeometry(cssW, cssH, opts.board.width, opts.board.height);
  }

  ctx.save();
  ctx.scale(dpr, dpr);

  const { width: cols, height: rows } = opts.board;
  const geom = computeBoardGeometry(cssW, cssH, cols, rows);
  const { gridX, gridY, gridW, gridH, cellSize } = geom;

  const perf = opts.finishPerformance ?? null;
  const dryAmount = perf ? perf.dryAmount : opts.isSolved ? 1 : 0;
  const targetBracketAlpha = perf ? perf.targetBracketAlpha : opts.isSolved ? 0 : 1;
  const originAlpha = perf ? perf.originAlpha : opts.isSolved ? 0 : 1;

  // 1. Warm cotton chromatography filter paper background
  ctx.fillStyle = dryAmount > 0.02 ? '#FCF9F2' : '#FAF7F0';
  ctx.fillRect(0, 0, cssW, cssH);

  const paperGrad = ctx.createRadialGradient(
    cssW * 0.35,
    cssH * 0.25,
    10,
    cssW * 0.5,
    cssH * 0.5,
    cssW * 0.85
  );
  paperGrad.addColorStop(0, `rgba(255, 253, 246, ${0.55 + dryAmount * 0.22})`);
  paperGrad.addColorStop(1, `rgba(222, 210, 186, ${0.28 - dryAmount * 0.06})`);
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, cssW, cssH);

  if (dryAmount > 0.02) {
    ctx.fillStyle = `rgba(248, 239, 218, ${0.18 * dryAmount})`;
    ctx.fillRect(gridX, gridY, gridW, gridH);
  }

  // 1b. Wet-paper solvent tint drawn UNDER grid lines
  if (opts.animation && opts.animation.step.kind === 'wash') {
    drawAnimatedWashTint(ctx, geom, opts.animation.step, opts.animation.canonicalU);
  }

  ctx.strokeStyle = opts.isSolved ? 'rgba(30, 114, 70, 0.36)' : 'rgba(116, 103, 82, 0.28)';
  ctx.lineWidth = opts.isSolved ? 1.4 : 1;
  ctx.strokeRect(gridX + 0.5, gridY + 0.5, gridW - 1, gridH - 1);

  // 2. Woven cellulose grid lines & subtle registration dots
  ctx.strokeStyle = `rgba(116, 103, 82, ${0.16 - dryAmount * 0.045})`;
  ctx.lineWidth = 1;
  for (let i = 1; i < cols; i++) {
    const x = gridX + i * cellSize + 0.5;
    ctx.beginPath();
    ctx.moveTo(x, gridY);
    ctx.lineTo(x, gridY + gridH);
    ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    const y = gridY + j * cellSize + 0.5;
    ctx.beginPath();
    ctx.moveTo(gridX, y);
    ctx.lineTo(gridX + gridW, y);
    ctx.stroke();
  }

  ctx.fillStyle = `rgba(116, 103, 82, ${0.18 - dryAmount * 0.08})`;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (opts.board.wax[y * cols + x]) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      ctx.beginPath();
      ctx.arc(cx, cy, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Coordinate axis labels (A-I, 1-9)
  const selectedDrop =
    opts.selectedDropId !== null
      ? opts.programDrops.find((d) => d.id === opts.selectedDropId) ?? null
      : null;
  const focusCell =
    (opts.bottleDrag?.targetCell ?? null) ??
    (opts.boardDrag ? { x: opts.boardDrag.toX, y: opts.boardDrag.toY } : null) ??
    opts.hoverCell ??
    (selectedDrop ? { x: selectedDrop.x, y: selectedDrop.y } : null) ??
    null;
  const labelSize = Math.max(8.5, Math.min(11, Math.floor(cellSize * 0.24)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let x = 0; x < cols; x++) {
    const active = focusCell !== null && focusCell.x === x;
    ctx.fillStyle = active ? 'rgba(54, 46, 36, 0.92)' : 'rgba(104, 92, 74, 0.44)';
    ctx.font = `${active ? 700 : 500} ${labelSize}px "JetBrains Mono", monospace`;
    ctx.fillText(
      String.fromCharCode(65 + x),
      gridX + (x + 0.5) * cellSize,
      gridY - Math.max(8, geom.marginTop * 0.48)
    );
  }
  for (let y = 0; y < rows; y++) {
    const active = focusCell !== null && focusCell.y === y;
    ctx.fillStyle = active ? 'rgba(54, 46, 36, 0.92)' : 'rgba(104, 92, 74, 0.44)';
    ctx.font = `${active ? 700 : 500} ${labelSize}px "JetBrains Mono", monospace`;
    ctx.fillText(
      String(y + 1),
      gridX - Math.max(8, geom.marginLeft * 0.48),
      gridY + (y + 0.5) * cellSize
    );
  }

  // 4. Wax matte tiles
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (opts.board.wax[y * cols + x]) {
        drawWaxCell(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
      }
    }
  }

  // 4b. Armed / dragged bottle: faint diagonal hatch on banned cells (drawn BEHIND glyphs!)
  const activePlacementInk = opts.bottleDrag?.ink ?? opts.armedInk;
  if (activePlacementInk && !opts.animation && !opts.isSolved) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (opts.board.wax[y * cols + x]) continue;
        const legality = checkDropLegality(opts.board, activePlacementInk, x, y);
        if (!legality.legal) {
          drawBannedCellHatch(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
        }
      }
    }
  }

  // 5. Preview trail BEHIND glyphs (1-1 & 1-2 only)
  if (opts.landingPreview && !opts.animation && !opts.isSolved) {
    drawLandingPreview(ctx, geom, opts.landingPreview);
  }

  // 6. Target frames + empty hollow glyphs / occupied-mismatched top pip rail
  const allowMatchTicks =
    !opts.animation &&
    !opts.isInspectingEarlierTurn &&
    !opts.suppressMatchTicks &&
    targetBracketAlpha > 0.5;
  const matchedCells: Array<{ x: number; y: number }> = [];
  const occupiedMismatchedSet = new Set<number>();

  if (targetBracketAlpha > 0.01) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const tCell = opts.targetBoard.cells[idx];
        if (!cellHasAny(tCell)) continue;
        const liveCell = opts.animation ? emptyCell() : opts.board.cells[idx];
        const matched = allowMatchTicks && cellsEqual(liveCell, tCell);
        if (!matched && cellHasAny(liveCell)) {
          occupiedMismatchedSet.add(idx);
        }
        drawTargetCell(
          ctx,
          gridX + x * cellSize,
          gridY + y * cellSize,
          cellSize,
          tCell,
          liveCell,
          matched,
          opts.showLetterLabels,
          targetBracketAlpha
        );
        if (matched) matchedCells.push({ x, y });
      }
    }
  }

  // 6b. Lingering replay watercolour ribbons (Finish Replay ONLY)
  if (perf && perf.ribbons.length > 0 && perf.ribbonAlpha > 0.01) {
    drawReplayRibbons(ctx, geom, perf.ribbons, perf.ribbonAlpha);
  }

  // 7. Live binary cell pigments OR active wash / drop-beat animation
  if (opts.animation) {
    if (opts.animation.step.kind === 'wash') {
      drawAnimatedWash(
        ctx,
        geom,
        opts.animation.step,
        opts.animation.canonicalU,
        opts.showLetterLabels,
        Boolean(perf)
      );
    } else {
      drawAnimatedDropBeat(
        ctx,
        geom,
        opts.animation.step,
        opts.animation.canonicalU,
        opts.showLetterLabels
      );
    }
  } else {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const c = opts.board.cells[idx];
        if (!cellHasAny(c)) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        // Shift live glyphs gently down when occupied mismatched top pip rail is visible
        const hasTopRail = occupiedMismatchedSet.has(idx);
        const yShift = hasTopRail ? cellSize * 0.145 : 0;
        const glyphScale = hasTopRail && opts.showLetterLabels ? 0.9 : 1;
        drawLiveCellPigments(
          ctx,
          cx,
          cy,
          cellSize,
          c,
          opts.showLetterLabels,
          1,
          glyphScale,
          dryAmount,
          yShift
        );
      }
    }
  }

  // 7a. Matched checkmarks on matched target cells (non-colour-only cue)
  if (allowMatchTicks) {
    for (const pos of matchedCells) {
      drawMatchedCheckBadge(ctx, gridX + pos.x * cellSize, gridY + pos.y * cellSize, cellSize);
    }
  }

  // 7b. Current-turn drop origin subtle hairline ring (current turn ONLY, no corner dots!)
  if (!opts.animation && opts.programDrops.length > 0 && originAlpha > 0.01) {
    drawCurrentTurnDropOrigins(ctx, geom, opts.programDrops, opts.playheadTurn, originAlpha);
  }

  // 7c. Selected drop: focus frame + single bottle badge K/G/V/O (+ ghost ONLY if other turn!)
  if (!opts.animation && selectedDrop) {
    // Subtle highlight on separated pigment cells owned by selected drop at current turn
    if (opts.selectedSpotCells && opts.selectedSpotCells.length > 0) {
      const inkCol = INK_META[selectedDrop.ink].bottleColor;
      ctx.save();
      ctx.strokeStyle = inkCol;
      ctx.globalAlpha = 0.56;
      ctx.lineWidth = 1.8;
      for (const sc of opts.selectedSpotCells) {
        if (sc.x === selectedDrop.x && sc.y === selectedDrop.y) continue;
        const sx = gridX + sc.x * cellSize;
        const sy = gridY + sc.y * cellSize;
        roundRectPath(ctx, sx + 2, sy + 2, cellSize - 4, cellSize - 4, Math.max(4, cellSize * 0.14));
        ctx.stroke();
      }
      ctx.restore();
    }

    drawSelectedDropOverlay(ctx, geom, selectedDrop, opts.playheadTurn);
  }

  // 7d. Board drop drag overlay & dock bottle drag-out board highlight
  if (!opts.animation && opts.boardDrag) {
    drawBoardDragOverlay(ctx, geom, opts.boardDrag);
  }
  if (!opts.animation && opts.bottleDrag) {
    drawBottleDragBoardHighlight(ctx, geom, opts.bottleDrag, opts.showLetterLabels);
  }

  // 8. Interactive dot placement ripples
  for (const rip of opts.ripples) {
    const t = (opts.now - rip.startTime) / rip.durationMs;
    if (t < 0 || t > 1) continue;
    const cx = gridX + (rip.x + 0.5) * cellSize;
    const cy = gridY + (rip.y + 0.5) * cellSize;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * (0.2 + easeOutCubic(t) * 0.3), 0, Math.PI * 2);
    ctx.strokeStyle = rip.color;
    ctx.globalAlpha = (1 - t) * 0.55;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // 9. Desktop hover preview — ARMED ONLY! (No hover preview when no bottle is armed)
  if (
    !opts.animation &&
    !opts.boardDrag &&
    !opts.bottleDrag &&
    opts.armedInk !== null &&
    opts.hoverCell &&
    !opts.isSolved
  ) {
    const { x, y } = opts.hoverCell;
    const tx = gridX + x * cellSize;
    const ty = gridY + y * cellSize;
    const cx = tx + cellSize * 0.5;
    const cy = ty + cellSize * 0.5;
    const legality = checkDropLegality(opts.board, opts.armedInk, x, y);

    ctx.save();
    if (!legality.legal) {
      ctx.strokeStyle = 'rgba(168, 38, 38, 0.72)';
      ctx.lineWidth = 1.6;
      const r = cellSize * 0.16;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
    } else {
      const meta = INK_META[opts.armedInk];
      roundRectPath(ctx, tx + 1.5, ty + 1.5, cellSize - 3, cellSize - 3, 5);
      ctx.strokeStyle = meta.bottleColor;
      ctx.globalAlpha = 0.75;
      ctx.lineWidth = 1.7;
      ctx.stroke();

      const previewCell = emptyCell();
      for (const p of meta.pigments) previewCell[p] = true;
      drawLiveCellPigments(ctx, cx, cy, cellSize, previewCell, opts.showLetterLabels, 0.42, 0.92);
    }
    ctx.restore();
  }

  // 9b. Amber dashed frame when washes are queued ahead of the playhead
  if (opts.isInspectingEarlierTurn && !opts.isSolved && !opts.animation) {
    ctx.save();
    ctx.strokeStyle = 'rgba(196, 123, 23, 0.56)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(gridX + 1.5, gridY + 1.5, gridW - 3, gridH - 3);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 10. Subtle emerald celebration glow when solved
  if (opts.solvedPulseAt !== null) {
    const elapsed = opts.now - opts.solvedPulseAt;
    if (elapsed < 900) {
      const t = elapsed / 900;
      ctx.save();
      ctx.strokeStyle = TARGET_MATCHED_FRAME_COLOR;
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.lineWidth = 4;
      ctx.strokeRect(gridX + 2, gridY + 2, gridW - 4, gridH - 4);
      ctx.restore();
    }
  }

  ctx.restore();
  return geom;
}
