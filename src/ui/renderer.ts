import {
  BoardState,
  CORNER_INK_ORDER,
  CellState,
  DIR_META,
  INK_CORNER,
  INK_META,
  InkId,
  PIGMENTS,
  PIGMENT_META,
  Pigment,
  PigmentMotion,
  RunAction,
  SOLVENT_META,
  WashResult,
} from '../engine/types';
import { cellTotal, cellsEqual } from '../engine/simulator';
import { ProgramDrop } from '../engine/timeline';

export interface ActiveWashAnimation {
  run: RunAction;
  motions: PigmentMotion[];
  nextBoard: BoardState;
  /** Optional board after newly scheduled drops for the arrival turn materialize */
  postTurnBoard?: BoardState;
  startTime: number;
  sweepDurationMs: number;
  fadeDurationMs: number;
}

export interface DotRipple {
  x: number;
  y: number;
  color: string;
  startTime: number;
  durationMs: number;
}

export interface GhostPin {
  ink: InkId;
  x: number;
  y: number;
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

export interface HoldPickerVisual {
  cellX: number;
  cellY: number;
  /** 'charging' = 80..350ms radial ring; 'expanded' = quadrant picker active */
  phase: 'charging' | 'expanded';
  /** 0..1 fill progress during charging */
  chargeProgress: number;
  /** Timestamp when picker transitioned to 'expanded' (for smooth open animation) */
  expandedAt: number;
  /** Drops present at this stacked cell (past, present, or future) */
  drops: ProgramDrop[];
  /** Currently hovered ink quadrant (null if empty corner or centre cancel) */
  hoveredInk: InkId | null;
  /** True when hovering the centre cancel zone or an empty corner */
  hoveringCancel: boolean;
  /** Pointer offset relative to cell center (CSS px) */
  pointerDx: number;
  pointerDy: number;
}

export interface RenderOptions {
  board: BoardState;
  targetBoard: BoardState;
  /** Current playhead turn index in [0..washes.length]. Present = turn === playheadTurn; ghost = != playheadTurn */
  playheadTurn: number;
  hoverCell: { x: number; y: number } | null;
  selectedInk: InkId;
  selectToolActive?: boolean;
  previewRun: RunAction | null;
  previewResult: WashResult | null;
  showFullLandingPreview: boolean;
  showLetterLabels: boolean;
  animation: ActiveWashAnimation | null;
  ripples: DotRipple[];
  now: number;
  solvedPulseAt: number | null;
  isSolved: boolean;
  /** ALL drops in the programme (past ghosts, present solid, and future ghosts) */
  programDrops: readonly ProgramDrop[];
  /** Currently selected drop ID (illuminated on board + timeline) */
  selectedDropId: number | null;
  /** Active board drop drag state */
  boardDrag?: BoardDragVisual | null;
  /** Active stacked-cell press-and-hold corner quadrant picker */
  holdPicker?: HoldPickerVisual | null;
  /** Translucent non-committing ghost planning pin ("what if I drop here?") */
  ghostPin?: GhostPin | null;
  /** Predicted single-drop wash separation for the ghost pin (null when Mastery-locked) */
  ghostWashResult?: WashResult | null;
  /** True when user is in Ghost Pin placement mode */
  ghostPinMode?: boolean;
  /** True when playhead is earlier than the end of the programme (washes still queued ahead) */
  isInspectingEarlierTurn?: boolean;
  /** True when solvent edge meniscus indicator should be shown */
  showEdgeIndicator?: boolean;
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
 * Resolve which ink corner a pointer offset (dx, dy) from a stacked cell's center selects.
 * - Release in centre hub (always when all 4 corners filled; also when pointer didn't slide out) => cancel.
 * - Release in an empty corner => cancel.
 * - Release in an occupied corner => returns that InkId.
 */
export function resolveHoldPickerCorner(
  dx: number,
  dy: number,
  cellSize: number,
  drops: readonly ProgramDrop[]
): { hoveredInk: InkId | null; hoveringCancel: boolean } {
  const dist = Math.hypot(dx, dy);
  const allFour = drops.length >= 4;
  const cancelRadius = allFour
    ? Math.max(17, cellSize * 0.48)
    : Math.max(12, cellSize * 0.34);

  if (dist < cancelRadius) {
    return { hoveredInk: null, hoveringCancel: true };
  }

  let ink: InkId;
  if (dx < 0 && dy < 0) ink = 'G'; // TL
  else if (dx >= 0 && dy < 0) ink = 'V'; // TR
  else if (dx < 0 && dy >= 0) ink = 'O'; // BL
  else ink = 'K'; // BR

  const exists = drops.some((d) => d.ink === ink);
  if (exists) {
    return { hoveredInk: ink, hoveringCancel: false };
  }
  return { hoveredInk: null, hoveringCancel: true };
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
    const h = r * 1.15;
    ctx.moveTo(cx, cy - h);
    ctx.lineTo(cx + h * 1.05, cy + h * 0.85);
    ctx.lineTo(cx - h * 1.05, cy + h * 0.85);
    ctx.closePath();
  }
  if (mode === 'fill') ctx.fill();
  else ctx.stroke();
}

function blendedInkColor(cell: CellState): string {
  const hasB = cell.B > 0;
  const hasP = cell.P > 0;
  const hasY = cell.Y > 0;
  if (hasB && hasP && hasY) return '#27232A';
  if (hasB && hasY) return '#1E7A50';
  if (hasB && hasP) return '#6B3691';
  if (hasP && hasY) return '#D65C14';
  if (hasB) return PIGMENT_META.B.color;
  if (hasP) return PIGMENT_META.P.color;
  return PIGMENT_META.Y.color;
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

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Draw a single crisp wax barrier tile (warm translucent beeswax).
 */
function drawWaxCell(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const pad = Math.max(2, s * 0.075);
  const rx = x + pad;
  const ry = y + pad;
  const rw = s - pad * 2;
  const rh = s - pad * 2;
  const rad = Math.max(4, s * 0.14);

  ctx.save();
  ctx.fillStyle = 'rgba(105, 80, 32, 0.14)';
  roundRectPath(ctx, rx + 1, ry + 2, rw, rh, rad);
  ctx.fill();

  const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
  grad.addColorStop(0, '#EFE0B2');
  grad.addColorStop(0.55, '#E2CA88');
  grad.addColorStop(1, '#D3B56A');
  ctx.fillStyle = grad;
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.fill();

  ctx.clip();
  ctx.strokeStyle = 'rgba(130, 96, 36, 0.18)';
  ctx.lineWidth = 1.25;
  const step = Math.max(5, s * 0.18);
  for (let d = -rw; d < rw + rh; d += step) {
    ctx.beginPath();
    ctx.moveTo(rx + d, ry);
    ctx.lineTo(rx + d - rh * 0.6, ry + rh);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.strokeStyle = '#B59449';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(rx + rad, ry + 2);
  ctx.lineTo(rx + rw - rad, ry + 2);
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw 4 crisp L-shaped corner brackets inside a cell.
 * Distinct square geometry separates Targets visually from circular Live spots & dotted Previews.
 */
function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  colors: [string, string, string, string],
  lineWidth: number,
  alpha: number
) {
  const pad = Math.max(2.2, s * 0.095);
  const half = s * 0.5 - pad;
  const arm = Math.max(4.5, s * 0.195);
  const left = cx - half;
  const right = cx + half;
  const top = cy - half;
  const bottom = cy + half;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  ctx.strokeStyle = colors[0];
  ctx.beginPath();
  ctx.moveTo(left, top + arm);
  ctx.lineTo(left, top);
  ctx.lineTo(left + arm, top);
  ctx.stroke();

  ctx.strokeStyle = colors[1];
  ctx.beginPath();
  ctx.moveTo(right - arm, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + arm);
  ctx.stroke();

  ctx.strokeStyle = colors[2];
  ctx.beginPath();
  ctx.moveTo(right, bottom - arm);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right - arm, bottom);
  ctx.stroke();

  ctx.strokeStyle = colors[3];
  ctx.beginPath();
  ctx.moveTo(left + arm, bottom);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left, bottom - arm);
  ctx.stroke();

  ctx.restore();
}

function drawTargetGhost(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  target: CellState,
  matched: boolean,
  showLetterLabels: boolean
) {
  const present = PIGMENTS.filter((p) => target[p] > 0);
  if (present.length === 0) return;

  ctx.save();

  if (matched) {
    const pad = Math.max(2, s * 0.08);
    const box = s - pad * 2;
    roundRectPath(ctx, cx - box / 2, cy - box / 2, box, box, Math.max(4, s * 0.13));
    ctx.fillStyle = 'rgba(33, 115, 72, 0.09)';
    ctx.fill();

    drawCornerBrackets(
      ctx,
      cx,
      cy,
      s,
      ['#25794E', '#25794E', '#25794E', '#25794E'],
      Math.max(1.5, s * 0.044),
      0.58
    );
    ctx.restore();
    return;
  }

  const pad = Math.max(2.2, s * 0.095);
  const box = s - pad * 2;

  if (present.length === 1) {
    const p = present[0];
    const count = target[p];
    const meta = PIGMENT_META[p];
    const strokeCol = count >= 2 ? meta.deepColor : meta.color;

    roundRectPath(ctx, cx - box / 2, cy - box / 2, box, box, Math.max(3, s * 0.1));
    ctx.strokeStyle = strokeCol;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    drawCornerBrackets(
      ctx,
      cx,
      cy,
      s,
      [strokeCol, strokeCol, strokeCol, strokeCol],
      Math.max(1.9, s * 0.056),
      0.86
    );

    if (count >= 2) {
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = meta.deepColor;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3.5, 2.5]);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.305, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1.3;
      ctx.setLineDash([2.5, 2]);
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (showLetterLabels && s >= 20) {
      const fontSize = Math.max(12, Math.round(s * 0.34));
      ctx.globalAlpha = 0.96;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.92)';
      ctx.strokeText(p, cx, cy + 0.5);
      ctx.fillStyle = meta.deepColor;
      ctx.fillText(p, cx, cy + 0.5);
    } else {
      ctx.globalAlpha = count >= 2 ? 0.68 : 0.64;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1.5, s * 0.044);
      drawShape(ctx, meta.shape, cx, cy, s * 0.145, 'stroke');
    }

    if (count >= 2) {
      drawMultiplierBadge(ctx, cx + s * 0.3, cy - s * 0.3, `×${count}`, meta.deepColor, true);
    }
  } else {
    const c0 = PIGMENT_META[present[0]].color;
    const c1 = PIGMENT_META[present[1]].color;
    const c2 = present[2] ? PIGMENT_META[present[2]].color : c1;
    const cornerCols: [string, string, string, string] =
      present.length === 2 ? [c0, c1, c1, c0] : [c0, c1, c2, c0];

    roundRectPath(ctx, cx - box / 2, cy - box / 2, box, box, Math.max(3, s * 0.1));
    ctx.strokeStyle = 'rgba(92, 83, 70, 0.25)';
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    drawCornerBrackets(ctx, cx, cy, s, cornerCols, Math.max(2.0, s * 0.058), 0.9);

    ctx.setLineDash([]);
    if (showLetterLabels && s >= 20) {
      const code = present.join('');
      const fontSize = Math.max(10, Math.round(s * (code.length >= 3 ? 0.22 : 0.27)));
      ctx.globalAlpha = 0.96;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.94)';
      ctx.strokeText(code, cx, cy + 0.5);
      ctx.fillStyle = '#25201B';
      ctx.fillText(code, cx, cy + 0.5);
    } else {
      const offset = present.length === 2 ? s * 0.135 : s * 0.15;
      present.forEach((p, idx) => {
        const meta = PIGMENT_META[p];
        const angle =
          present.length === 2
            ? idx === 0
              ? Math.PI
              : 0
            : -Math.PI / 2 + idx * ((Math.PI * 2) / 3);
        const px = cx + Math.cos(angle) * offset;
        const py = cy + Math.sin(angle) * offset;
        ctx.globalAlpha = 0.78;
        ctx.strokeStyle = meta.deepColor;
        ctx.lineWidth = Math.max(1.45, s * 0.042);
        drawShape(ctx, meta.shape, px, py, s * 0.09, 'stroke');
      });
    }
  }

  ctx.restore();
}

function drawMatchedCheckBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.globalAlpha = 0.96;
  const tx = cx + s * 0.32;
  const ty = cy + s * 0.32;
  const r = Math.max(5.0, s * 0.112);
  ctx.beginPath();
  ctx.arc(tx, ty, r + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(tx, ty, r, 0, Math.PI * 2);
  ctx.fillStyle = '#1E7246';
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.4, s * 0.04);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(tx - r * 0.45, ty);
  ctx.lineTo(tx - r * 0.1, ty + r * 0.38);
  ctx.lineTo(tx + r * 0.48, ty - r * 0.38);
  ctx.stroke();
  ctx.restore();
}

function drawMultiplierBadge(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  label: string,
  color: string,
  outlined: boolean
) {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.font = '700 9.5px "JetBrains Mono", monospace';
  const w = 18;
  const h = 13;
  roundRectPath(ctx, bx - w / 2, by - h / 2, w, h, 4);
  if (outlined) {
    ctx.fillStyle = '#FAF7F0';
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.fillStyle = color;
  } else {
    ctx.fillStyle = color;
    ctx.fill();
    ctx.fillStyle = '#FAF7F0';
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx, by + 0.5);
  ctx.restore();
}

function drawLiveCellSpot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  cell: CellState,
  showLetterLabels: boolean,
  alpha = 1
) {
  const present = PIGMENTS.filter((p) => cell[p] > 0);
  if (present.length === 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;

  if (present.length === 1) {
    const p = present[0];
    const count = cell[p];
    const meta = PIGMENT_META[p];
    const isDeep = count >= 2;

    const bloomR = isDeep ? s * 0.37 : s * 0.305;
    const grad = ctx.createRadialGradient(cx, cy, bloomR * 0.15, cx, cy, bloomR);
    if (isDeep) {
      grad.addColorStop(0, meta.deepColor);
      grad.addColorStop(0.7, meta.color);
      grad.addColorStop(1, meta.lightFill);
    } else {
      grad.addColorStop(0, meta.color);
      grad.addColorStop(0.74, meta.color);
      grad.addColorStop(1, meta.lightFill);
    }
    ctx.beginPath();
    ctx.arc(cx, cy, bloomR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, isDeep ? s * 0.365 : s * 0.285, 0, Math.PI * 2);
    ctx.strokeStyle = isDeep ? meta.deepColor : meta.strokeColor;
    ctx.lineWidth = isDeep ? Math.max(2.0, s * 0.064) : Math.max(0.9, s * 0.032);
    ctx.stroke();

    if (isDeep) {
      ctx.beginPath();
      ctx.arc(cx, cy, s * 0.245, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.92)';
      ctx.lineWidth = Math.max(1.5, s * 0.048);
      ctx.stroke();
    }

    if (showLetterLabels && s >= 20) {
      const fontSize = Math.max(12, Math.round(s * 0.36));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = meta.deepColor;
      ctx.strokeText(p, cx, cy + 0.5);
      ctx.fillStyle = '#FAF7F0';
      ctx.fillText(p, cx, cy + 0.5);
    } else {
      ctx.fillStyle = '#FAF7F0';
      drawShape(ctx, meta.shape, cx, cy, isDeep ? s * 0.115 : s * 0.105, 'fill');
    }

    if (isDeep && s >= 22) {
      drawMultiplierBadge(ctx, cx + s * 0.3, cy - s * 0.3, `×${count}`, meta.deepColor, false);
    }
  } else {
    const blend = blendedInkColor(cell);
    const baseR = s * 0.31;

    const grad = ctx.createRadialGradient(cx - baseR * 0.15, cy - baseR * 0.15, 2, cx, cy, baseR);
    grad.addColorStop(0, blend);
    grad.addColorStop(0.84, blend);
    grad.addColorStop(1, 'rgba(35, 31, 38, 0.16)');

    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx - baseR * 0.28, cy - baseR * 0.28, baseR * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fill();

    if (showLetterLabels && s >= 20) {
      const code = present.map((p) => (cell[p] >= 2 ? `${p}²` : p)).join('');
      const fontSize = Math.max(9.5, Math.round(s * (code.length >= 3 ? 0.21 : 0.26)));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(24, 20, 26, 0.85)';
      ctx.strokeText(code, cx, cy + 0.5);
      ctx.fillStyle = '#FAF7F0';
      ctx.fillText(code, cx, cy + 0.5);
    } else {
      const orbit = present.length === 2 ? s * 0.12 : s * 0.14;
      const pipR = present.length === 2 ? s * 0.102 : s * 0.088;
      present.forEach((p, idx) => {
        const meta = PIGMENT_META[p];
        const angle =
          present.length === 2
            ? idx === 0
              ? Math.PI
              : 0
            : -Math.PI / 2 + idx * ((Math.PI * 2) / 3);
        const px = cx + Math.cos(angle) * orbit;
        const py = cy + Math.sin(angle) * orbit;

        ctx.beginPath();
        ctx.arc(px, py, pipR + 1.4, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();

        ctx.fillStyle = cell[p] >= 2 ? meta.deepColor : meta.color;
        drawShape(ctx, meta.shape, px, py, pipR * 0.92, 'fill');

        if (cell[p] >= 2) {
          ctx.strokeStyle = meta.deepColor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, pipR + 2.6, 0, Math.PI * 2);
          ctx.stroke();
        }
      });
    }
  }

  ctx.restore();
}

function drawPreviewLandingCell(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  cell: CellState,
  showLetterLabels: boolean
) {
  const present = PIGMENTS.filter((p) => cell[p] > 0);
  if (present.length === 0) return;

  ctx.save();
  if (present.length === 1) {
    const p = present[0];
    const meta = PIGMENT_META[p];
    const isDeep = cell[p] >= 2;
    const outerR = cellSize * (isDeep ? 0.335 : 0.265);

    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fillStyle = meta.lightFill;
    ctx.globalAlpha = 0.78;
    ctx.fill();

    ctx.setLineDash([2, 3]);
    ctx.lineCap = 'round';
    ctx.strokeStyle = isDeep ? meta.deepColor : meta.color;
    ctx.globalAlpha = 0.92;
    ctx.lineWidth = isDeep ? 2.1 : 1.65;
    ctx.stroke();

    if (isDeep) {
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.23, 0, Math.PI * 2);
      ctx.setLineDash([1.8, 2.6]);
      ctx.strokeStyle = meta.deepColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.setLineDash([]);
    if (showLetterLabels && cellSize >= 20) {
      ctx.globalAlpha = 0.95;
      ctx.font = `700 ${Math.max(10, Math.round(cellSize * 0.28))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = meta.deepColor;
      ctx.fillText(p, cx, cy + 0.5);
    } else {
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = isDeep ? meta.deepColor : meta.color;
      drawShape(ctx, meta.shape, cx, cy, cellSize * 0.088, 'fill');
    }

    if (isDeep && cellSize >= 24) {
      drawMultiplierBadge(
        ctx,
        cx + cellSize * 0.29,
        cy - cellSize * 0.29,
        `×${cell[p]}`,
        meta.deepColor,
        true
      );
    }
  } else {
    const ringR = cellSize * 0.29;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(250, 247, 240, 0.72)';
    ctx.globalAlpha = 0.92;
    ctx.fill();

    const segAngle = (Math.PI * 2) / present.length;
    ctx.lineCap = 'round';
    present.forEach((p, idx) => {
      const meta = PIGMENT_META[p];
      const a0 = -Math.PI / 2 + idx * segAngle + 0.14;
      const a1 = -Math.PI / 2 + (idx + 1) * segAngle - 0.14;
      ctx.beginPath();
      ctx.arc(cx, cy, ringR, a0, a1);
      ctx.setLineDash([2, 2.6]);
      ctx.strokeStyle = cell[p] >= 2 ? meta.deepColor : meta.color;
      ctx.globalAlpha = 0.94;
      ctx.lineWidth = 2.0;
      ctx.stroke();
    });

    ctx.setLineDash([]);
    if (showLetterLabels && cellSize >= 20) {
      const code = present.join('');
      ctx.globalAlpha = 0.94;
      ctx.font = `700 ${Math.max(9.5, Math.round(cellSize * 0.24))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#25201B';
      ctx.fillText(code, cx, cy + 0.5);
    } else {
      const offset = present.length === 2 ? cellSize * 0.105 : cellSize * 0.115;
      present.forEach((p, idx) => {
        const meta = PIGMENT_META[p];
        const angle =
          present.length === 2
            ? idx === 0
              ? Math.PI
              : 0
            : -Math.PI / 2 + idx * ((Math.PI * 2) / 3);
        const gx = cx + Math.cos(angle) * offset;
        const gy = cy + Math.sin(angle) * offset;
        ctx.globalAlpha = 0.92;
        ctx.fillStyle = cell[p] >= 2 ? meta.deepColor : meta.color;
        drawShape(ctx, meta.shape, gx, gy, cellSize * 0.072, 'fill');
      });
    }
  }
  ctx.restore();
}

function drawWashPreview(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  board: BoardState,
  run: RunAction,
  washResult: WashResult | null,
  showFullLandingPreview: boolean,
  showEdgeIndicator: boolean,
  showLetterLabels: boolean
) {
  const sMeta = SOLVENT_META[run.solvent];
  const { gridX, gridY, gridW, gridH, cellSize } = geom;

  ctx.save();

  if (showEdgeIndicator) {
    const barThickness = 3.5;
    ctx.fillStyle = sMeta.waveColor;
    ctx.globalAlpha = 0.84;
    if (run.dir === 'E') {
      roundRectPath(ctx, gridX - 4.5, gridY + 3, barThickness, gridH - 6, 1.75);
    } else if (run.dir === 'W') {
      roundRectPath(ctx, gridX + gridW + 1, gridY + 3, barThickness, gridH - 6, 1.75);
    } else if (run.dir === 'S') {
      roundRectPath(ctx, gridX + 3, gridY - 4.5, gridW - 6, barThickness, 1.75);
    } else {
      roundRectPath(ctx, gridX + 3, gridY + gridH + 1, gridW - 6, barThickness, 1.75);
    }
    ctx.fill();
  }

  if (showFullLandingPreview && washResult && washResult.motions.length > 0) {
    for (const m of washResult.motions) {
      if (m.actualSteps === 0) continue;
      const meta = PIGMENT_META[m.pigment];
      const x0 = gridX + (m.fromX + 0.5) * cellSize;
      const y0 = gridY + (m.fromY + 0.5) * cellSize;
      const x1 = gridX + (m.toX + 0.5) * cellSize;
      const y1 = gridY + (m.toY + 0.5) * cellSize;

      const perp = m.pigment === 'B' ? -3 : m.pigment === 'Y' ? 3 : 0;
      const ox = run.dir === 'S' || run.dir === 'N' ? perp : 0;
      const oy = run.dir === 'E' || run.dir === 'W' ? perp : 0;

      ctx.beginPath();
      ctx.moveTo(x0 + ox, y0 + oy);
      ctx.lineTo(x1 + ox, y1 + oy);
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = meta.color;
      ctx.globalAlpha = 0.52;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      if (m.hitWax) {
        const { dx, dy } = DIR_META[run.dir];
        const bx = x1 + dx * cellSize * 0.42;
        const by = y1 + dy * cellSize * 0.42;
        ctx.setLineDash([]);
        ctx.beginPath();
        if (dx !== 0) {
          ctx.moveTo(bx, by - cellSize * 0.22);
          ctx.lineTo(bx, by + cellSize * 0.22);
        } else {
          ctx.moveTo(bx - cellSize * 0.22, by);
          ctx.lineTo(bx + cellSize * 0.22, by);
        }
        ctx.strokeStyle = '#9C6D1F';
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
    }

    ctx.setLineDash([]);
    for (let y = 0; y < board.height; y++) {
      for (let x = 0; x < board.width; x++) {
        const nextC = washResult.nextBoard.cells[y * board.width + x];
        if (cellTotal(nextC) === 0) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawPreviewLandingCell(ctx, cx, cy, cellSize, nextC, showLetterLabels);
      }
    }
  }

  ctx.restore();
}

/**
 * Draw ghost drop rings for non-present drops on cells that do not currently hold a solid spot:
 * - Future drops (d.turn > playheadTurn): translucent dashed circular drop ring ("intention, not substance yet")
 * - Past drops (d.turn < playheadTurn): quiet dotted origin ring ("history — pigments have already travelled")
 * Solid = now; ghost = not now. Zero future paths or settled spots leak into the present.
 */
function drawGhostDropBodies(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  board: BoardState,
  drops: readonly ProgramDrop[],
  playheadTurn: number,
  selectedDropId: number | null,
  boardDrag: BoardDragVisual | null
) {
  if (drops.length === 0) return;
  const { gridX, gridY, cellSize } = geom;

  const byCell = new Map<string, ProgramDrop[]>();
  for (const d of drops) {
    if (d.turn === playheadTurn) continue;
    const key = `${d.x},${d.y}`;
    const arr = byCell.get(key) ?? [];
    arr.push(d);
    byCell.set(key, arr);
  }

  for (const cellDrops of byCell.values()) {
    const { x, y } = cellDrops[0];
    const idx = y * board.width + x;
    // Never draw a ghost body underneath a live solid spot — corner rings carry ghost identity cleanly.
    if (cellTotal(board.cells[idx]) > 0) continue;

    const cx = gridX + (x + 0.5) * cellSize;
    const cy = gridY + (y + 0.5) * cellSize;
    const futureDrops = cellDrops.filter((d) => d.turn > playheadTurn);
    const pastDrops = cellDrops.filter((d) => d.turn < playheadTurn);
    const selectedHere = cellDrops.find((d) => d.id === selectedDropId) ?? null;

    ctx.save();

    if (futureDrops.length > 0) {
      // Future drop(s): dashed translucent ghost drop ring
      const primary =
        (selectedHere && selectedHere.turn > playheadTurn ? selectedHere : futureDrops[0])!;
      const isDragged = boardDrag !== null && futureDrops.length === 1 && boardDrag.dropId === primary.id;
      const strokeCol =
        futureDrops.length === 1 ? INK_META[primary.ink].swatchColor : '#4D4438';
      const r = cellSize * 0.27;

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = strokeCol;
      ctx.globalAlpha = isDragged ? 0.06 : 0.12;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.setLineDash([3.5, 2.5]);
      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = isDragged ? 0.28 : 0.64;
      ctx.lineWidth = Math.max(1.4, cellSize * 0.044);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (pastDrops.length > 0) {
      // Past drop origin(s): quiet dotted hollow origin marker (no fill — history, not substance)
      const primary =
        (selectedHere && selectedHere.turn < playheadTurn ? selectedHere : pastDrops[0])!;
      const isDragged = boardDrag !== null && pastDrops.length === 1 && boardDrag.dropId === primary.id;
      const strokeCol =
        pastDrops.length === 1 ? INK_META[primary.ink].swatchColor : '#6B6052';
      const r = cellSize * 0.21;

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = strokeCol;
      ctx.globalAlpha = isDragged ? 0.2 : 0.42;
      ctx.lineWidth = Math.max(1.2, cellSize * 0.036);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }
}

/**
 * Draw fixed-corner identity markers on every cell where programme drop(s) originate.
 * Fixed corners across the entire game:
 *   Green  = Top-Left (TL)
 *   Purple = Top-Right (TR)
 *   Orange = Bottom-Left (BL)
 *   Black  = Bottom-Right (BR)
 * Visual distinction by playhead moment:
 *   - Present (d.turn === playheadTurn): SOLID filled ink jewel
 *   - Future  (d.turn > playheadTurn):   HOLLOW ink ring + faint centre pip (intention)
 *   - Past    (d.turn < playheadTurn):   PURE HOLLOW ink ring (spent origin / history)
 */
function drawDropOriginCorners(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drops: readonly ProgramDrop[],
  playheadTurn: number,
  selectedDropId: number | null,
  boardDrag: BoardDragVisual | null
) {
  if (drops.length === 0) return;
  const { gridX, gridY, cellSize } = geom;

  // Group drops by cell
  const byCell = new Map<string, ProgramDrop[]>();
  for (const d of drops) {
    const key = `${d.x},${d.y}`;
    const arr = byCell.get(key) ?? [];
    arr.push(d);
    byCell.set(key, arr);
  }

  for (const cellDrops of byCell.values()) {
    const { x, y } = cellDrops[0];
    const cx = gridX + (x + 0.5) * cellSize;
    const cy = gridY + (y + 0.5) * cellSize;
    const isStacked = cellDrops.length >= 2;
    const selectedInCell = cellDrops.find((d) => d.id === selectedDropId) ?? null;

    ctx.save();

    // Soft origin cradle around selected drop's cell (or subtle stack outline for 2+ inks)
    if (selectedInCell) {
      const inkCol = INK_META[selectedInCell.ink].swatchColor;
      const isGhostSel = selectedInCell.turn !== playheadTurn;
      const pad = 2;
      roundRectPath(
        ctx,
        gridX + x * cellSize + pad,
        gridY + y * cellSize + pad,
        cellSize - pad * 2,
        cellSize - pad * 2,
        Math.max(4, cellSize * 0.16)
      );
      ctx.fillStyle = inkCol;
      ctx.globalAlpha = isGhostSel ? 0.06 : 0.1;
      ctx.fill();

      ctx.globalAlpha = isGhostSel ? 0.85 : 0.96;
      ctx.strokeStyle = inkCol;
      ctx.lineWidth = 2.2;
      if (selectedInCell.turn > playheadTurn) {
        ctx.setLineDash([4, 2.5]);
      } else if (selectedInCell.turn < playheadTurn) {
        ctx.setLineDash([2, 2.5]);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (isStacked) {
      const pad = 2.5;
      roundRectPath(
        ctx,
        gridX + x * cellSize + pad,
        gridY + y * cellSize + pad,
        cellSize - pad * 2,
        cellSize - pad * 2,
        Math.max(4, cellSize * 0.16)
      );
      ctx.strokeStyle = 'rgba(78, 66, 48, 0.34)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([2.5, 2.5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Draw each drop's fixed corner marker (TL=G, TR=V, BL=O, BR=K)
    const cornerOffset = cellSize * 0.325;
    const baseR = Math.max(3.6, Math.min(5.8, cellSize * 0.135));

    for (const d of cellDrops) {
      const corner = INK_CORNER[d.ink];
      const inkMeta = INK_META[d.ink];
      const isSelected = d.id === selectedDropId;
      const isBeingDragged = boardDrag !== null && boardDrag.dropId === d.id;
      const isPresent = d.turn === playheadTurn;
      const isFuture = d.turn > playheadTurn;

      const px = cx + corner.dx * cornerOffset;
      const py = cy + corner.dy * cornerOffset;
      const r = isSelected ? baseR * 1.28 : baseR;

      // Crisp paper halo so corner marker stays legible over spots or brackets
      ctx.globalAlpha = isBeingDragged ? 0.34 : isPresent ? 0.98 : 0.92;
      ctx.beginPath();
      ctx.arc(px, py, r + 1.5, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();

      if (isPresent) {
        // PRESENT (NOW): Solid filled ink corner jewel
        ctx.globalAlpha = isBeingDragged ? 0.38 : 0.98;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = inkMeta.swatchColor;
        ctx.fill();

        if (isSelected) {
          ctx.beginPath();
          ctx.arc(px, py, r * 0.42, 0, Math.PI * 2);
          ctx.fillStyle = '#FAF7F0';
          ctx.fill();
        }
      } else if (isFuture) {
        // FUTURE GHOST: Crisp hollow ink ring + faint centre pinpoint (scheduled, not placed yet)
        ctx.globalAlpha = isBeingDragged ? 0.32 : isSelected ? 0.98 : 0.88;
        ctx.beginPath();
        ctx.arc(px, py, r - 0.35, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.strokeStyle = inkMeta.swatchColor;
        ctx.lineWidth = isSelected ? 2.1 : 1.7;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.3, r * 0.34), 0, Math.PI * 2);
        ctx.fillStyle = inkMeta.swatchColor;
        ctx.globalAlpha = isBeingDragged ? 0.25 : 0.65;
        ctx.fill();
      } else {
        // PAST GHOST: Pure hollow origin ring (history, pigments already travelled)
        ctx.globalAlpha = isBeingDragged ? 0.28 : isSelected ? 0.92 : 0.72;
        ctx.beginPath();
        ctx.arc(px, py, r - 0.45, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.strokeStyle = inkMeta.swatchColor;
        ctx.lineWidth = isSelected ? 2.0 : 1.55;
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

/**
 * Draw active board drop drag overlay (ghost origin + lifted snapped destination reticle).
 */
function drawBoardDragOverlay(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drag: BoardDragVisual
) {
  const { gridX, gridY, cellSize } = geom;
  const inkMeta = INK_META[drag.ink];

  ctx.save();

  // Origin dotted ghost
  if (drag.fromX !== drag.toX || drag.fromY !== drag.toY) {
    const ox = gridX + (drag.fromX + 0.5) * cellSize;
    const oy = gridY + (drag.fromY + 0.5) * cellSize;
    ctx.beginPath();
    ctx.arc(ox, oy, cellSize * 0.24, 0, Math.PI * 2);
    ctx.strokeStyle = inkMeta.swatchColor;
    ctx.globalAlpha = 0.4;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Target snapped cell highlight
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
 * Draw press-and-hold stacked-cell selector:
 * - 'charging': crisp radial progress ring around the cell (80..350ms)
 * - 'expanded': coloured corners expand into 4 spacious quadrants around the cell;
 *   slide to an occupied colour quadrant and release to select directly, or release
 *   in an empty corner / centre hub to cancel.
 */
function drawHoldPickerOverlay(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  cssW: number,
  cssH: number,
  picker: HoldPickerVisual,
  playheadTurn: number,
  now: number
) {
  const { gridX, gridY, cellSize } = geom;
  const rawCx = gridX + (picker.cellX + 0.5) * cellSize;
  const rawCy = gridY + (picker.cellY + 0.5) * cellSize;

  ctx.save();

  if (picker.phase === 'charging') {
    const p = Math.max(0, Math.min(1, picker.chargeProgress));
    const ringR = cellSize * (0.48 + p * 0.16);

    // Subtle expanding halo
    ctx.beginPath();
    ctx.arc(rawCx, rawCy, ringR, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(37, 32, 27, 0.16)';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Sweeping radial fill progress arc
    ctx.beginPath();
    ctx.arc(rawCx, rawCy, ringR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
    ctx.strokeStyle = '#25201B';
    ctx.lineWidth = 3.2;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Gently swell occupied corner pips toward their quadrants
    const swell = cellSize * (0.325 + p * 0.16);
    for (const d of picker.drops) {
      const c = INK_CORNER[d.ink];
      const px = rawCx + c.dx * swell;
      const py = rawCy + c.dy * swell;
      const r = Math.max(4.5, cellSize * (0.145 + p * 0.065));
      ctx.beginPath();
      ctx.arc(px, py, r + 1.8, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();
      if (d.turn === playheadTurn) {
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = INK_META[d.ink].swatchColor;
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(px, py, r - 0.5, 0, Math.PI * 2);
        ctx.strokeStyle = INK_META[d.ink].swatchColor;
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }

    ctx.restore();
    return;
  }

  // EXPANDED QUADRANT PICKER
  const openT = easeOutCubic(Math.min(1, (now - picker.expandedAt) / 135));
  const outerR = Math.max(58, Math.min(72, cellSize * 1.92));
  const petalW = Math.max(50, Math.min(62, cellSize * 1.56)) * (0.62 + 0.38 * openT);
  const petalH = Math.max(42, Math.min(52, cellSize * 1.32)) * (0.62 + 0.38 * openT);
  const gap = Math.max(7, cellSize * 0.22) * openT;

  // Keep the expanded quadrants visually inside the canvas even on edge cells (A1, I9)
  const padBound = petalW + gap + 8;
  const padBoundY = petalH + gap + 8;
  const cx = Math.max(padBound, Math.min(cssW - padBound, rawCx));
  const cy = Math.max(padBoundY, Math.min(cssH - padBoundY, rawCy));

  // Soft translucent scrim focusing attention on the stacked cell
  ctx.fillStyle = `rgba(37, 32, 27, ${0.14 * openT})`;
  ctx.fillRect(0, 0, cssW, cssH);

  // Soft radial paper halo behind the 4 quadrants
  const haloR = outerR * 1.28 * openT;
  const haloGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, Math.max(10, haloR));
  haloGrad.addColorStop(0, 'rgba(250, 247, 240, 0.96)');
  haloGrad.addColorStop(0.76, 'rgba(250, 247, 240, 0.84)');
  haloGrad.addColorStop(1, 'rgba(250, 247, 240, 0)');
  ctx.fillStyle = haloGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(10, haloR), 0, Math.PI * 2);
  ctx.fill();

  const allFour = picker.drops.length >= 4;

  // Draw all 4 fixed quadrants: TL=G, TR=V, BL=O, BR=K
  for (const inkId of CORNER_INK_ORDER) {
    const corner = INK_CORNER[inkId];
    const inkMeta = INK_META[inkId];
    const drop = picker.drops.find((d) => d.ink === inkId) ?? null;
    const isHovered = picker.hoveredInk === inkId;

    const qx = corner.dx < 0 ? cx - gap - petalW : cx + gap;
    const qy = corner.dy < 0 ? cy - gap - petalH : cy + gap;
    const scale = isHovered ? 1.07 : 1;
    const w = petalW * scale;
    const h = petalH * scale;
    const drawX = corner.dx < 0 ? qx - (w - petalW) : qx;
    const drawY = corner.dy < 0 ? qy - (h - petalH) : qy;
    const qCenterX = drawX + w / 2;
    const qCenterY = drawY + h / 2;

    if (drop) {
      const isGhost = drop.turn !== playheadTurn;
      // Drop shadow
      ctx.save();
      ctx.shadowColor = isHovered ? 'rgba(25, 20, 14, 0.34)' : 'rgba(25, 20, 14, 0.18)';
      ctx.shadowBlur = isHovered ? 14 : 7;
      ctx.shadowOffsetY = isHovered ? 4 : 2;

      roundRectPath(ctx, drawX, drawY, w, h, 11);
      ctx.fillStyle = inkMeta.swatchColor;
      ctx.globalAlpha = isHovered ? 1 : isGhost ? 0.78 : 0.94;
      ctx.fill();
      ctx.restore();

      // Crisp border (dashed for ghost drops, solid for present)
      roundRectPath(ctx, drawX, drawY, w, h, 11);
      ctx.strokeStyle = isHovered ? '#FFFFFF' : 'rgba(250, 247, 240, 0.78)';
      ctx.lineWidth = isHovered ? 2.6 : 1.5;
      if (isGhost && !isHovered) ctx.setLineDash([4, 2.5]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ink name + turn tag
      ctx.fillStyle = '#FAF7F0';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${isHovered ? 12 : 11}px "DM Sans", sans-serif`;
      ctx.fillText(inkMeta.name, qCenterX, qCenterY - 7);

      ctx.font = `600 9.5px "JetBrains Mono", monospace`;
      ctx.fillStyle = 'rgba(250, 247, 240, 0.9)';
      const momentTag =
        drop.turn === playheadTurn ? 'Now' : drop.turn < playheadTurn ? 'Past' : 'Next';
      ctx.fillText(`T${drop.turn + 1} · ${momentTag}`, qCenterX, qCenterY + 8);
    } else {
      // Empty corner -> cancel target
      const emptyHover =
        picker.hoveringCancel &&
        Math.hypot(picker.pointerDx, picker.pointerDy) >= Math.max(12, cellSize * 0.34) &&
        ((corner.dx < 0 && picker.pointerDx < 0) || (corner.dx > 0 && picker.pointerDx >= 0)) &&
        ((corner.dy < 0 && picker.pointerDy < 0) || (corner.dy > 0 && picker.pointerDy >= 0));

      roundRectPath(ctx, drawX, drawY, w, h, 11);
      ctx.fillStyle = emptyHover ? 'rgba(130, 116, 94, 0.24)' : 'rgba(245, 240, 229, 0.78)';
      ctx.fill();
      ctx.strokeStyle = emptyHover ? 'rgba(92, 83, 70, 0.7)' : 'rgba(116, 103, 82, 0.32)';
      ctx.lineWidth = emptyHover ? 1.8 : 1.2;
      ctx.setLineDash([3.5, 3]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = emptyHover ? '#25201B' : 'rgba(92, 83, 70, 0.56)';
      ctx.font = '600 9.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(emptyHover ? 'Cancel' : '—', qCenterX, qCenterY);
    }
  }

  // Centre hub (explicit cancel hub when all 4 corners are filled or finger rests in center)
  const hubR = allFour ? Math.max(16, cellSize * 0.44) : Math.max(12, cellSize * 0.32);
  const centerHover =
    picker.hoveringCancel &&
    Math.hypot(picker.pointerDx, picker.pointerDy) <
      (allFour ? Math.max(17, cellSize * 0.48) : Math.max(12, cellSize * 0.34));

  ctx.beginPath();
  ctx.arc(cx, cy, hubR, 0, Math.PI * 2);
  ctx.fillStyle = centerHover ? '#25201B' : '#FAF7F0';
  ctx.fill();
  ctx.strokeStyle = centerHover ? '#25201B' : 'rgba(92, 83, 70, 0.48)';
  ctx.lineWidth = 1.8;
  ctx.stroke();

  ctx.fillStyle = centerHover ? '#FAF7F0' : '#5C5346';
  ctx.font = `700 ${allFour ? 12 : 11}px "DM Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('×', cx, cy + 0.5);

  ctx.restore();
}

function drawAnimatedWashTint(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  anim: ActiveWashAnimation,
  now: number
) {
  const { gridX, gridY, gridW, gridH } = geom;
  const elapsed = Math.max(0, now - anim.startTime);
  const sweepT = Math.min(1, elapsed / anim.sweepDurationMs);
  const fadeT =
    elapsed <= anim.sweepDurationMs
      ? 0
      : Math.min(1, (elapsed - anim.sweepDurationMs) / anim.fadeDurationMs);
  const frontAlpha = (1 - fadeT) * 0.72;
  if (frontAlpha <= 0.01) return;

  const sMeta = SOLVENT_META[anim.run.solvent];
  const frontEase = easeOutCubic(sweepT);

  ctx.save();
  ctx.globalAlpha = frontAlpha;
  ctx.fillStyle = sMeta.tint;
  if (anim.run.dir === 'E') {
    ctx.fillRect(gridX, gridY, gridW * frontEase, gridH);
  } else if (anim.run.dir === 'W') {
    const w = gridW * frontEase;
    ctx.fillRect(gridX + gridW - w, gridY, w, gridH);
  } else if (anim.run.dir === 'S') {
    ctx.fillRect(gridX, gridY, gridW, gridH * frontEase);
  } else {
    const h = gridH * frontEase;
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
  ctx.globalAlpha = alpha * 0.65;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}

function drawAnimatedWash(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  anim: ActiveWashAnimation,
  showLetterLabels: boolean,
  now: number
) {
  const { gridX, gridY, gridW, gridH, cellSize } = geom;
  const elapsed = Math.max(0, now - anim.startTime);
  const sweepT = Math.min(1, elapsed / anim.sweepDurationMs);
  const fadeT =
    elapsed <= anim.sweepDurationMs
      ? 0
      : Math.min(1, (elapsed - anim.sweepDurationMs) / anim.fadeDurationMs);

  const sMeta = SOLVENT_META[anim.run.solvent];
  const cols = anim.nextBoard.width;
  const rows = anim.nextBoard.height;

  ctx.save();
  const frontAlpha = 1 - fadeT;
  if (frontAlpha > 0.01) {
    const frontEase = easeOutCubic(sweepT);
    if (anim.run.dir === 'E') {
      const w = gridW * frontEase;
      drawMeniscusLine(ctx, gridX + w, gridY, gridX + w, gridY + gridH, sMeta.waveColor, frontAlpha);
    } else if (anim.run.dir === 'W') {
      const w = gridW * frontEase;
      drawMeniscusLine(
        ctx,
        gridX + gridW - w,
        gridY,
        gridX + gridW - w,
        gridY + gridH,
        sMeta.waveColor,
        frontAlpha
      );
    } else if (anim.run.dir === 'S') {
      const h = gridH * frontEase;
      drawMeniscusLine(ctx, gridX, gridY + h, gridX + gridW, gridY + h, sMeta.waveColor, frontAlpha);
    } else {
      const h = gridH * frontEase;
      drawMeniscusLine(
        ctx,
        gridX,
        gridY + gridH - h,
        gridX + gridW,
        gridY + gridH - h,
        sMeta.waveColor,
        frontAlpha
      );
    }
  }
  ctx.restore();

  const trailAlpha = (1 - easeOutCubic(fadeT)) * 0.42;
  const movingSpots: Array<{
    pigment: Pigment;
    count: number;
    px: number;
    py: number;
    progress: number;
    hitWax: boolean;
  }> = [];

  for (const m of anim.motions) {
    const startFrac =
      anim.run.dir === 'E'
        ? m.fromX / cols
        : anim.run.dir === 'W'
          ? (cols - 1 - m.fromX) / cols
          : anim.run.dir === 'S'
            ? m.fromY / rows
            : (rows - 1 - m.fromY) / rows;

    const triggerT = startFrac * 0.35;
    const localRaw = sweepT <= triggerT ? 0 : Math.min(1, (sweepT - triggerT) / (1 - triggerT));
    const localP = easeOutCubic(localRaw);

    const x0 = gridX + (m.fromX + 0.5) * cellSize;
    const y0 = gridY + (m.fromY + 0.5) * cellSize;
    const x1 = gridX + (m.toX + 0.5) * cellSize;
    const y1 = gridY + (m.toY + 0.5) * cellSize;
    const curX = x0 + (x1 - x0) * localP;
    const curY = y0 + (y1 - y0) * localP;

    if (m.actualSteps > 0 && trailAlpha > 0.01 && localP > 0.01) {
      const meta = PIGMENT_META[m.pigment];
      ctx.save();
      const grad = ctx.createLinearGradient(x0, y0, curX, curY);
      grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
      grad.addColorStop(0.25, meta.lightFill);
      grad.addColorStop(1, meta.color);
      ctx.globalAlpha = trailAlpha;
      ctx.strokeStyle = grad;
      ctx.lineWidth = cellSize * (m.count >= 2 ? 0.42 : 0.3);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(curX, curY);
      ctx.stroke();
      ctx.restore();
    }

    movingSpots.push({
      pigment: m.pigment,
      count: m.count,
      px: curX,
      py: curY,
      progress: localP,
      hitWax: m.hitWax,
    });
  }

  if (sweepT < 1) {
    for (const ms of movingSpots) {
      const fakeCell: CellState = { B: 0, P: 0, Y: 0 };
      fakeCell[ms.pigment] = ms.count;
      drawLiveCellSpot(ctx, ms.px, ms.py, cellSize, fakeCell, showLetterLabels, 0.92);

      if (ms.hitWax && ms.progress > 0.85) {
        const pulse = (ms.progress - 0.85) / 0.15;
        ctx.save();
        ctx.beginPath();
        ctx.arc(ms.px, ms.py, cellSize * (0.3 + pulse * 0.16), 0, Math.PI * 2);
        ctx.strokeStyle = '#B59449';
        ctx.globalAlpha = (1 - pulse) * 0.7;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
    }
  } else {
    const settledBoard = anim.postTurnBoard ?? anim.nextBoard;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = settledBoard.cells[y * cols + x];
        if (cellTotal(c) === 0) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawLiveCellSpot(ctx, cx, cy, cellSize, c, showLetterLabels, 1);

        if ((c.B >= 2 || c.P >= 2 || c.Y >= 2) && fadeT < 0.85) {
          const p: Pigment = c.B >= 2 ? 'B' : c.P >= 2 ? 'P' : 'Y';
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, cellSize * (0.34 + fadeT * 0.22), 0, Math.PI * 2);
          ctx.strokeStyle = PIGMENT_META[p].deepColor;
          ctx.globalAlpha = (1 - fadeT / 0.85) * 0.55;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }
}

function drawGhostPinOverlay(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  pin: GhostPin,
  previewRun: RunAction | null,
  ghostWashResult: WashResult | null,
  showLetterLabels: boolean
) {
  const { gridX, gridY, cellSize } = geom;
  const px = gridX + (pin.x + 0.5) * cellSize;
  const py = gridY + (pin.y + 0.5) * cellSize;
  const inkMeta = INK_META[pin.ink];

  ctx.save();

  if (ghostWashResult && previewRun) {
    for (const m of ghostWashResult.motions) {
      const meta = PIGMENT_META[m.pigment];
      const x0 = gridX + (m.fromX + 0.5) * cellSize;
      const y0 = gridY + (m.fromY + 0.5) * cellSize;
      const x1 = gridX + (m.toX + 0.5) * cellSize;
      const y1 = gridY + (m.toY + 0.5) * cellSize;

      const perp = m.pigment === 'B' ? -2.5 : m.pigment === 'Y' ? 2.5 : 0;
      const ox = previewRun.dir === 'S' || previewRun.dir === 'N' ? perp : 0;
      const oy = previewRun.dir === 'E' || previewRun.dir === 'W' ? perp : 0;

      if (m.actualSteps > 0) {
        ctx.beginPath();
        ctx.moveTo(x0 + ox, y0 + oy);
        ctx.lineTo(x1 + ox, y1 + oy);
        ctx.setLineDash([2, 3.5]);
        ctx.strokeStyle = meta.color;
        ctx.globalAlpha = 0.48;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    ctx.setLineDash([]);
    const nb = ghostWashResult.nextBoard;
    for (let y = 0; y < nb.height; y++) {
      for (let x = 0; x < nb.width; x++) {
        const c = nb.cells[y * nb.width + x];
        if (cellTotal(c) === 0) continue;
        drawPreviewLandingCell(
          ctx,
          gridX + (x + 0.5) * cellSize,
          gridY + (y + 0.5) * cellSize,
          cellSize,
          c,
          showLetterLabels
        );
      }
    }
  }

  ctx.setLineDash([3.5, 2.5]);
  ctx.beginPath();
  ctx.arc(px, py, cellSize * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = inkMeta.swatchColor;
  ctx.globalAlpha = 0.22;
  ctx.fill();
  ctx.strokeStyle = inkMeta.swatchColor;
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([]);

  if (cellSize >= 24) {
    drawMultiplierBadge(ctx, px - cellSize * 0.29, py - cellSize * 0.29, '?', '#5C4D34', true);
  }

  ctx.restore();
}

/**
 * Main chromatography paper renderer (High-DPI canvas).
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

  // 1. Warm cotton chromatography filter paper background
  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, cssW, cssH);

  const paperGrad = ctx.createRadialGradient(
    cssW * 0.35,
    cssH * 0.25,
    10,
    cssW * 0.5,
    cssH * 0.5,
    cssW * 0.85
  );
  paperGrad.addColorStop(0, 'rgba(255, 253, 248, 0.55)');
  paperGrad.addColorStop(1, 'rgba(226, 216, 196, 0.28)');
  ctx.fillStyle = paperGrad;
  ctx.fillRect(0, 0, cssW, cssH);

  // 1b. Wet-paper solvent tint drawn UNDER grid lines and target rings
  if (opts.animation) {
    drawAnimatedWashTint(ctx, geom, opts.animation, opts.now);
  }

  ctx.strokeStyle = opts.isSolved ? 'rgba(37, 121, 78, 0.42)' : 'rgba(116, 103, 82, 0.28)';
  ctx.lineWidth = opts.isSolved ? 1.5 : 1;
  ctx.strokeRect(gridX + 0.5, gridY + 0.5, gridW - 1, gridH - 1);

  // 2. Woven cellulose grid lines & center registration dots
  ctx.strokeStyle = 'rgba(116, 103, 82, 0.16)';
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

  ctx.fillStyle = 'rgba(116, 103, 82, 0.22)';
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (opts.board.wax[y * cols + x]) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      ctx.beginPath();
      ctx.arc(cx, cy, 1.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 3. Quiet coordinate axis labels
  const selectedDrop =
    opts.selectedDropId !== null
      ? opts.programDrops.find((d) => d.id === opts.selectedDropId) ?? null
      : null;
  const focusCell =
    (opts.boardDrag ? { x: opts.boardDrag.toX, y: opts.boardDrag.toY } : null) ??
    opts.hoverCell ??
    (selectedDrop ? { x: selectedDrop.x, y: selectedDrop.y } : null) ??
    opts.ghostPin ??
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

  // 4. Wax barriers
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (opts.board.wax[y * cols + x]) {
        drawWaxCell(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
      }
    }
  }

  // 5. Target markers (square corner brackets)
  const activeBoard = opts.animation ? opts.animation.nextBoard : opts.board;
  const matchedCoords: Array<{ cx: number; cy: number }> = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const tCell = opts.targetBoard.cells[idx];
      if (cellTotal(tCell) === 0) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      const matched = !opts.animation && cellsEqual(activeBoard.cells[idx], tCell);
      drawTargetGhost(ctx, cx, cy, cellSize, tCell, matched, opts.showLetterLabels);
      if (matched) matchedCoords.push({ cx, cy });
    }
  }

  // 6. Strictly one-step wash preview for the playhead's current moment ONLY
  if (!opts.animation && !opts.isSolved && opts.previewRun) {
    drawWashPreview(
      ctx,
      geom,
      opts.board,
      opts.previewRun,
      opts.previewResult,
      opts.showFullLandingPreview,
      Boolean(opts.showEdgeIndicator),
      opts.showLetterLabels
    );
  }

  // 6b. Past & future drop ghosts (translucent dashed / dotted bodies on cells with no solid spot)
  if (!opts.animation && opts.programDrops.length > 0) {
    drawGhostDropBodies(
      ctx,
      geom,
      opts.board,
      opts.programDrops,
      opts.playheadTurn,
      opts.selectedDropId,
      opts.boardDrag ?? null
    );
  }

  // 7. Present-moment SOLID spots OR active wash animation
  if (opts.animation) {
    drawAnimatedWash(ctx, geom, opts.animation, opts.showLetterLabels, opts.now);
  } else {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = opts.board.cells[y * cols + x];
        if (cellTotal(c) === 0) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawLiveCellSpot(ctx, cx, cy, cellSize, c, opts.showLetterLabels, 1);
      }
    }
  }

  // 7a. Matched checkmarks cleanly ON TOP of live solid spots
  if (!opts.animation) {
    for (const pos of matchedCoords) {
      drawMatchedCheckBadge(ctx, pos.cx, pos.cy, cellSize);
    }
  }

  // 7b. Fixed corner identity markers (TL=G, TR=V, BL=O, BR=K): solid = now, hollow = ghost
  if (!opts.animation && opts.programDrops.length > 0) {
    drawDropOriginCorners(
      ctx,
      geom,
      opts.programDrops,
      opts.playheadTurn,
      opts.selectedDropId,
      opts.boardDrag ?? null
    );
  }

  // 7c. Translucent Ghost-Drop Planning Pin (zero-panel decision tool)
  if (!opts.animation && !opts.isSolved && opts.ghostPin) {
    drawGhostPinOverlay(
      ctx,
      geom,
      opts.ghostPin,
      opts.previewRun,
      opts.ghostWashResult ?? null,
      opts.showLetterLabels
    );
  }

  // 7d. Board drop drag visual
  if (!opts.animation && opts.boardDrag) {
    drawBoardDragOverlay(ctx, geom, opts.boardDrag);
  }

  // 8. Dot placement ripples
  for (const rip of opts.ripples) {
    const t = (opts.now - rip.startTime) / rip.durationMs;
    if (t < 0 || t > 1) continue;
    const cx = gridX + (rip.x + 0.5) * cellSize;
    const cy = gridY + (rip.y + 0.5) * cellSize;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * (0.2 + easeOutCubic(t) * 0.32), 0, Math.PI * 2);
    ctx.strokeStyle = rip.color;
    ctx.globalAlpha = (1 - t) * 0.6;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  // 9. Desktop hover reticle
  if (!opts.animation && !opts.boardDrag && !opts.holdPicker && opts.hoverCell) {
    const { x, y } = opts.hoverCell;
    const idx = y * cols + x;
    const cx = gridX + (x + 0.5) * cellSize;
    const cy = gridY + (y + 0.5) * cellSize;

    ctx.save();
    if (opts.board.wax[idx]) {
      ctx.strokeStyle = 'rgba(160, 72, 42, 0.55)';
      ctx.lineWidth = 1.6;
      const r = cellSize * 0.18;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
    } else if (!opts.isSolved) {
      const inkMeta = INK_META[opts.selectedInk];
      const isPin = Boolean(opts.ghostPinMode);
      const isSelect = Boolean(opts.selectToolActive);
      if (!isSelect) {
        ctx.fillStyle = isPin ? '#7A6340' : inkMeta.swatchColor;
        ctx.globalAlpha = isPin ? 0.15 : 0.18;
        ctx.beginPath();
        ctx.arc(cx, cy, cellSize * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.72;
      ctx.strokeStyle = isSelect ? '#5C5346' : isPin ? '#7A6340' : inkMeta.swatchColor;
      ctx.lineWidth = 1.5;
      if (isPin || isSelect) ctx.setLineDash([4, 3]);
      ctx.strokeRect(
        gridX + x * cellSize + 1.5,
        gridY + y * cellSize + 1.5,
        cellSize - 3,
        cellSize - 3
      );
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  // 9b. Amber dashed frame when washes are queued ahead of the playhead
  if (opts.isInspectingEarlierTurn && !opts.isSolved) {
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
      ctx.strokeStyle = '#25794E';
      ctx.globalAlpha = (1 - t) * 0.55;
      ctx.lineWidth = 4;
      ctx.strokeRect(gridX + 2, gridY + 2, gridW - 4, gridH - 4);
      ctx.restore();
    }
  }

  // 11. Press-and-hold stacked-cell quadrant selector (ALWAYS topmost layer on paper!)
  if (!opts.animation && opts.holdPicker) {
    drawHoldPickerOverlay(ctx, geom, cssW, cssH, opts.holdPicker, opts.playheadTurn, opts.now);
  }

  ctx.restore();
  return geom;
}

export function renderTargetMiniCanvas(
  canvas: HTMLCanvasElement,
  targetBoard: BoardState,
  showLetterLabels: boolean
): void {
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const cssW = canvas.clientWidth;
  const cssH = canvas.clientHeight;
  if (cssW <= 0 || cssH <= 0) return;
  const targetW = Math.round(cssW * dpr);
  const targetH = Math.round(cssH * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  const cols = targetBoard.width;
  const rows = targetBoard.height;
  const pad = 5;
  const cellSize = Math.floor(Math.min((cssW - pad * 2) / cols, (cssH - pad * 2) / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const gridX = Math.floor((cssW - gridW) / 2);
  const gridY = Math.floor((cssH - gridH) / 2);

  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, cssW, cssH);

  ctx.strokeStyle = 'rgba(130, 118, 98, 0.14)';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(gridX + 0.5, gridY + 0.5, gridW - 1, gridH - 1);
  for (let i = 1; i < cols; i++) {
    ctx.beginPath();
    ctx.moveTo(gridX + i * cellSize + 0.5, gridY);
    ctx.lineTo(gridX + i * cellSize + 0.5, gridY + gridH);
    ctx.stroke();
  }
  for (let j = 1; j < rows; j++) {
    ctx.beginPath();
    ctx.moveTo(gridX, gridY + j * cellSize + 0.5);
    ctx.lineTo(gridX + gridW, gridY + j * cellSize + 0.5);
    ctx.stroke();
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      if (targetBoard.wax[idx]) {
        drawWaxCell(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
        continue;
      }
      const c = targetBoard.cells[idx];
      if (cellTotal(c) === 0) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      drawLiveCellSpot(ctx, cx, cy, cellSize, c, showLetterLabels, 1);
    }
  }

  ctx.restore();
}
