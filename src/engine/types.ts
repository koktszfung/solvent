export type Pigment = 'B' | 'P' | 'Y';
export type InkId = 'K' | 'G' | 'V' | 'O';
export type SolventId = 'water' | 'ethanol';
export type Direction = 'E' | 'W' | 'S' | 'N';

export const PIGMENTS: readonly Pigment[] = ['B', 'P', 'Y'] as const;
export const ALL_INKS: readonly InkId[] = ['K', 'G', 'V', 'O'] as const;
export const ALL_SOLVENTS: readonly SolventId[] = ['water', 'ethanol'] as const;
export const ALL_DIRECTIONS: readonly Direction[] = ['E', 'W', 'S', 'N'] as const;

export interface PigmentMeta {
  id: Pigment;
  name: string;
  shape: 'circle' | 'diamond' | 'triangle';
  symbol: string;
  color: string;
  deepColor: string;
  lightFill: string;
  strokeColor: string;
}

export const PIGMENT_META: Record<Pigment, PigmentMeta> = {
  B: {
    id: 'B',
    name: 'Blue',
    shape: 'circle',
    symbol: '●',
    color: '#1D56A8',
    deepColor: '#0E3470',
    lightFill: 'rgba(29, 86, 168, 0.22)',
    strokeColor: '#133C7A',
  },
  P: {
    id: 'P',
    name: 'Pink',
    shape: 'diamond',
    symbol: '◆',
    color: '#C8286B',
    deepColor: '#8B1046',
    lightFill: 'rgba(200, 40, 107, 0.22)',
    strokeColor: '#91164B',
  },
  Y: {
    id: 'Y',
    name: 'Yellow',
    shape: 'triangle',
    symbol: '▲',
    color: '#DC9000',
    deepColor: '#9A5B00',
    lightFill: 'rgba(232, 166, 14, 0.28)',
    strokeColor: '#945B00',
  },
};

export interface InkMeta {
  id: InkId;
  name: string;
  shortName: string;
  pigments: readonly Pigment[];
  bottleColor: string;
  swatchColor: string;
  keyHint: string;
}

export const INK_META: Record<InkId, InkMeta> = {
  K: {
    id: 'K',
    name: 'Black',
    shortName: 'Blk',
    pigments: ['B', 'P', 'Y'],
    bottleColor: '#27232A',
    swatchColor: '#27232A',
    keyHint: '1',
  },
  G: {
    id: 'G',
    name: 'Green',
    shortName: 'Grn',
    pigments: ['B', 'Y'],
    bottleColor: '#1E7A50',
    swatchColor: '#1E7A50',
    keyHint: '2',
  },
  V: {
    id: 'V',
    name: 'Purple',
    shortName: 'Prp',
    pigments: ['B', 'P'],
    bottleColor: '#6B3691',
    swatchColor: '#6B3691',
    keyHint: '3',
  },
  O: {
    id: 'O',
    name: 'Orange',
    shortName: 'Org',
    pigments: ['P', 'Y'],
    bottleColor: '#D65C14',
    swatchColor: '#D65C14',
    keyHint: '4',
  },
};

export type CornerId = 'TL' | 'TR' | 'BL' | 'BR';

export interface InkCornerMeta {
  corner: CornerId;
  dx: -1 | 1;
  dy: -1 | 1;
  label: string;
}

/**
 * Fixed global corner assignment per ink across the entire game (restored from 1f2db2f):
 * Green = Top-Left (TL), Purple = Top-Right (TR), Orange = Bottom-Left (BL), Black = Bottom-Right (BR).
 */
export const INK_CORNER: Record<InkId, InkCornerMeta> = {
  G: { corner: 'TL', dx: -1, dy: -1, label: 'Top-Left' },
  V: { corner: 'TR', dx: 1, dy: -1, label: 'Top-Right' },
  O: { corner: 'BL', dx: -1, dy: 1, label: 'Bottom-Left' },
  K: { corner: 'BR', dx: 1, dy: 1, label: 'Bottom-Right' },
};

export const CORNER_INK_ORDER: readonly InkId[] = ['G', 'V', 'O', 'K'] as const;

/**
 * Exact integer pigment travel speeds (cells per wash).
 * Water:   Blue ● 1 · Pink ◆ 2 · Yellow ▲ 3
 * Ethanol: Yellow ▲ 1 · Blue ● 2 · Pink ◆ 3
 */
export const PIGMENT_SPEED: Record<SolventId, Record<Pigment, number>> = {
  water: { B: 1, P: 2, Y: 3 },
  ethanol: { Y: 1, B: 2, P: 3 },
};

export const SOLVENT_META: Record<
  SolventId,
  {
    id: SolventId;
    name: string;
    formula: string;
    tint: string;
    waveColor: string;
    accentColor: string;
    order: readonly Pigment[];
  }
> = {
  water: {
    id: 'water',
    name: 'Water',
    formula: 'H₂O',
    tint: 'rgba(64, 152, 210, 0.14)',
    waveColor: '#3B8EC4',
    accentColor: '#256F9E',
    order: ['B', 'P', 'Y'],
  },
  ethanol: {
    id: 'ethanol',
    name: 'Ethanol',
    formula: 'EtOH',
    tint: 'rgba(196, 138, 52, 0.16)',
    waveColor: '#C48A34',
    accentColor: '#9E6A1E',
    order: ['Y', 'B', 'P'],
  },
};

export const DIR_META: Record<
  Direction,
  {
    id: Direction;
    dx: number;
    dy: number;
    arrow: string;
    label: string;
    fromEdge: string;
  }
> = {
  E: { id: 'E', dx: 1, dy: 0, arrow: '→', label: 'Right', fromEdge: 'left' },
  W: { id: 'W', dx: -1, dy: 0, arrow: '←', label: 'Left', fromEdge: 'right' },
  S: { id: 'S', dx: 0, dy: 1, arrow: '↓', label: 'Down', fromEdge: 'top' },
  N: { id: 'N', dx: 0, dy: -1, arrow: '↑', label: 'Up', fromEdge: 'bottom' },
};

/**
 * Maximum layers of a single primary pigment per cell.
 * Same-colour pigment beyond 3 merges cleanly into 3 (min(count, 3)).
 */
export const MAX_PIGMENT_COUNT = 3;

/**
 * Capped stacking cell state: each cell holds 0..3 layers of B, P, and Y.
 */
export interface CellState {
  B: number;
  P: number;
  Y: number;
}

export interface BoardState {
  width: number;
  height: number;
  cells: CellState[];
  wax: boolean[];
}

export type DotAction = {
  type: 'dot';
  ink: InkId;
  x: number;
  y: number;
};

export type RunAction = {
  type: 'run';
  solvent: SolventId;
  dir: Direction;
};

export type GameAction = DotAction | RunAction;

export interface PigmentMotion {
  pigment: Pigment;
  count: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  intendedSteps: number;
  actualSteps: number;
  hitWax: boolean;
  hitEdge: boolean;
  /** True when >=2 separate sources of this pigment combined on the destination cell */
  hitStack: boolean;
  /** True when total arriving layers exceeded MAX_PIGMENT_COUNT (3) and capped to 3 */
  hitCap: boolean;
  /** True when either stacked or capped (used for subtle chime/ripple feedback) */
  hitMerge: boolean;
  path: Array<{ x: number; y: number }>;
}

export interface WashResult {
  nextBoard: BoardState;
  motions: PigmentMotion[];
  movedAny: boolean;
  hitAnyWax: boolean;
  hitAnyEdge: boolean;
  hitAnyStack: boolean;
  hitAnyCap: boolean;
  hitAnyMerge: boolean;
}

export interface CellPigmentSpec {
  x: number;
  y: number;
  B?: number;
  P?: number;
  Y?: number;
}

export type TargetCellSpec = CellPigmentSpec;

export interface DropLegalityResult {
  legal: boolean;
  reason?: 'out-of-bounds' | 'wax' | 'duplicate';
  duplicateInk?: InkId;
}

export interface LevelDef {
  id: string;
  index: number;
  chapter: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  width: number;
  height: number;
  wax: Array<[number, number]>;
  /** Pre-printed starting pigments on the paper (Ch.6 levels 6-1 and 6-2 only) */
  printed: CellPigmentSpec[];
  inks: InkId[];
  solvents: SolventId[];
  directions: Direction[];
  /** Explicit preview flag (true on 1-1 & 1-2 only) */
  preview: boolean;
  target: TargetCellSpec[];
  canonicalSolution: GameAction[];
  /** Optional teaching note shown delicately on 1-1 until first solve */
  teachingNote?: string;
}

export function formatCoord(x: number, y: number): string {
  const col = String.fromCharCode(65 + x);
  return `${col}${y + 1}`;
}

export function parseCoord(coord: string): [number, number] {
  const clean = coord.trim().toUpperCase();
  const x = clean.charCodeAt(0) - 65;
  const y = Number.parseInt(clean.slice(1), 10) - 1;
  return [x, y];
}

export function pigmentSpeed(solvent: SolventId, pigment: Pigment): number {
  return PIGMENT_SPEED[solvent][pigment];
}
