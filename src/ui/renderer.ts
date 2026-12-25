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
  /** All drops in the programme (present-turn fresh discs & selected-drop ghost/focus) */
  programDrops: readonly ProgramDrop[];
  /** Currently selected drop ID (high-contrast focus frame + K/G/V/O badge; ghost only if other turn) */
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
 * - Blue circle (● / B): top centre
 * - Pink diamond (◆ / P): bottom left
 * - Yellow triangle (▲ / Y): bottom right
 */
export function getPigmentVertexOffset(
  pigment: Pigment,
  cellSize: number
): { dx: number; dy: number } {
  if (pigment === 'B') {
    return { dx: 0, dy: -cellSize * 0.155 };
  }
  if (pigment === 'P') {
    return { dx: -cellSize * 0.146, dy: cellSize * 0.115 };
  }
  return { dx: cellSize * 0.146, dy: cellSize * 0.115 };
}

/**
 * Map a cell's merged pigment set to the exact union ink disc colour:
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
    const d = r * 1.16;
    ctx.moveTo(cx, cy - d);
    ctx.lineTo(cx + d, cy);
    ctx.lineTo(cx, cy + d);
    ctx.lineTo(cx - d, cy);
    ctx.closePath();
  } else {
    const h = r * 1.12;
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
 * Restored 1f2db2f matte gold gradient beeswax barrier tile (#EFE0B2 to #D3B56A, border #B59449).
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

  ctx.strokeStyle = 'rgba(136, 70, 52, 0.32)';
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
 * Draw a single vertex glyph on open paper (washed/printed pigment OR target hollow glyph).
 */
function drawPaperVertexGlyph(
  ctx: CanvasRenderingContext2D,
  pigment: Pigment,
  gx: number,
  gy: number,
  cellSize: number,
  mode: 'solid' | 'hollow',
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
    const fontSize = Math.max(8.5, Math.round(cellSize * 0.275));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (mode === 'solid') {
      ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = '#FAF7F0';
      ctx.strokeText(pigment, gx, gy + 0.5);
      ctx.fillStyle = pigment === 'Y' ? '#B36B00' : meta.color;
      ctx.fillText(pigment, gx, gy + 0.5);
    } else {
      // Muted letter for wanted-but-missing target vertex
      ctx.font = `500 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.globalAlpha = alpha * 0.62;
      ctx.lineWidth = 2.4;
      ctx.strokeStyle = 'rgba(250, 247, 240, 0.94)';
      ctx.strokeText(pigment, gx, gy + 0.5);
      ctx.fillStyle = pigment === 'Y' ? '#B36B00' : meta.color;
      ctx.fillText(pigment, gx, gy + 0.5);
    }
  } else {
    const r = Math.max(3.2, cellSize * 0.108);
    if (mode === 'solid') {
      // Subtle paper halo keeps glyph crisp over preview trails & hatches
      ctx.fillStyle = '#FAF7F0';
      drawShape(ctx, meta.shape, gx, gy, r + 1.25, 'fill');

      ctx.fillStyle = meta.color;
      drawShape(ctx, meta.shape, gx, gy, r, 'fill');

      ctx.strokeStyle = meta.strokeColor;
      ctx.lineWidth = Math.max(0.95, cellSize * 0.028) + dry * 0.35;
      drawShape(ctx, meta.shape, gx, gy, r, 'stroke');
    } else {
      // Hollow stroked glyph at full opacity
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = alpha * 0.12;
      drawShape(ctx, meta.shape, gx, gy, r, 'fill');

      ctx.globalAlpha = alpha;
      ctx.strokeStyle = pigment === 'Y' ? '#B57000' : meta.color;
      ctx.lineWidth = Math.max(1.45, cellSize * 0.044);
      drawShape(ctx, meta.shape, gx, gy, r, 'stroke');
    }
  }

  ctx.restore();
}

/**
 * Draw a single cream vertex glyph INSIDE a fresh drop disc (or ghost disc).
 */
function drawDiscVertexGlyph(
  ctx: CanvasRenderingContext2D,
  pigment: Pigment,
  gx: number,
  gy: number,
  cellSize: number,
  mode: 'solid' | 'hollow',
  showLetterLabels: boolean,
  alpha = 1
) {
  const meta = PIGMENT_META[pigment];
  ctx.save();

  if (showLetterLabels) {
    const fontSize = Math.max(8, Math.round(cellSize * 0.25));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (mode === 'solid') {
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      ctx.fillText(pigment, gx, gy + 0.5);
    } else {
      // Muted hollow-feeling cream letter for wanted-but-missing inside a fresh drop on target
      ctx.globalAlpha = alpha * 0.56;
      ctx.font = `400 ${fontSize}px "JetBrains Mono", monospace`;
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      ctx.fillText(pigment, gx, gy + 0.5);
      // Subtle ring cue around muted missing letter inside dark disc so it reads clearly vs solid
      ctx.beginPath();
      ctx.arc(gx, gy, Math.max(3.8, fontSize * 0.56), 0, Math.PI * 2);
      ctx.strokeStyle = CREAM_GLYPH_COLOR;
      ctx.globalAlpha = alpha * 0.45;
      ctx.lineWidth = 0.9;
      ctx.setLineDash([1.6, 1.4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else {
    const r = Math.max(2.7, cellSize * 0.092);
    if (mode === 'solid') {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = CREAM_GLYPH_COLOR;
      drawShape(ctx, meta.shape, gx, gy, r, 'fill');
    } else {
      // Hollow cream outline for wanted-but-missing inside a fresh drop on target
      ctx.globalAlpha = alpha * 0.94;
      ctx.strokeStyle = CREAM_GLYPH_COLOR;
      ctx.lineWidth = Math.max(1.25, cellSize * 0.036);
      drawShape(ctx, meta.shape, gx, gy, r, 'stroke');
    }
  }

  ctx.restore();
}

/**
 * Draw a single fresh drop union disc inset inside the target frame, with cream glyphs
 * at the fixed triangle vertices following the per-vertex target rule.
 */
function drawFreshDropDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  cellSize: number,
  live: CellState,
  target: CellState | null,
  showLetterLabels: boolean,
  alpha = 1,
  scale = 1
) {
  const discColor = getUnionDiscColor(live);
  const discR = cellSize * 0.36;

  ctx.save();
  ctx.globalAlpha = alpha;
  if (scale !== 1) {
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.translate(-cx, -cy);
  }

  // Subtle paper contact shadow
  ctx.beginPath();
  ctx.arc(cx, cy + 0.9, discR, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(32, 24, 14, 0.14)';
  ctx.fill();

  // Solid union-coloured ink disc
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fillStyle = discColor;
  ctx.fill();

  // Subtle specular rim for depth & greyscale separation
  ctx.strokeStyle = 'rgba(250, 247, 240, 0.24)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Cream glyphs at the fixed triangle vertices
  for (const p of PIGMENTS) {
    const present = live[p];
    const wanted = Boolean(target && target[p]);
    if (!present && !wanted) continue;
    const { dx, dy } = getPigmentVertexOffset(p, cellSize);
    drawDiscVertexGlyph(
      ctx,
      p,
      cx + dx,
      cy + dy,
      cellSize,
      present ? 'solid' : 'hollow',
      showLetterLabels,
      1
    );
  }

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
  // Faded disc fill
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.fillStyle = meta.bottleColor;
  ctx.globalAlpha = 0.24;
  ctx.fill();

  // Dashed outline
  ctx.beginPath();
  ctx.arc(cx, cy, discR, 0, Math.PI * 2);
  ctx.strokeStyle = meta.bottleColor;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.65;
  ctx.setLineDash([3.8, 2.4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Faded cream/tinted glyphs inside ghost disc (skip any vertex that will be drawn at full opacity by live/target)
  for (const p of meta.pigments) {
    if (skipVertices && skipVertices[p]) continue;
    const { dx, dy } = getPigmentVertexOffset(p, cellSize);
    drawDiscVertexGlyph(ctx, p, cx + dx, cy + dy, cellSize, 'solid', showLetterLabels, 0.56);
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
  const ringR = cellSize * 0.382;

  ctx.save();
  // Crisp paper halo so the ghost ring reads cleanly even over a dark Black/Purple disc
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = '#FAF7F0';
  ctx.globalAlpha = 0.92;
  ctx.lineWidth = 3.2;
  ctx.stroke();

  // Dashed ghost ring in the ghost bottle's colour
  ctx.beginPath();
  ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = meta.bottleColor;
  ctx.globalAlpha = 0.94;
  ctx.lineWidth = 2.0;
  ctx.setLineDash([4.2, 2.6]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
}

/**
 * Draw target cell frame (always outermost among board elements and full opacity):
 * - Unmatched: dashed bracket frame (#685D4E)
 * - Matched: solid frame (#25794E) + subtle emerald tint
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

  // Inset enough so a Selected Drop focus frame sits cleanly OUTSIDE the target frame
  const pad = Math.max(3.2, s * 0.088);
  const rx = x + pad;
  const ry = y + pad;
  const box = s - pad * 2;
  const rad = Math.max(3.5, s * 0.115);

  ctx.save();
  if (matched) {
    roundRectPath(ctx, rx, ry, box, box, rad);
    ctx.fillStyle = `rgba(37, 121, 78, ${0.095 * opacityScale})`;
    ctx.fill();

    ctx.strokeStyle = TARGET_MATCHED_FRAME_COLOR;
    ctx.globalAlpha = opacityScale;
    ctx.lineWidth = Math.max(1.85, s * 0.055);
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Unmatched: crisp dashed bracket frame (#685D4E) at full opacity
  roundRectPath(ctx, rx, ry, box, box, rad);
  ctx.fillStyle = `rgba(104, 93, 78, ${0.03 * opacityScale})`;
  ctx.fill();

  const arm = Math.max(4.5, box * 0.24);
  const lw = Math.max(1.6, s * 0.046);
  ctx.strokeStyle = TARGET_MISMATCH_FRAME_COLOR;
  ctx.globalAlpha = opacityScale;
  ctx.lineWidth = lw;
  ctx.lineCap = 'square';
  ctx.lineJoin = 'miter';

  // 4 crisp corner brackets
  ctx.beginPath();
  // Top-left
  ctx.moveTo(rx, ry + arm);
  ctx.lineTo(rx, ry);
  ctx.lineTo(rx + arm, ry);
  // Top-right
  ctx.moveTo(rx + box - arm, ry);
  ctx.lineTo(rx + box, ry);
  ctx.lineTo(rx + box, ry + arm);
  // Bottom-right
  ctx.moveTo(rx + box, ry + box - arm);
  ctx.lineTo(rx + box, ry + box);
  ctx.lineTo(rx + box - arm, ry + box);
  // Bottom-left
  ctx.moveTo(rx + arm, ry + box);
  ctx.lineTo(rx, ry + box);
  ctx.lineTo(rx, ry + box - arm);
  ctx.stroke();

  // Short centre dashes between corner brackets so the frame unmistakably reads as a dashed bracket frame
  const midDash = Math.max(2.5, box * 0.13);
  const cx = rx + box / 2;
  const cy = ry + box / 2;
  ctx.lineWidth = Math.max(1.25, lw * 0.82);
  ctx.globalAlpha = 0.72 * opacityScale;
  ctx.beginPath();
  ctx.moveTo(cx - midDash / 2, ry);
  ctx.lineTo(cx + midDash / 2, ry);
  ctx.moveTo(cx - midDash / 2, ry + box);
  ctx.lineTo(cx + midDash / 2, ry + box);
  ctx.moveTo(rx, cy - midDash / 2);
  ctx.lineTo(rx, cy + midDash / 2);
  ctx.moveTo(rx + box, cy - midDash / 2);
  ctx.lineTo(rx + box, cy + midDash / 2);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw Selected Drop high-contrast focus frame (OUTSIDE any target frame)
 * plus small bottle-letter badge (K/G/V/O) on top-right corner.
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
  const meta = INK_META[selectedDrop.ink];
  const isOtherTurn = selectedDrop.turn !== playheadTurn;

  ctx.save();

  // High-contrast outer focus frame (sits outside target frame at pad = 0.9px)
  const pad = 0.9;
  const rad = Math.max(4, cellSize * 0.13);
  roundRectPath(ctx, x + pad, y + pad, cellSize - pad * 2, cellSize - pad * 2, rad);

  // Thin cream halo for guaranteed contrast on every background
  ctx.strokeStyle = '#FAF7F0';
  ctx.globalAlpha = 0.88;
  ctx.lineWidth = 3.1;
  ctx.stroke();

  // Crisp high-contrast focus stroke
  ctx.strokeStyle = '#1D1814';
  ctx.globalAlpha = 0.96;
  ctx.lineWidth = 1.95;
  if (isOtherTurn) ctx.setLineDash([4.2, 2.4]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small bottle-letter badge (K / G / V / O) on top-right cell corner
  const badgeW = Math.max(11.5, Math.round(cellSize * 0.31));
  const badgeH = Math.max(11.5, Math.round(cellSize * 0.31));
  const bx = x + cellSize - badgeW - 0.5;
  const by = y + 0.5;

  ctx.globalAlpha = 1;
  roundRectPath(ctx, bx - 1, by - 1, badgeW + 2, badgeH + 2, 4.2);
  ctx.fillStyle = '#FAF7F0';
  ctx.fill();

  roundRectPath(ctx, bx, by, badgeW, badgeH, 3.4);
  ctx.fillStyle = meta.bottleColor;
  ctx.fill();

  ctx.fillStyle = CREAM_GLYPH_COLOR;
  ctx.font = `700 ${Math.max(8, Math.round(badgeH * 0.72))}px "JetBrains Mono", monospace`;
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
    drawFreshDropDisc(ctx, cx, cy, cellSize, merged, null, showLetterLabels, 0.55, 0.95);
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
    const v = getPigmentVertexOffset(rb.pigment, cellSize);
    const x0 = gridX + (rb.fromX + 0.5) * cellSize + v.dx;
    const y0 = gridY + (rb.fromY + 0.5) * cellSize + v.dy;
    const x1 = gridX + (rb.toX + 0.5) * cellSize + v.dx;
    const y1 = gridY + (rb.toY + 0.5) * cellSize + v.dy;
    const meta = PIGMENT_META[rb.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.18, meta.lightFill);
    grad.addColorStop(1, meta.color);

    ctx.globalAlpha = 0.34 * ribbonAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.globalAlpha = 0.24 * ribbonAlpha;
    ctx.strokeStyle = meta.color;
    ctx.lineWidth = Math.max(1.35, cellSize * 0.044);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.restore();
  }
}

/**
 * Draw 1-wash translucent landing preview ONLY on 1-1 & 1-2, strictly BEHIND glyphs & vertices.
 */
function drawLandingPreview(
  ctx: CanvasRenderingContext2D,
  geom: BoardGeometry,
  preview: WashResult
) {
  const { gridX, gridY, cellSize } = geom;

  for (const m of preview.motions) {
    if (m.actualSteps === 0) continue;
    const v = getPigmentVertexOffset(m.pigment, cellSize);
    const x0 = gridX + (m.fromX + 0.5) * cellSize + v.dx;
    const y0 = gridY + (m.fromY + 0.5) * cellSize + v.dy;
    const x1 = gridX + (m.toX + 0.5) * cellSize + v.dx;
    const y1 = gridY + (m.toY + 0.5) * cellSize + v.dy;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    // Soft translucent watercolour trail behind glyphs
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.25, meta.lightFill);
    grad.addColorStop(1, meta.lightFill);
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = grad;
    ctx.lineWidth = Math.max(4.5, cellSize * 0.16);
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
    ctx.globalAlpha = 0.34;
    ctx.lineWidth = Math.max(1.2, cellSize * 0.036);
    ctx.setLineDash([3, 3]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Soft landing halo behind destination vertex (never covers vertex glyph)
    ctx.beginPath();
    ctx.arc(x1, y1, Math.max(4.6, cellSize * 0.155), 0, Math.PI * 2);
    ctx.fillStyle = meta.color;
    ctx.globalAlpha = 0.12;
    ctx.fill();
    ctx.strokeStyle = meta.color;
    ctx.globalAlpha = 0.52;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([2.2, 2]);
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

  // 2. Capillary trails from origin vertex -> current interpolated vertex
  const effectiveTrailAlpha = lingerTrails ? Math.max(0.34, frame.trailAlpha) : frame.trailAlpha;
  for (const sample of frame.motionSamples) {
    const m = sample.motion;
    if (m.actualSteps === 0 || effectiveTrailAlpha <= 0.01 || sample.localP <= 0.01) continue;

    const v = getPigmentVertexOffset(m.pigment, cellSize);
    const x0 = gridX + (m.fromX + 0.5) * cellSize + v.dx;
    const y0 = gridY + (m.fromY + 0.5) * cellSize + v.dy;
    const curX = gridX + (sample.gridX + 0.5) * cellSize + v.dx;
    const curY = gridY + (sample.gridY + 0.5) * cellSize + v.dy;
    const meta = PIGMENT_META[m.pigment];

    ctx.save();
    const grad = ctx.createLinearGradient(x0, y0, curX, curY);
    grad.addColorStop(0, 'rgba(250, 247, 240, 0)');
    grad.addColorStop(0.22, meta.lightFill);
    grad.addColorStop(1, meta.color);
    ctx.globalAlpha = effectiveTrailAlpha;
    ctx.strokeStyle = grad;
    ctx.lineWidth = cellSize * 0.22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(curX, curY);
    ctx.stroke();

    if (lingerTrails) {
      ctx.globalAlpha = 0.24;
      ctx.strokeStyle = meta.color;
      ctx.lineWidth = Math.max(1.35, cellSize * 0.044);
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(curX, curY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Vertex-positioned glyphs gliding smoothly along their lane
  if (!frame.inSettledPhase) {
    for (const sample of frame.motionSamples) {
      const m = sample.motion;
      const v = getPigmentVertexOffset(m.pigment, cellSize);
      const gx = gridX + (sample.gridX + 0.5) * cellSize + v.dx;
      const gy = gridY + (sample.gridY + 0.5) * cellSize + v.dy;
      drawPaperVertexGlyph(ctx, m.pigment, gx, gy, cellSize, 'solid', showLetterLabels, 0.96, 1, 0);

      if ((m.hitWax || m.hitMerge) && sample.localP > 0.85) {
        const pulse = (sample.localP - 0.85) / 0.15;
        ctx.save();
        ctx.beginPath();
        ctx.arc(gx, gy, cellSize * (0.14 + pulse * 0.12), 0, Math.PI * 2);
        ctx.strokeStyle = m.hitWax ? '#B59449' : PIGMENT_META[m.pigment].color;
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
        for (const p of PIGMENTS) {
          if (!c[p]) continue;
          const v = getPigmentVertexOffset(p, cellSize);
          drawPaperVertexGlyph(ctx, p, cx + v.dx, cy + v.dy, cellSize, 'solid', showLetterLabels, 1);
        }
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
  targetBoard: BoardState,
  targetBracketAlpha: number
) {
  const { gridX, gridY, cellSize } = geom;
  const frame = evaluateDropBeatFrame(canonicalU);
  const cols = step.baseBoard.width;
  const rows = step.baseBoard.height;

  // Group drops in this turn by cell so multiple drops in one cell animate as one merged disc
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
      const tCell = targetBracketAlpha > 0.01 ? targetBoard.cells[idx] : null;
      const cellDrops = dropsByCell.get(key);

      if (cellDrops && canonicalU >= 0.96) {
        const afterCell = step.afterBoard.cells[idx];
        drawFreshDropDisc(
          ctx,
          cx,
          cy,
          cellSize,
          afterCell,
          tCell && cellHasAny(tCell) ? tCell : null,
          showLetterLabels,
          1,
          1
        );
        continue;
      }

      // Draw resting base pigments underneath
      const baseCell = step.baseBoard.cells[idx];
      if (cellHasAny(baseCell)) {
        for (const p of PIGMENTS) {
          if (!baseCell[p]) continue;
          const v = getPigmentVertexOffset(p, cellSize);
          drawPaperVertexGlyph(ctx, p, cx + v.dx, cy + v.dy, cellSize, 'solid', showLetterLabels, 1);
        }
      }

      // Entering/retracting fresh drop union disc
      if (cellDrops) {
        const afterCell = step.afterBoard.cells[idx];
        drawFreshDropDisc(
          ctx,
          cx,
          cy,
          cellSize,
          afterCell,
          tCell && cellHasAny(tCell) ? tCell : null,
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
 * Main chromatography paper renderer (High-DPI canvas, fixed triangle-vertex visual grammar).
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

  // 2. Woven cellulose tan hairlines & center registration dots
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
    // Draw target frames + hollow glyphs underneath animations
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
          for (const p of PIGMENTS) {
            if (!tCell[p]) continue;
            const v = getPigmentVertexOffset(p, cellSize);
            drawPaperVertexGlyph(
              ctx,
              p,
              cx + v.dx,
              cy + v.dy,
              cellSize,
              'hollow',
              opts.showLetterLabels,
              targetBracketAlpha
            );
          }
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
        const hasTarget = targetBracketAlpha > 0.01 && cellHasAny(target);
        const matched = hasTarget && allowMatchTicks && cellsEqual(live, target);
        const isFreshDropCell = presentTurnDropCells.has(idx) && cellHasAny(live);
        const isGhostHere = idx === ghostIdx && ghostDrop !== null;

        // 7a. Target frame is ALWAYS outermost (inside selection frame) and full opacity
        if (hasTarget) {
          drawTargetFrame(ctx, cellX, cellY, cellSize, matched, targetBracketAlpha);
        }

        // 7b. Ghost drop when NO present-turn drop occupies this cell:
        // Draw faded ghost disc & glyphs underneath so target frame & hollow/live glyphs stay full opacity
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
            fullOpacityMask,
            opts.showLetterLabels
          );
        }

        // 7c. Fresh drop this turn (single union disc inset inside target frame, cream glyphs)
        // OR washed/printed/target pigments at fixed triangle vertices
        if (isFreshDropCell) {
          drawFreshDropDisc(
            ctx,
            cx,
            cy,
            cellSize,
            live,
            hasTarget ? target : null,
            opts.showLetterLabels,
            1,
            1
          );

          // Combined state: selected ghost over a present drop in the same cell (e.g. 2-4 B5)
          // Present disc stays solid underneath; ghost ring draws above it (never visually merged!)
          if (isGhostHere) {
            drawGhostRingOverPresentDisc(ctx, cx, cy, cellSize, ghostDrop.ink);
          }
        } else {
          // Washed-in, printed, or target-only cell: per-vertex rule at fixed triangle vertices
          for (const p of PIGMENTS) {
            const present = live[p];
            const wanted = hasTarget && target[p];
            if (!present && !wanted) continue;
            const v = getPigmentVertexOffset(p, cellSize);
            drawPaperVertexGlyph(
              ctx,
              p,
              cx + v.dx,
              cy + v.dy,
              cellSize,
              present ? 'solid' : 'hollow',
              opts.showLetterLabels,
              present ? 1 : targetBracketAlpha,
              1,
              present ? dryAmount : 0
            );
          }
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

  // 9. Selected drop overlay: subtle spot highlights + outer focus frame + bottle-letter badge (K/G/V/O)
  if (!opts.animation && selectedDrop) {
    if (opts.selectedSpotCells && opts.selectedSpotCells.length > 0) {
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

    drawSelectedDropOverlay(ctx, geom, selectedDrop, opts.playheadTurn);
  }

  // 10. Board drop drag overlay & dock bottle drag-out board highlight
  if (!opts.animation && opts.boardDrag) {
    drawBoardDragOverlay(ctx, geom, opts.boardDrag);
  }
  if (!opts.animation && opts.bottleDrag) {
    drawBottleDragBoardHighlight(ctx, geom, opts.bottleDrag, opts.board, opts.showLetterLabels);
  }

  // 11. Interactive dot placement ripples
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

  // 12. Desktop hover preview — ARMED ONLY!
  if (
    !opts.animation &&
    !opts.boardDrag &&
    !opts.bottleDrag &&
    opts.armedInk !== null &&
    opts.hoverCell &&
    !opts.isSolved
  ) {
    const { x, y } = opts.hoverCell;
    const idx = y * cols + x;
    const tx = gridX + x * cellSize;
    const ty = gridY + y * cellSize;
    const cx = tx + cellSize * 0.5;
    const cy = ty + cellSize * 0.5;
    const isWaxCell = opts.board.wax[idx];
    const sameTurnInks = presentTurnInksByCell.get(idx);
    const isBanned = isWaxCell || Boolean(sameTurnInks && sameTurnInks.includes(opts.armedInk));

    ctx.save();
    if (isBanned) {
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
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.7;
      ctx.stroke();

      const existing = opts.board.cells[idx];
      const merged: CellState = { B: existing.B, P: existing.P, Y: existing.Y };
      for (const p of meta.pigments) merged[p] = true;
      drawFreshDropDisc(ctx, cx, cy, cellSize, merged, null, opts.showLetterLabels, 0.36, 0.94);
    }
    ctx.restore();
  }

  // 12b. Amber dashed frame when washes are queued ahead of the playhead
  if (opts.isInspectingEarlierTurn && !opts.isSolved && !opts.animation) {
    ctx.save();
    ctx.strokeStyle = 'rgba(196, 123, 23, 0.56)';
    ctx.lineWidth = 2.5;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(gridX + 1.5, gridY + 1.5, gridW - 3, gridH - 3);
    ctx.setLineDash([]);
    ctx.restore();
  }

  // 13. Subtle emerald celebration glow when solved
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
