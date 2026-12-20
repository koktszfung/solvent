import {
  BoardState,
  CellState,
  DIR_META,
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

export interface ActiveWashAnimation {
  run: RunAction;
  motions: PigmentMotion[];
  nextBoard: BoardState;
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

export interface RenderOptions {
  board: BoardState;
  targetBoard: BoardState;
  hoverCell: { x: number; y: number } | null;
  selectedInk: InkId;
  previewRun: RunAction | null;
  previewResult: WashResult | null;
  showFullLandingPreview: boolean;
  showLetterLabels: boolean;
  animation: ActiveWashAnimation | null;
  ripples: DotRipple[];
  now: number;
  solvedPulseAt: number | null;
  isSolved: boolean;
  /** Translucent non-committing ghost planning pin ("what if I drop here?") */
  ghostPin?: GhostPin | null;
  /** Predicted single-drop wash separation for the ghost pin (null when Mastery-locked) */
  ghostWashResult?: WashResult | null;
  /** True when user is in Ghost Pin placement mode */
  ghostPinMode?: boolean;
  /** Highlighted cell of a timeline dot node currently being edited */
  editingDotCell?: { x: number; y: number; ink: InkId } | null;
  /** True when timeline playhead is rewound earlier than the end of the program */
  isRewound?: boolean;
  /** True when solvent edge meniscus indicator should be shown (ink on sheet, aiming, or pin) */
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
  const pad = Math.max(22, Math.round(Math.min(cssWidth, cssHeight) * 0.056));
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
  // Soft contact shadow
  ctx.fillStyle = 'rgba(105, 80, 32, 0.14)';
  roundRectPath(ctx, rx + 1, ry + 2, rw, rh, rad);
  ctx.fill();

  // Warm beeswax body
  const grad = ctx.createLinearGradient(rx, ry, rx + rw, ry + rh);
  grad.addColorStop(0, '#EFE0B2');
  grad.addColorStop(0.55, '#E2CA88');
  grad.addColorStop(1, '#D3B56A');
  ctx.fillStyle = grad;
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.fill();

  // Subtle diagonal wax hatching clipped inside block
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

  // Crisp beveled beeswax border
  ctx.save();
  roundRectPath(ctx, rx, ry, rw, rh, rad);
  ctx.strokeStyle = '#B59449';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Top-left specular glint
  ctx.beginPath();
  ctx.moveTo(rx + rad, ry + 2);
  ctx.lineTo(rx + rw - rad, ry + 2);
  ctx.strokeStyle = 'rgba(255, 252, 240, 0.72)';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.restore();
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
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
  colors: [string, string, string, string], // [TL, TR, BR, BL]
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

  // Top-left
  ctx.strokeStyle = colors[0];
  ctx.beginPath();
  ctx.moveTo(left, top + arm);
  ctx.lineTo(left, top);
  ctx.lineTo(left + arm, top);
  ctx.stroke();

  // Top-right
  ctx.strokeStyle = colors[1];
  ctx.beginPath();
  ctx.moveTo(right - arm, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + arm);
  ctx.stroke();

  // Bottom-right
  ctx.strokeStyle = colors[2];
  ctx.beginPath();
  ctx.moveTo(right, bottom - arm);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right - arm, bottom);
  ctx.stroke();

  // Bottom-left
  ctx.strokeStyle = colors[3];
  ctx.beginPath();
  ctx.moveTo(left + arm, bottom);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left, bottom - arm);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw target marker cell-for-cell on the paper.
 * Visual grammar (shape-distinct even without colour):
 *  - Unmatched Target: Square corner-bracket well + hollow pigment glyph (NEVER a plain circle!)
 *  - Unmatched Deep (×2) Target: Square corner brackets + double inner dashed ring + ×2 badge
 *  - Matched / Solved Cell: Soft green cell wash + subtle emerald corner ticks (NO outer circle around spot!)
 */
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
    // Clean matched cradle: soft green square tint + subtle emerald corner ticks.
    // Deliberately NO circular ring so a matched ×1 spot never mimics a Deep (×2) double ring!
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

  // Unmatched target well: crisp square corner brackets + subtle faint inner square outline
  const pad = Math.max(2.2, s * 0.095);
  const box = s - pad * 2;

  if (present.length === 1) {
    const p = present[0];
    const count = target[p];
    const meta = PIGMENT_META[p];
    const strokeCol = count >= 2 ? meta.deepColor : meta.color;

    // Faint dotted square track linking the 4 brackets
    roundRectPath(ctx, cx - box / 2, cy - box / 2, box, box, Math.max(3, s * 0.1));
    ctx.strokeStyle = strokeCol;
    ctx.globalAlpha = 0.24;
    ctx.lineWidth = 1.1;
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Bold square corner brackets
    drawCornerBrackets(
      ctx,
      cx,
      cy,
      s,
      [strokeCol, strokeCol, strokeCol, strokeCol],
      Math.max(1.9, s * 0.056),
      0.86
    );

    // Double concentric inner ring ONLY for Deep (×2+) targets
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
      // Centered hollow geometric emblem (colour-blind anchor)
      ctx.globalAlpha = count >= 2 ? 0.68 : 0.64;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1.5, s * 0.044);
      drawShape(ctx, meta.shape, cx, cy, s * 0.145, 'stroke');
    }

    if (count >= 2) {
      drawMultiplierBadge(ctx, cx + s * 0.3, cy - s * 0.3, `×${count}`, meta.deepColor, true);
    }
  } else {
    // Multi-pigment target cell: pigment-coded corner brackets + constituent hollow mini-shapes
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

/**
 * Draw exact-match emerald checkmark badge cleanly ON TOP of live spots.
 */
function drawMatchedCheckBadge(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number) {
  ctx.save();
  ctx.globalAlpha = 0.96;
  const tx = cx + s * 0.32;
  const ty = cy + s * 0.32;
  const r = Math.max(5.2, s * 0.115);
  ctx.beginPath();
  ctx.arc(tx, ty, r + 1.2, 0, Math.PI * 2);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(tx, ty, r, 0, Math.PI * 2);
  ctx.fillStyle = '#1E7246';
  ctx.fill();

  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = Math.max(1.45, s * 0.042);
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

/**
 * Draw live pigment spot(s) on a cell with 100% visual honesty.
 * - Single ×1: single clean solid circular spot + centered white shape glyph.
 * - Single Deep (×2+): bold double-walled concentric circular spot + pigment-colored ×2 badge.
 * - Mixed (2-3 pigments): blended droplet + individual true-colour pigment pips (NO black ×2 badge!).
 */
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

    // Crisp outer wall (extra bold for Deep ×2+)
    ctx.beginPath();
    ctx.arc(cx, cy, isDeep ? s * 0.365 : s * 0.285, 0, Math.PI * 2);
    ctx.strokeStyle = isDeep ? meta.deepColor : meta.strokeColor;
    ctx.lineWidth = isDeep ? Math.max(2.0, s * 0.064) : Math.max(0.9, s * 0.032);
    ctx.stroke();

    // Unmistakable bright inner concentric ring strictly for Deep (×2+)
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
    // Compound / mixed droplet: blended ink base + crisp individual pigment pips
    // NEVER gets a black cell-level ×2 badge (×2 is strictly reserved for same-pigment Deep!)
    const blend = blendedInkColor(cell);
    const baseR = s * 0.32;

    const grad = ctx.createRadialGradient(cx - baseR * 0.15, cy - baseR * 0.15, 2, cx, cy, baseR);
    grad.addColorStop(0, blend);
    grad.addColorStop(0.84, blend);
    grad.addColorStop(1, 'rgba(35, 31, 38, 0.16)');

    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle specular droplet glint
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
      const orbit = present.length === 2 ? s * 0.125 : s * 0.145;
      const pipR = present.length === 2 ? s * 0.105 : s * 0.092;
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
        ctx.arc(px, py, pipR + 1.5, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();

        ctx.fillStyle = cell[p] >= 2 ? meta.deepColor : meta.color;
        drawShape(ctx, meta.shape, px, py, pipR * 0.92, 'fill');

        // Subtle pigment-coloured halo around an individual doubled constituent inside a mix
        if (cell[p] >= 2) {
          ctx.strokeStyle = meta.deepColor;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, pipR + 2.8, 0, Math.PI * 2);
          ctx.stroke();
        }
      });
    }
  }

  ctx.restore();
}

/**
 * Draw a single landing-preview marker using strictly pigment-accurate colours & shape glyphs.
 * Distinct fine-dotted circle language so preview never collides with square target brackets
 * or solid live spots, and NEVER blends into mystery green/orange rings.
 */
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
    // Multiple pigments landing on the same cell: segmented fine-dotted arcs in EACH
    // pigment's true colour + each pigment's own mini shape glyph (never blended green/orange!)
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

/**
 * Draw preview overlay:
 * - Outer solvent meniscus edge bar ONLY when ink is present, aiming, or Ghost Pin is active
 *   (strictly outside the grid — zero spurious ">" markers inside rows 3/5/7!).
 * - Fine-dotted trajectory filaments + pigment-accurate landing markers when Preview is ON.
 */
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

  // Outer meniscus edge bar strictly outside the grid border when meaningful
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

  // Full fine-dotted landing markers when Preview is ON
  if (showFullLandingPreview && washResult && washResult.motions.length > 0) {
    // 1. Fine-dotted trajectory filaments from source to exact landing cell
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
      ctx.globalAlpha = 0.56;
      ctx.lineWidth = 1.65;
      ctx.stroke();

      // Small wax-stop bracket if blocked by wax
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
    // 2. Fine-dotted landing circles with strictly pigment-accurate colours & shape glyphs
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

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

/**
 * Draw the wet-paper solvent tint UNDER grid lines and target ghost rings
 * so grid & target contrast stay razor-sharp throughout the wash sweep.
 */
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

/**
 * Draw the animated solvent meniscus front, blooming pigment separation, and dissolving trails.
 */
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

  // 1. Crisp meniscus front line sweeping visibly across the sheet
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

  // 2. Blooming capillary trails (dissolve smoothly during fade phase so zero false pigment lingers!)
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
    // When does the wavefront reach the dot's starting coordinate?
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

  // 3. Draw moving spots during sweep; crossfade seamlessly into exact resting cells during fade
  if (sweepT < 1) {
    for (const ms of movingSpots) {
      const fakeCell: CellState = { B: 0, P: 0, Y: 0 };
      fakeCell[ms.pigment] = ms.count;
      drawLiveCellSpot(ctx, ms.px, ms.py, cellSize, fakeCell, showLetterLabels, 0.92);

      // Subtle wax bump pulse when a moving pigment arrives against wax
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
    // Draw exact final resting cells cleanly while trails dissolve
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = anim.nextBoard.cells[y * cols + x];
        if (cellTotal(c) === 0) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawLiveCellSpot(ctx, cx, cy, cellSize, c, showLetterLabels, 1);

        // Deep-dye reinforcement bloom ring on freshly created ×2 spots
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

  // Subtle cellulose fiber warmth gradient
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

  // 1b. Wet-paper solvent tint drawn UNDER grid lines and target rings so contrast stays crisp
  if (opts.animation) {
    drawAnimatedWashTint(ctx, geom, opts.animation, opts.now);
  }

  // Subtle inner margin border framing the 9×9 test area
  ctx.strokeStyle = opts.isSolved ? 'rgba(37, 121, 78, 0.42)' : 'rgba(116, 103, 82, 0.28)';
  ctx.lineWidth = opts.isSolved ? 1.5 : 1;
  ctx.strokeRect(gridX + 0.5, gridY + 0.5, gridW - 1, gridH - 1);

  // 2. Crisp woven cellulose grid lines & intersection ticks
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

  // Subtle center registration dots on empty cells for effortless visual alignment
  ctx.fillStyle = 'rgba(116, 103, 82, 0.23)';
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

  // 3. Quiet coordinate axis labels (sharpen gently on hovered/pinned/edited column & row)
  const focusCell = opts.hoverCell ?? opts.editingDotCell ?? opts.ghostPin ?? null;
  const labelSize = Math.max(9, Math.min(11, Math.floor(cellSize * 0.23)));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let x = 0; x < cols; x++) {
    const active = focusCell !== null && focusCell.x === x;
    ctx.fillStyle = active ? 'rgba(54, 46, 36, 0.92)' : 'rgba(104, 92, 74, 0.44)';
    ctx.font = `${active ? 700 : 500} ${labelSize}px "JetBrains Mono", monospace`;
    const colLabel = String.fromCharCode(65 + x);
    ctx.fillText(colLabel, gridX + (x + 0.5) * cellSize, gridY - Math.max(10, geom.marginTop * 0.45));
  }
  for (let y = 0; y < rows; y++) {
    const active = focusCell !== null && focusCell.y === y;
    ctx.fillStyle = active ? 'rgba(54, 46, 36, 0.92)' : 'rgba(104, 92, 74, 0.44)';
    ctx.font = `${active ? 700 : 500} ${labelSize}px "JetBrains Mono", monospace`;
    ctx.fillText(
      String(y + 1),
      gridX - Math.max(10, geom.marginLeft * 0.45),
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

  // 5. Target markers (square corner brackets — aligned cell-for-cell under live spots!)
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

  // 6. Wash preview overlay (never drawn while animating or once the sheet is solved!)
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

  // 7. Live spots OR active wash animation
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

  // 7a. Crisp matched checkmarks cleanly ON TOP of live spots
  if (!opts.animation) {
    for (const pos of matchedCoords) {
      drawMatchedCheckBadge(ctx, pos.cx, pos.cy, cellSize);
    }
  }

  // 7b. Translucent Ghost-Drop Planning Pin (never commits a move, never affects solve!)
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

  // 7c. Timeline dot edit highlight (amber focus frame around the dot being edited)
  if (!opts.animation && !opts.isSolved && opts.editingDotCell) {
    const { x, y } = opts.editingDotCell;
    ctx.save();
    ctx.strokeStyle = '#C47B17';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([5, 3]);
    roundRectPath(
      ctx,
      gridX + x * cellSize + 2,
      gridY + y * cellSize + 2,
      cellSize - 4,
      cellSize - 4,
      6
    );
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();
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

  // 9. Hover placement reticle (desktop pointer — disabled once solved)
  if (!opts.animation && !opts.isSolved && opts.hoverCell) {
    const { x, y } = opts.hoverCell;
    const idx = y * cols + x;
    const cx = gridX + (x + 0.5) * cellSize;
    const cy = gridY + (y + 0.5) * cellSize;

    ctx.save();
    if (opts.board.wax[idx]) {
      // Blocked wax hover indicator
      ctx.strokeStyle = 'rgba(160, 72, 42, 0.55)';
      ctx.lineWidth = 1.6;
      const r = cellSize * 0.18;
      ctx.beginPath();
      ctx.moveTo(cx - r, cy - r);
      ctx.lineTo(cx + r, cy + r);
      ctx.moveTo(cx + r, cy - r);
      ctx.lineTo(cx - r, cy + r);
      ctx.stroke();
    } else {
      const inkMeta = INK_META[opts.selectedInk];
      const isPin = Boolean(opts.ghostPinMode);
      const isEdit = Boolean(opts.editingDotCell);
      ctx.fillStyle = isPin ? '#7A6340' : inkMeta.swatchColor;
      ctx.globalAlpha = isPin ? 0.16 : 0.22;
      ctx.beginPath();
      ctx.arc(cx, cy, cellSize * 0.27, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.78;
      ctx.strokeStyle = isEdit ? '#C47B17' : isPin ? '#7A6340' : inkMeta.swatchColor;
      ctx.lineWidth = 1.6;
      if (isPin || isEdit) ctx.setLineDash([4, 3]);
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

  // 9b. Subtle top paper tint border when rewound in timeline
  if (opts.isRewound && !opts.isSolved) {
    ctx.save();
    ctx.strokeStyle = 'rgba(196, 123, 23, 0.52)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(gridX + 1.5, gridY + 1.5, gridW - 3, gridH - 3);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 10. Subtle warm celebration glow when solved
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

  ctx.restore();
  return geom;
}

/**
 * Draw translucent ghost-drop planning pin ("what if I drop Ink here?") and
 * faint predicted separation trajectories/spots for that single drop.
 */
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

  // 1. Faint predicted separation from this single ghost drop (Chapters 1–8)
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

  // 2. Translucent ghost drop marker at origin cell (unmistakably un-committed)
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

  // Small "?" corner tag so it can never be mistaken for real ink
  if (cellSize >= 24) {
    drawMultiplierBadge(ctx, px - cellSize * 0.29, py - cellSize * 0.29, '?', '#5C4D34', true);
  }

  ctx.restore();
}

/**
 * Render the crisp miniature Target Reference Panel canvas using the exact same visual language.
 */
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
  const pad = 6;
  const cellSize = Math.floor(Math.min((cssW - pad * 2) / cols, (cssH - pad * 2) / rows));
  const gridW = cellSize * cols;
  const gridH = cellSize * rows;
  const gridX = Math.floor((cssW - gridW) / 2);
  const gridY = Math.floor((cssH - gridH) / 2);

  ctx.fillStyle = '#FAF7F0';
  ctx.fillRect(0, 0, cssW, cssH);

  // Subtle grid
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
