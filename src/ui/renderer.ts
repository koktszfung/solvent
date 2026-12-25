import {
  BoardState,
  CellState,
  INK_CORNER,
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
  /** All drops in the programme (present-turn fresh discs, fixed corner markers, selected-drop ghost) */
  programDrops: readonly ProgramDrop[];
  /** Currently selected drop ID (high-contrast focus frame + enlarged corner badge; ghost if other turn) */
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
export const TARGET_MATCHED_FRAME_COLOR = '#25794E';
export const CREAM_GLYPH_COLOR = '#FAF7F0';

export const UNION_DISC_COLORS = {
  K: '#27232A',
  G: '#1E7A50',
  V: '#6B3691',
  O: '#D65C14',
} as const;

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
 * Fixed triangle vertices inside every cell — NEVER re-centred:
 * - Blue (● / B): top centre
 * - Pink (◆ / P): bottom left
 * - Yellow (▲ / Y): bottom right
 * A lone pigment always stays at its fixed vertex with its own radial-gradient bloom circle there.
 */
export function getPigmentVertexOffset(
  pigment: Pigment,
  cellSize: number
): { dx: number; dy: number } {
  if (pigment === 'B') {
    return { dx: 0, dy: -cellSize * 0.175 };
  }
  if (pigment === 'P') {
    return { dx: -cellSize * 0.172, dy: cellSize * 0.145 };
  }
  return { dx: cellSize * 0.172, dy: cellSize * 0.145 };
}

/**
 * Fixed global corner marker offset from cell centre (exact 1f2db2f INK_CORNER):
 * Green = Top-Left (TL), Purple = Top-Right (TR), Orange = Bottom-Left (BL), Black = Bottom-Right (BR).
 */
export function getRestingCornerOffset(
  ink: InkId,
  cellSize: number
): { dx: number; dy: number } {
  const corner = INK_CORNER[ink];
  const dist = cellSize * 0.355;
  return {
    dx: corner.dx * dist,
    dy: corner.dy * dist,
  };
}

/**
 * Map a cell's merged pigment set to the exact 1f2db2f union ink disc colour:
 * Black #27232A (B+P+Y), Green #1E7A50 (B+Y), Purple #6B3691 (B+P), Orange #D65C14 (P+Y).
 */
export function getUnionDiscColor(cell: CellState): string {
  if (cell.B && cell.P && cell.Y) return UNION_DISC_COLORS.K;
  if (cell.B && cell.Y) return UNION_DISC_COLORS.G;
  if (cell.B && cell.P) return UNION_DISC_COLORS.V;
  if (cell.P && cell.Y) return UNION_DISC_COLORS.O;
  if (cell.B) return PIGMENT_META.B.color;
  if (cell.P) return PIGMENT_META.P.color;
  return PIGMENT_META.Y.color;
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
 * Exact 1f2db2f matte gold gradient beeswax barrier tile (#EFE0B2 to #D3B56A, border #B59449).
 * Reads cleanly as an impervious barrier — no centre dot, nothing else drawn inside a wax cell.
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
 * Faint diagonal hatch for banned cells while a bottle is armed or dragged
 * (wax, or a cell already holding that exact bottle this turn).
 * Drawn over target and wax cells with contents cleanly readable underneath.
 */
function drawBannedCellHatch(ctx: CanvasRenderingContext2D, x: number, y: number, s: number) {
  const pad = 1.5;
  const rx = x + pad;
  const ry = y + pad;
  const rw = s - pad * 2;
  const rh = s - pad * 2;

  ctx.save();
  ctx.beginPath();
  ctx.rect(rx, ry, rw, rh);
  ctx.clip();

  ctx.fillStyle = 'rgba(136, 78, 58, 0.06)';
  ctx.fillRect(rx, ry, rw, rh);

  ctx.strokeStyle = 'rgba(136, 70, 52, 0.34)';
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
 * Exact 1f2db2f pigment spot / blended union disc — used identically for BOTH fresh drops
 * AND washed-in / printed cells (fixed corner markers identify fresh drops):
 * - 1 pigment: full-size centred radial-gradient bloom (r = 0.305 * s) with stroke ring & cream glyph/letter.
 * - 2–3 pigments: full-size blended union disc (r = 0.31 * s) in exact old colours
 *   (#27232A / #1E7A50 / #6B3691 / #D65C14), top-left highlight, cream-halo pips
 *   (2 pips side-by-side, 3 pips in a triangle), or compact letter code in Letters mode.
 */
function drawLiveCellSpot(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  cell: CellState,
  showLetterLabels: boolean,
  alpha = 1,
  scale = 1,
  dryAmount = 0
) {
  const present = PIGMENTS.filter((p) => cell[p]);
  if (present.length === 0) return;

  const dry = Math.max(0, Math.min(1, dryAmount));
  ctx.save();
  ctx.globalAlpha = alpha;
  if (scale !== 1) {
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }

  if (present.length === 1) {
    const p = present[0];
    const meta = PIGMENT_META[p];

    // Exact 1f2db2f centred radial-gradient bloom
    const bloomR = s * (0.305 - dry * 0.012);
    const grad = ctx.createRadialGradient(cx, cy, bloomR * 0.15, cx, cy, bloomR);
    grad.addColorStop(0, meta.color);
    grad.addColorStop(0.74 + dry * 0.16, meta.color);
    grad.addColorStop(1, dry > 0.5 ? meta.strokeColor : meta.lightFill);

    ctx.beginPath();
    ctx.arc(cx, cy, bloomR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp edge stroke ring
    ctx.beginPath();
    ctx.arc(cx, cy, s * (0.285 - dry * 0.004), 0, Math.PI * 2);
    ctx.strokeStyle = dry > 0.45 ? meta.deepColor : meta.strokeColor;
    ctx.lineWidth = Math.max(0.9, s * 0.032) + dry * 0.7;
    ctx.stroke();

    if (showLetterLabels && s >= 20) {
      const fontSize = Math.max(12, Math.round(s * 0.36));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = meta.deepColor;
      ctx.strokeText(p, cx, cy + 0.5);
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      ctx.fillText(p, cx, cy + 0.5);
    } else {
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      drawShape(ctx, meta.shape, cx, cy, s * 0.108, 'fill');
    }
  } else {
    const blend = getUnionDiscColor(cell);
    const baseR = s * (0.31 - dry * 0.008);

    const grad = ctx.createRadialGradient(
      cx - baseR * 0.15,
      cy - baseR * 0.15,
      2,
      cx,
      cy,
      baseR
    );
    grad.addColorStop(0, blend);
    grad.addColorStop(0.84 + dry * 0.12, blend);
    grad.addColorStop(1, dry > 0.5 ? blend : 'rgba(35, 31, 38, 0.16)');

    ctx.beginPath();
    ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    if (dry > 0.05) {
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(26, 20, 18, 0.55)';
      ctx.globalAlpha = alpha * dry * 0.75;
      ctx.lineWidth = 1.25;
      ctx.stroke();
      ctx.globalAlpha = alpha;
    }

    // Exact 1f2db2f top-left specular highlight
    ctx.beginPath();
    ctx.arc(cx - baseR * 0.28, cy - baseR * 0.28, baseR * 0.16, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${0.22 * (1 - dry * 0.55)})`;
    ctx.fill();

    if (showLetterLabels && s >= 20) {
      const code = present.join('');
      const fontSize = Math.max(9.5, Math.round(s * (code.length >= 3 ? 0.22 : 0.27)));
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(24, 20, 26, 0.85)';
      ctx.strokeText(code, cx, cy + 0.5);
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      ctx.fillText(code, cx, cy + 0.5);
    } else {
      // Exact 1f2db2f pip layout: 2 pips side-by-side, 3 pips in a triangle
      const orbit = present.length === 2 ? s * 0.125 : s * 0.145;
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
        ctx.fillStyle = CREAM_GLYPH_COLOR;
        ctx.fill();

        ctx.fillStyle = meta.color;
        drawShape(ctx, meta.shape, px, py, pipR * 0.92, 'fill');
      });
    }
  }

  ctx.restore();
}

/**
 * Draw hollow wanted target glyphs inside an EMPTY target cell (exact 1f2db2f layout:
 * 1 centred, 2 side-by-side, 3 in a triangle).
 */
function drawEmptyTargetGlyphs(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  target: CellState,
  showLetterLabels: boolean,
  alpha = 1
) {
  const wanted = PIGMENTS.filter((p) => target[p]);
  if (wanted.length === 0 || alpha <= 0.01) return;

  ctx.save();
  if (wanted.length === 1) {
    const p = wanted[0];
    const meta = PIGMENT_META[p];
    const strokeCol = p === 'Y' ? '#B57000' : meta.color;
    if (showLetterLabels && s >= 20) {
      const fontSize = Math.max(12, Math.round(s * 0.36));
      ctx.globalAlpha = 0.95 * alpha;
      ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.95)';
      ctx.strokeText(p, cx, cy + 0.5);
      ctx.fillStyle = p === 'Y' ? '#9A5B00' : meta.deepColor;
      ctx.fillText(p, cx, cy + 0.5);
    } else {
      const r = Math.max(3.6, s * 0.135);
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.18 * alpha;
      drawShape(ctx, meta.shape, cx, cy, r, 'fill');
      ctx.globalAlpha = 0.9 * alpha;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = Math.max(1.55, s * 0.045);
      drawShape(ctx, meta.shape, cx, cy, r, 'stroke');
    }
  } else {
    const orbit = wanted.length === 2 ? s * 0.16 : s * 0.175;
    const shapeR = wanted.length === 2 ? s * 0.105 : s * 0.092;
    const letterSize = Math.max(9.5, Math.round(s * (wanted.length === 2 ? 0.27 : 0.23)));
    wanted.forEach((p, idx) => {
      const meta = PIGMENT_META[p];
      const strokeCol = p === 'Y' ? '#B57000' : meta.color;
      const angle =
        wanted.length === 2
          ? idx === 0
            ? Math.PI
            : 0
          : -Math.PI / 2 + idx * ((Math.PI * 2) / 3);
      const gx = cx + Math.cos(angle) * orbit;
      const gy = cy + Math.sin(angle) * orbit;
      if (showLetterLabels && s >= 20) {
        ctx.globalAlpha = 0.95 * alpha;
        ctx.font = `700 ${letterSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = 'rgba(250, 247, 240, 0.95)';
        ctx.strokeText(p, gx, gy + 0.5);
        ctx.fillStyle = p === 'Y' ? '#9A5B00' : meta.deepColor;
        ctx.fillText(p, gx, gy + 0.5);
      } else {
        ctx.fillStyle = meta.color;
        ctx.globalAlpha = 0.18 * alpha;
        drawShape(ctx, meta.shape, gx, gy, shapeR, 'fill');
        ctx.globalAlpha = 0.9 * alpha;
        ctx.strokeStyle = strokeCol;
        ctx.lineWidth = Math.max(1.45, s * 0.042);
        drawShape(ctx, meta.shape, gx, gy, shapeR, 'stroke');
      }
    });
  }
  ctx.restore();
}

/**
 * Draw compact cream-haloed hollow missing-pigment badges along the bottom edge of a partial
 * target cell when a full-size live spot is already drawn inside, so partial targets remain
 * readable at a glance without shrinking the live disc.
 */
function drawTargetMissingBadges(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  missing: readonly Pigment[],
  showLetterLabels: boolean,
  alpha = 1
) {
  if (missing.length === 0 || alpha <= 0.01) return;
  const r = Math.max(3.6, s * 0.105);
  const gap = r * 2.15;
  const startX = cx - ((missing.length - 1) * gap) / 2;
  const by = cy + s * 0.305;

  ctx.save();
  missing.forEach((p, idx) => {
    const meta = PIGMENT_META[p];
    const strokeCol = p === 'Y' ? '#B57000' : meta.color;
    const bx = startX + idx * gap;

    ctx.globalAlpha = 0.98 * alpha;
    ctx.beginPath();
    ctx.arc(bx, by, r + 1.5, 0, Math.PI * 2);
    ctx.fillStyle = CREAM_GLYPH_COLOR;
    ctx.fill();

    if (showLetterLabels) {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.15;
      ctx.setLineDash([1.8, 1.4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.font = `700 ${Math.max(7.2, Math.round(r * 1.6))}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = p === 'Y' ? '#9A5B00' : meta.deepColor;
      ctx.fillText(p, bx, by + 0.5);
    } else {
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = 0.16 * alpha;
      drawShape(ctx, meta.shape, bx, by, r * 0.85, 'fill');

      ctx.globalAlpha = 0.96 * alpha;
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = 1.35;
      drawShape(ctx, meta.shape, bx, by, r * 0.85, 'stroke');
    }
  });
  ctx.restore();
}

/**
 * Draw a faded ghost drop (ONLY for the selected drop when it belongs to another turn
 * and no present-turn drop occupies the same cell).
 */
function drawGhostDropDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  ink: InkId,
  skipVertices: CellState | null,
  showLetterLabels: boolean
) {
  const meta = INK_META[ink];
  const discR = cellSize * 0.36;

  ctx.save();
  // Faded disc wash
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fillStyle = meta.bottleColor;
  ctx.globalAlpha = 0.2;
  ctx.fill();

  // Crisp paper halo behind dashed ghost outline
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.strokeStyle = '#FAF7F0';
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 3.1;
  ctx.stroke();

  // Dashed ghost outline
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.strokeStyle = meta.bottleColor;
  ctx.globalAlpha = 0.82;
  ctx.lineWidth = 1.75;
  ctx.setLineDash([4.2, 2.6]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Faded 1f2db2f pips inside ghost disc (skip when full-opacity target/live glyphs already occupy the cell)
  if (!skipVertices) {
    const gPigs = meta.pigments;
    const orbit = gPigs.length === 2 ? cellSize * 0.125 : cellSize * 0.145;
    const pipR = gPigs.length === 2 ? cellSize * 0.102 : cellSize * 0.088;
    ctx.globalAlpha = 0.52;
    gPigs.forEach((p, idx) => {
      const pMeta = PIGMENT_META[p];
      const angle =
        gPigs.length === 2
          ? idx === 0
            ? Math.PI
            : 0
          : -Math.PI / 2 + idx * ((Math.PI * 2) / 3);
      const px = cx + Math.cos(angle) * orbit;
      const py = cy + Math.sin(angle) * orbit;
      if (showLetterLabels && cellSize >= 20) {
        const fontSize = Math.max(8, Math.round(cellSize * 0.2));
        ctx.font = `700 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = meta.bottleColor;
        ctx.fillText(p, px, py + 0.5);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, pipR + 1.1, 0, Math.PI * 2);
        ctx.fillStyle = CREAM_GLYPH_COLOR;
        ctx.fill();
        ctx.fillStyle = pMeta.color;
        drawShape(ctx, pMeta.shape, px, py, pipR * 0.88, 'fill');
      }
    });
  }

  ctx.restore();
}

/**
 * Draw dashed ghost ring ABOVE an existing solid present-turn disc when a selected
 * other-turn drop occupies the same cell (e.g. 2-4 B5). Never merges the two into one disc.
 */
function drawGhostRingOverPresentDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  ink: InkId
) {
  const meta = INK_META[ink];
  const ringR = cellSize * 0.39;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = '#FAF7F0';
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = meta.bottleColor;
  ctx.globalAlpha = 0.95;
  ctx.lineWidth = 2.05;
  ctx.setLineDash([4.2, 2.5]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Draw 1f2db2f L-shaped corner brackets inside a cell.
 */
function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  s: number,
  color: string,
  lineWidth: number,
  alpha: number
) {
  const pad = Math.max(2.6, s * 0.088);
  const half = s * 0.5 - pad;
  const arm = Math.max(4.6, s * 0.2);
  const left = cx - half;
  const right = cx + half;
  const top = cy - half;
  const bottom = cy + half;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(left, top + arm);
  ctx.lineTo(left, top);
  ctx.lineTo(left + arm, top);

  ctx.moveTo(right - arm, top);
  ctx.lineTo(right, top);
  ctx.lineTo(right, top + arm);

  ctx.moveTo(right, bottom - arm);
  ctx.lineTo(right, bottom);
  ctx.lineTo(right - arm, bottom);

  ctx.moveTo(left + arm, bottom);
  ctx.lineTo(left, bottom);
  ctx.lineTo(left, bottom - arm);
  ctx.stroke();
  ctx.restore();
}

/**
 * Draw target cell frame (always outermost among board elements and full opacity):
 * - Unmatched: 1f2db2f dashed inner frame + crisp #685D4E L-corner brackets
 * - Matched: solid #25794E rounded frame + soft emerald wash
 */
function drawTargetFrame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  matched: boolean,
  opacityScale: number
) {
  if (opacityScale <= 0.01) return;

  const pad = Math.max(2.6, s * 0.088);
  const rx = x + pad;
  const ry = y + pad;
  const box = s - pad * 2;
  const rad = Math.max(3.5, s * 0.115);
  const cx = x + s * 0.5;
  const cy = y + s * 0.5;

  ctx.save();
  if (matched) {
    roundRectPath(ctx, rx, ry, box, box, rad);
    ctx.fillStyle = `rgba(37, 121, 78, ${0.095 * opacityScale})`;
    ctx.fill();

    ctx.strokeStyle = TARGET_MATCHED_FRAME_COLOR;
    ctx.globalAlpha = opacityScale;
    ctx.lineWidth = Math.max(1.85, s * 0.054);
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Unmatched: subtle dashed inner guide + crisp 1f2db2f corner brackets (#685D4E)
  roundRectPath(ctx, rx, ry, box, box, rad);
  ctx.fillStyle = `rgba(104, 93, 78, ${0.028 * opacityScale})`;
  ctx.fill();

  ctx.strokeStyle = 'rgba(104, 93, 78, 0.32)';
  ctx.globalAlpha = opacityScale;
  ctx.lineWidth = 1.05;
  ctx.setLineDash([3, 3]);
  ctx.stroke();
  ctx.setLineDash([]);

  drawCornerBrackets(
    ctx,
    cx,
    cy,
    s,
    TARGET_MISMATCH_FRAME_COLOR,
    Math.max(1.8, s * 0.05),
    0.92 * opacityScale
  );

  ctx.restore();
}

/**
 * Draw fixed-corner identity markers on EVERY cell where programme drop(s) originate
 * (restored exact 1f2db2f fixed global corners):
 *   Green  = Top-Left (TL)
 *   Purple = Top-Right (TR)
 *   Orange = Bottom-Left (BL)
 *   Black  = Bottom-Right (BR)
 *
 * Visual states per drop:
 * - Present turn (d.turn === playheadTurn): SOLID filled ink jewel
 * - Other turn (d.turn !== playheadTurn):   HOLLOW ghost ink ring (dashed + whisper pip for future; clean hollow ring for past)
 * - Selected drop (d.id === selectedDropId): ENLARGED corner marker with crisp bottle-letter badge (K/G/V/O)
 *   + high-contrast outer focus frame around the cell (sits OUTSIDE any target frame).
 * - Stacked bottles (2+ drops in the same cell): BOTH/ALL fixed corners are always visibly rendered!
 */
function drawDropOriginCorners(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drops: readonly ProgramDrop[],
  playheadTurn: number,
  selectedDropId: number | null,
  boardDrag: BoardDragVisual | null,
  isAnimating = false,
  originAlpha = 1
) {
  if (drops.length === 0) return;
  if (originAlpha <= 0.01 && selectedDropId === null) return;

  const { gridX, gridY, cellSize } = geom;

  const byCell = new Map<string, ProgramDrop[]>();
  for (const d of drops) {
    const key = `${d.x},${d.y}`;
    const arr = byCell.get(key);
    if (arr) arr.push(d);
    else byCell.set(key, [d]);
  }

  const baseR = Math.max(3.9, Math.min(5.6, cellSize * 0.132));

  for (const cellDrops of byCell.values()) {
    const { x, y } = cellDrops[0];
    const cellX = gridX + x * cellSize;
    const cellY = gridY + y * cellSize;
    const cx = cellX + cellSize * 0.5;
    const cy = cellY + cellSize * 0.5;
    const selectedInCell = !isAnimating
      ? cellDrops.find((d) => d.id === selectedDropId) ?? null
      : null;

    if (originAlpha <= 0.01 && !selectedInCell) continue;

    ctx.save();

    // High-contrast outer selection focus frame (outside any target frame)
    if (selectedInCell) {
      const isOtherTurn = selectedInCell.turn !== playheadTurn;
      const pad = 0.9;
      const rad = Math.max(4, cellSize * 0.13);
      roundRectPath(
        ctx,
        cellX + pad,
        cellY + pad,
        cellSize - pad * 2,
        cellSize - pad * 2,
        rad
      );

      // Cream backing halo for guaranteed legibility over target frames & grid lines
      ctx.strokeStyle = '#FAF7F0';
      ctx.globalAlpha = 0.88;
      ctx.lineWidth = 3.0;
      ctx.stroke();

      ctx.strokeStyle = '#1D1814';
      ctx.globalAlpha = 0.95;
      ctx.lineWidth = 1.9;
      if (isOtherTurn) ctx.setLineDash([4.2, 2.4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Sort draw order within cell: non-selected other-turn first, present drops next, selected drop last (on top)
    const orderedDrops = [...cellDrops].sort((a, b) => {
      const score = (d: ProgramDrop) =>
        !isAnimating && d.id === selectedDropId ? 3 : d.turn === playheadTurn ? 2 : 1;
      return score(a) - score(b);
    });

    // Track if the same ink appears more than once in this cell (e.g. same bottle on two different turns)
    const inkCounts = new Map<InkId, number>();
    for (const d of cellDrops) {
      inkCounts.set(d.ink, (inkCounts.get(d.ink) ?? 0) + 1);
    }

    for (const d of orderedDrops) {
      const isSelected = !isAnimating && d.id === selectedDropId;
      const dropAlpha = isSelected ? Math.max(originAlpha, 0.98) : originAlpha;
      if (dropAlpha <= 0.01) continue;

      const offset = getRestingCornerOffset(d.ink, cellSize);
      const inkMeta = INK_META[d.ink];
      const isBeingDragged = boardDrag !== null && boardDrag.dropId === d.id;
      const isPresent = d.turn === playheadTurn;
      const isFuture = d.turn > playheadTurn;
      const hasSameInkTwin = (inkCounts.get(d.ink) ?? 0) > 1;

      const px = cx + offset.dx;
      const py = cy + offset.dy;
      // Enlarged radius for selected drop (holds crisp bottle-letter badge K/G/V/O)
      const r = isSelected
        ? Math.max(5.8, Math.min(7.8, baseR * 1.44))
        : hasSameInkTwin && !isPresent
          ? baseR * 1.18
          : baseR;

      // Crisp cream paper halo behind every corner marker
      ctx.globalAlpha = (isBeingDragged ? 0.36 : isPresent || isSelected ? 0.98 : 0.92) * dropAlpha;
      ctx.beginPath();
      ctx.arc(px, py, r + 1.55, 0, Math.PI * 2);
      ctx.fillStyle = '#FAF7F0';
      ctx.fill();

      if (isPresent) {
        // Present turn: SOLID filled ink jewel
        ctx.globalAlpha = (isBeingDragged ? 0.42 : 0.99) * dropAlpha;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = inkMeta.bottleColor;
        ctx.fill();

        if (isSelected) {
          ctx.fillStyle = CREAM_GLYPH_COLOR;
          ctx.font = `700 ${Math.max(7.5, Math.round(r * 1.32))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.ink, px, py + 0.5);
        }
      } else if (isFuture) {
        // Future other-turn: HOLLOW dashed ink ring (+ whisper pip when unselected, letter badge when selected)
        ctx.globalAlpha = (isBeingDragged ? 0.32 : isSelected ? 0.98 : 0.88) * dropAlpha;
        ctx.beginPath();
        ctx.arc(px, py, r - 0.3, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.strokeStyle = inkMeta.bottleColor;
        ctx.lineWidth = isSelected ? 1.95 : 1.7;
        ctx.setLineDash([2.4, 1.5]);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isSelected) {
          ctx.fillStyle = inkMeta.bottleColor;
          ctx.font = `800 ${Math.max(7.5, Math.round(r * 1.24))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.ink, px, py + 0.5);
        } else {
          ctx.beginPath();
          ctx.arc(px, py, Math.max(1.15, r * 0.25), 0, Math.PI * 2);
          ctx.fillStyle = inkMeta.bottleColor;
          ctx.globalAlpha = (isBeingDragged ? 0.24 : 0.56) * dropAlpha;
          ctx.fill();
        }
      } else {
        // Past other-turn: PURE HOLLOW ink ring (+ letter badge when selected)
        ctx.globalAlpha = (isBeingDragged ? 0.34 : isSelected ? 0.98 : 0.9) * dropAlpha;
        ctx.beginPath();
        ctx.arc(px, py, r - 0.35, 0, Math.PI * 2);
        ctx.fillStyle = '#FAF7F0';
        ctx.fill();
        ctx.strokeStyle = inkMeta.bottleColor;
        ctx.lineWidth = isSelected ? 1.95 : 1.8;
        ctx.stroke();

        if (isSelected) {
          ctx.fillStyle = inkMeta.bottleColor;
          ctx.font = `800 ${Math.max(7.5, Math.round(r * 1.24))}px "JetBrains Mono", monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.ink, px, py + 0.5);
        }
      }
    }

    ctx.restore();
  }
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
 * Draw active bottle drag-out target highlight on the board (valid vs banned).
 */
function drawBottleDragBoardHighlight(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  drag: BottleDragOverlay,
  board: BoardState,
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
    ctx.globalAlpha = 0.1;
    ctx.fill();
    ctx.globalAlpha = 0.92;
    ctx.strokeStyle = meta.bottleColor;
    ctx.lineWidth = 2.1;
    ctx.stroke();

    const existing = board.cells[y * board.width + x];
    const merged: CellState = { B: existing.B, P: existing.P, Y: existing.Y };
    for (const p of meta.pigments) merged[p] = true;
    drawLiveCellSpot(ctx, cx, cy, cellSize, merged, showLetterLabels, 0.55, 0.95, 0);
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
    const x0 = gridX + (rb.fromX + 0.5) * cellSize;
    const y0 = gridY + (rb.fromY + 0.5) * cellSize;
    const x1 = gridX + (rb.toX + 0.5) * cellSize;
    const y1 = gridY + (rb.toY + 0.5) * cellSize;
    const meta = PIGMENT_META[rb.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.18, meta.lightFill);
    grad.addColorStop(1, meta.color);

    ctx.globalAlpha = 0.34 * ribbonAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.27;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.globalAlpha = 0.26 * ribbonAlpha;
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = Math.max(1.5, cellSize * 0.055);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw 1-wash translucent landing preview ONLY on 1-1 & 1-2, strictly BEHIND glyphs & targets.
 */
function drawLandingPreview(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  preview: WashResult
) {
  const { gridX, gridY, cellSize } = geom;

  for (const m of preview.motions) {
    if (m.actualSteps === 0) continue;
    const x0 = gridX + (m.fromX + 0.5) * cellSize;
    const y0 = gridY + (m.fromY + 0.5) * cellSize;
    const x1 = gridX + (m.toX + 0.5) * cellSize;
    const y1 = gridY + (m.toY + 0.5) * cellSize;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    // Soft translucent watercolour trail strictly behind glyphs & blooms
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.25, meta.lightFill);
    grad.addColorStop(1, meta.lightFill);
    ctx.globalAlpha = 0.68;
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(5.5, cellSize * 0.21);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    // Subtle dashed centreline
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.36;
    ctx.lineWidth = Math.max(1.3, cellSize * 0.04);
    ctx.setLineDash([3.5, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft landing halo behind destination cell centre (matches bloom radius)
    ctx.beginPath();
    ctx.arc(x1, y1, cellSize * 0.295, 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.globalAlpha = 0.1;
    ctx.fill();
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = 1.45;
    ctx.setLineDash([3.2, 2.4]);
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

  // 2. Capillary watercolour trails from origin centre -> current interpolated centre
  const effectiveTrailAlpha = lingerTrails ? Math.max(0.36, frame.trailAlpha) : frame.trailAlpha;
  for (const sample of frame.motionSamples) {
    const m = sample.motion;
    if (m.actualSteps === 0 || effectiveTrailAlpha <= 0.01 || sample.localP <= 0.01) continue;

    const x0 = gridX + (m.fromX + 0.5) * cellSize;
    const y0 = gridY + (m.fromY + 0.5) * cellSize;
    const curX = gridX + (sample.gridX + 0.5) * cellSize;
    const curY = gridY + (sample.gridY + 0.5) * cellSize;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, curX, curY);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.22, meta.lightFill);
    grad.addColorStop(1, meta.color);
    ctx.globalAlpha = effectiveTrailAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(curX, curY);
    ctx.stroke();

    if (lingerTrails) {
      ctx.globalAlpha = 0.26;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = Math.max(1.5, cellSize * 0.055);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(curX, curY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Full-size 1f2db2f spots throughout the entire wash (zero small-to-full-size pop!):
  //    - Stationary pigments stay grouped as full-size combined drops at cell centres.
  //    - Moving pigments glide at full size (scale = 1) along cell centres.
  //    - During the final 16% of the sweep, multi-pigment landing cells crossfade smoothly
  //      into their combined union disc so the handoff to settled postWashBoard is seamless.
  if (!frame.inSettledPhase) {
    const stationaryByCell = new Map<string, { x: number; y: number; cell: CellState }>();
    const inTransit: Array<{
      pigment: Pigment;
      px: number;
      py: number;
      toX: number;
      toY: number;
      progress: number;
      hitWax: boolean;
      hitMerge: boolean;
    }> = [];

    for (const sample of frame.motionSamples) {
      const m = sample.motion;
      if (sample.localP <= 0.02 || m.actualSteps === 0) {
        const key = `${m.fromX},${m.fromY}`;
        const existing = stationaryByCell.get(key) ?? {
          x: m.fromX,
          y: m.fromY,
          cell: emptyCell(),
        };
        existing.cell[m.pigment] = true;
        stationaryByCell.set(key, existing);
      } else {
        inTransit.push({
          pigment: m.pigment,
          px: gridX + (sample.gridX + 0.5) * cellSize,
          py: gridY + (sample.gridY + 0.5) * cellSize,
          toX: m.toX,
          toY: m.toY,
          progress: sample.localP,
          hitWax: m.hitWax,
          hitMerge: m.hitMerge,
        });
      }
    }

    const settleBlend =
      frame.sweepT > 0.84 ? easeOutCubic((frame.sweepT - 0.84) / 0.16) : 0;

    for (const entry of stationaryByCell.values()) {
      const cx = gridX + (entry.x + 0.5) * cellSize;
      const cy = gridY + (entry.y + 0.5) * cellSize;
      drawLiveCellSpot(ctx, cx, cy, cellSize, entry.cell, showLetterLabels, 1, 1, 0);
    }

    for (const ms of inTransit) {
      const destCell = step.postWashBoard.cells[ms.toY * cols + ms.toX];
      const destCount = (destCell.B ? 1 : 0) + (destCell.P ? 1 : 0) + (destCell.Y ? 1 : 0);
      const fadeOut = destCount >= 2 ? 1 - settleBlend * 0.85 : 1;
      const singleCell: CellState = {
        B: ms.pigment === 'B',
        P: ms.pigment === 'P',
        Y: ms.pigment === 'Y',
      };
      drawLiveCellSpot(ctx, ms.px, ms.py, cellSize, singleCell, showLetterLabels, 0.96 * fadeOut, 1, 0);

      if ((ms.hitWax || ms.hitMerge) && ms.progress > 0.85) {
        const pulse = (ms.progress - 0.85) / 0.15;
        ctx.save();
        ctx.beginPath();
        ctx.arc(ms.px, ms.py, cellSize * (0.3 + pulse * 0.14), 0, Math.PI * 2);
        ctx.strokeStyle = ms.hitWax ? '#B59449' : PIGMENT_META[ms.pigment].color;
        ctx.globalAlpha = (1 - pulse) * 0.65;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Smoothly fade in combined union discs on multi-pigment landing cells as pigments converge
    if (settleBlend > 0.01) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const c = step.postWashBoard.cells[y * cols + x];
          const count = (c.B ? 1 : 0) + (c.P ? 1 : 0) + (c.Y ? 1 : 0);
          if (count < 2) continue;
          const cx = gridX + (x + 0.5) * cellSize;
          const cy = gridY + (y + 0.5) * cellSize;
          drawLiveCellSpot(ctx, cx, cy, cellSize, c, showLetterLabels, settleBlend, 0.96 + 0.04 * settleBlend, 0);
        }
      }
    }
  } else {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const c = step.postWashBoard.cells[y * cols + x];
        if (!cellHasAny(c)) continue;
        const cx = gridX + (x + 0.5) * cellSize;
        const cy = gridY + (y + 0.5) * cellSize;
        drawLiveCellSpot(ctx, cx, cy, cellSize, c, showLetterLabels, 1, 1, 0);
      }
    }
  }
}

function drawAnimatedDropBeat(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  step: RecordedDropBeatStep,
  canonicalU: number,
  showLetterLabels: boolean,
  _targetBoard: BoardState,
  _targetBracketAlpha: number
) {
  const { gridX, gridY, cellSize } = geom;
  const frame = evaluateDropBeatFrame(canonicalU);
  const cols = step.baseBoard.width;
  const rows = step.baseBoard.height;

  const dropsByCell = new Map<string, ProgramDrop[]>();
  for (const d of step.drops) {
    const key = `${d.x},${d.y}`;
    const list = dropsByCell.get(key);
    if (list) list.push(d);
    else dropsByCell.set(key, [d]);
  }

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      const key = `${x},${y}`;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      const cellDrops = dropsByCell.get(key);

      if (cellDrops && canonicalU >= 0.96) {
        drawLiveCellSpot(ctx, cx, cy, cellSize, step.afterBoard.cells[idx], showLetterLabels, 1, 1, 0);
        continue;
      }

      // Resting base cell spot underneath
      const baseCell = step.baseBoard.cells[idx];
      if (cellHasAny(baseCell)) {
        drawLiveCellSpot(ctx, cx, cy, cellSize, baseCell, showLetterLabels, 1, 1, 0);
      }

      // Entering/retracting fresh drop union disc
      if (cellDrops) {
        const afterCell = step.afterBoard.cells[idx];
        drawLiveCellSpot(
          ctx,
          cx,
          cy,
          cellSize,
          afterCell,
          showLetterLabels,
          frame.alpha,
          frame.scale,
          0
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
          ctx.strokeStyle = getUnionDiscColor(afterCell);
          ctx.globalAlpha = (1 - frame.rippleProgress) * 0.55;
          ctx.lineWidth = 1.8;
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }
}

/**
 * Main chromatography paper renderer (High-DPI canvas):
 * Restored 1f2db2f painterly radial-gradient pigment blooms, blended union fresh discs with
 * cream-halo pips, and fixed corner bottle identity markers (G TL, V TR, O BL, K BR),
 * adapted for merged binary set physics with fixed triangle vertex positions.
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

  // 1. Warm cotton chromatography filter paper background (1f2db2f palette)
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

  ctx.strokeStyle = opts.isSolved ? 'rgba(37, 121, 78, 0.36)' : 'rgba(116, 103, 82, 0.28)';
  ctx.lineWidth = opts.isSolved ? 1.4 : 1;
  ctx.strokeRect(gridX + 0.5, gridY + 0.5, gridW - 1, gridH - 1);

  // 2. Woven cellulose tan hairlines & empty-cell registration dots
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

  ctx.fillStyle = `rgba(116, 103, 82, ${0.2 - dryAmount * 0.09})`;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const idx = y * cols + x;
      if (opts.board.wax[idx]) continue;
      if (cellHasAny(opts.board.cells[idx])) continue;
      if (targetBracketAlpha > 0.01 && cellHasAny(opts.targetBoard.cells[idx])) continue;
      const cx = gridX + (x + 0.5) * cellSize;
      const cy = gridY + (y + 0.5) * cellSize;
      ctx.beginPath();
      ctx.arc(cx, cy, 1.05, 0, Math.PI * 2);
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

  // 4. Wax matte gold gradient tiles (1f2db2f styling; nothing else on wax cells)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (opts.board.wax[y * cols + x]) {
        drawWaxCell(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
      }
    }
  }

  // 5. Preview translucent trail strictly BEHIND glyphs & targets (1-1 & 1-2 only)
  if (opts.landingPreview && !opts.animation && !opts.isSolved) {
    drawLandingPreview(ctx, geom, opts.landingPreview);
  }

  // 6. Lingering replay watercolour ribbons (Finish Replay ONLY)
  if (perf && perf.ribbons.length > 0 && perf.ribbonAlpha > 0.01) {
    drawReplayRibbons(ctx, geom, perf.ribbons, perf.ribbonAlpha);
  }

  // Precompute present-turn drops per cell
  const presentTurnDropCells = new Set<number>();
  const presentTurnInksByCell = new Map<number, InkId[]>();
  for (const d of opts.programDrops) {
    if (d.turn !== opts.playheadTurn) continue;
    const idx = d.y * cols + d.x;
    presentTurnDropCells.add(idx);
    const list = presentTurnInksByCell.get(idx);
    if (list) list.push(d.ink);
    else presentTurnInksByCell.set(idx, [d.ink]);
  }

  const allowMatchTicks =
    !opts.animation &&
    !opts.isInspectingEarlierTurn &&
    !opts.suppressMatchTicks &&
    targetBracketAlpha > 0.5;

  // 7. Target frames (outermost inside cell, full opacity) & cell contents
  if (opts.animation) {
    // Draw target frames + hollow missing glyphs underneath animations
    if (targetBracketAlpha > 0.01) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const idx = y * cols + x;
          if (opts.board.wax[idx]) continue;
          const tCell = opts.targetBoard.cells[idx];
          if (!cellHasAny(tCell)) continue;
          drawTargetFrame(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize, false, targetBracketAlpha);
          const cx = gridX + (x + 0.5) * cellSize;
          const cy = gridY + (y + 0.5) * cellSize;
          drawEmptyTargetGlyphs(ctx, cx, cy, cellSize, tCell, opts.showLetterLabels, targetBracketAlpha);
        }
      }
    }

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
        opts.showLetterLabels,
        opts.targetBoard,
        targetBracketAlpha
      );
    }
  } else {
    const ghostDrop =
      selectedDrop && selectedDrop.turn !== opts.playheadTurn ? selectedDrop : null;
    const ghostIdx = ghostDrop ? ghostDrop.y * cols + ghostDrop.x : -1;

    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        if (opts.board.wax[idx]) continue;

        const cellX = gridX + x * cellSize;
        const cellY = gridY + y * cellSize;
        const cx = cellX + cellSize * 0.5;
        const cy = cellY + cellSize * 0.5;

        const live = opts.board.cells[idx];
        const target = opts.targetBoard.cells[idx];
        const hasLive = cellHasAny(live);
        const hasTarget = targetBracketAlpha > 0.01 && cellHasAny(target);
        const matched = hasTarget && allowMatchTicks && cellsEqual(live, target);
        const isFreshDropCell = presentTurnDropCells.has(idx) && hasLive;
        const isGhostHere = idx === ghostIdx && ghostDrop !== null;

        // 7a. Target frame is outermost (inside selection frame) and full opacity
        if (hasTarget) {
          drawTargetFrame(ctx, cellX, cellY, cellSize, matched, targetBracketAlpha);
        }

        // 7b. Selected ghost drop when NO present-turn drop occupies this cell
        if (isGhostHere && !isFreshDropCell) {
          const fullOpacityMask: CellState = {
            B: live.B || (hasTarget && target.B),
            P: live.P || (hasTarget && target.P),
            Y: live.Y || (hasTarget && target.Y),
          };
          drawGhostDropDisc(
            ctx,
            cx,
            cy,
            cellSize,
            ghostDrop.ink,
            hasLive ? null : fullOpacityMask,
            opts.showLetterLabels
          );
        }

        // 7c. Exact 1f2db2f live cell spot: IDENTICAL full-size bloom (1 pigment) or
        // blended union disc (2-3 pigments) for BOTH fresh drops and washed/printed cells.
        if (hasLive) {
          drawLiveCellSpot(
            ctx,
            cx,
            cy,
            cellSize,
            live,
            opts.showLetterLabels,
            1,
            1,
            dryAmount
          );

          // Partial target: show crisp hollow missing badges along the bottom rim
          if (hasTarget && !matched) {
            const missing = PIGMENTS.filter((p) => target[p] && !live[p]);
            if (missing.length > 0) {
              drawTargetMissingBadges(
                ctx,
                cx,
                cy,
                cellSize,
                missing,
                opts.showLetterLabels,
                targetBracketAlpha
              );
            }
          }

          // Combined state: selected ghost over a present drop in the same cell (e.g. 2-4 B5)
          if (isFreshDropCell && isGhostHere) {
            drawGhostRingOverPresentDisc(ctx, cx, cy, cellSize, ghostDrop.ink);
          }
        } else if (hasTarget) {
          drawEmptyTargetGlyphs(
            ctx,
            cx,
            cy,
            cellSize,
            target,
            opts.showLetterLabels,
            targetBracketAlpha
          );
        }
      }
    }
  }

  // 8. Banned cell hatch while a bottle is armed or dragged:
  // ONLY wax OR a cell already holding that exact bottle this turn.
  // Draws OVER target and wax cells with contents cleanly readable underneath.
  const activePlacementInk = opts.bottleDrag?.ink ?? opts.armedInk;
  if (activePlacementInk && !opts.animation && !opts.isSolved) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const idx = y * cols + x;
        const isWaxCell = opts.board.wax[idx];
        const sameTurnInks = presentTurnInksByCell.get(idx);
        const isExactDuplicate = Boolean(sameTurnInks && sameTurnInks.includes(activePlacementInk));
        if (isWaxCell || isExactDuplicate) {
          drawBannedCellHatch(ctx, gridX + x * cellSize, gridY + y * cellSize, cellSize);
        }
      }
    }
  }

  // 9. Selected drop pigment spot highlights (subtle outline on downstream owned cells)
  if (!opts.animation && selectedDrop && opts.selectedSpotCells && opts.selectedSpotCells.length > 0) {
    const inkCol = INK_META[selectedDrop.ink].bottleColor;
    ctx.save();
    ctx.strokeStyle = inkCol;
    ctx.globalAlpha = 0.48;
    ctx.lineWidth = 1.65;
    for (const sc of opts.selectedSpotCells) {
      if (sc.x === selectedDrop.x && sc.y === selectedDrop.y) continue;
      const sx = gridX + sc.x * cellSize;
      const sy = gridY + sc.y * cellSize;
      roundRectPath(ctx, sx + 1.5, sy + 1.5, cellSize - 3, cellSize - 3, Math.max(4, cellSize * 0.13));
      ctx.stroke();
    }
    ctx.restore();
  }

  // 10. Fixed-corner bottle identity markers (Green TL, Purple TR, Orange BL, Black BR)
  // Always visible for every drop in programDrops: solid present, hollow ghost other-turn,
  // enlarged + letter badge when selected (plus high-contrast outer selection frame).
  drawDropOriginCorners(
    ctx,
    geom,
    opts.programDrops,
    opts.playheadTurn,
    opts.selectedDropId,
    opts.boardDrag ?? null,
    Boolean(opts.animation),
    originAlpha
  );

  // 11. Active board drop drag overlay
  if (opts.boardDrag) {
    drawBoardDragOverlay(ctx, geom, opts.boardDrag);
  }

  // 12. Active bottle drag-out target highlight
  if (opts.bottleDrag && opts.bottleDrag.targetCell) {
    drawBottleDragBoardHighlight(
      ctx,
      geom,
      opts.bottleDrag,
      opts.board,
      opts.showLetterLabels
    );
  }

  // 13. Subtle hover reticle when a bottle is armed (desktop pointer convenience)
  if (
    opts.hoverCell &&
    opts.armedInk &&
    !opts.bottleDrag &&
    !opts.boardDrag &&
    !opts.animation &&
    !opts.isSolved
  ) {
    const { x, y } = opts.hoverCell;
    const idx = y * cols + x;
    const isWax = opts.board.wax[idx];
    const sameTurnInks = presentTurnInksByCell.get(idx);
    const isExactDup = Boolean(sameTurnInks && sameTurnInks.includes(opts.armedInk));
    const tx = gridX + x * cellSize;
    const ty = gridY + y * cellSize;
    ctx.save();
    roundRectPath(ctx, tx + 1.5, ty + 1.5, cellSize - 3, cellSize - 3, 5);
    if (isWax || isExactDup) {
      ctx.strokeStyle = 'rgba(168, 38, 38, 0.72)';
      ctx.lineWidth = 1.8;
    } else {
      ctx.strokeStyle = INK_META[opts.armedInk].bottleColor;
      ctx.globalAlpha = 0.7;
      ctx.lineWidth = 1.8;
    }
    ctx.stroke();
    ctx.restore();
  }

  // 14. Ink drop capillary ripples
  for (const rp of opts.ripples) {
    const elapsed = opts.now - rp.startTime;
    if (elapsed < 0 || elapsed > rp.durationMs) continue;
    const p = elapsed / rp.durationMs;
    const cx = gridX + (rp.x + 0.5) * cellSize;
    const cy = gridY + (rp.y + 0.5) * cellSize;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, cellSize * (0.16 + easeOutCubic(p) * 0.34), 0, Math.PI * 2);
    ctx.strokeStyle = rp.color;
    ctx.globalAlpha = (1 - p) * 0.55;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  // 15. Solved soft botanical paper border shimmer
  if (opts.solvedPulseAt !== null) {
    const elapsed = opts.now - opts.solvedPulseAt;
    if (elapsed >= 0 && elapsed < 1100) {
      const p = elapsed / 1100;
      const alpha = Math.sin(p * Math.PI) * 0.45;
      ctx.save();
      ctx.strokeStyle = `rgba(37, 121, 78, ${alpha})`;
      ctx.lineWidth = 4;
      ctx.strokeRect(gridX + 2, gridY + 2, gridW - 4, gridH - 4);
      ctx.restore();
    }
  }

  ctx.restore();
  return geom;
}
