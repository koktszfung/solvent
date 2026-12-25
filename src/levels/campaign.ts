import {
  CellPigmentSpec,
  Direction,
  GameAction,
  InkId,
  LevelDef,
  SolventId,
  parseCoord,
} from '../engine/types';
import { boardToTargetSpecs, replayActions } from '../engine/simulator';

interface LevelBlueprint {
  id: string;
  chapter: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  teachingNote?: string;
  wax?: string[];
  printed?: Record<string, string>;
  inks: InkId[];
  solvents: SolventId[];
  directions: Direction[];
  preview: boolean;
  solution: GameAction[];
}

const dot = (ink: InkId, coord: string): GameAction => {
  const [x, y] = parseCoord(coord);
  return { type: 'dot', ink, x, y };
};

const run = (solvent: SolventId, dir: Direction): GameAction => ({
  type: 'run',
  solvent,
  dir,
});

function parsePrinted(printed?: Record<string, string>): CellPigmentSpec[] {
  if (!printed) return [];
  const specs: CellPigmentSpec[] = [];
  for (const [coord, pigments] of Object.entries(printed)) {
    const [x, y] = parseCoord(coord);
    const spec: CellPigmentSpec = { x, y };
    if (pigments.includes('B')) spec.B = true;
    if (pigments.includes('P')) spec.P = true;
    if (pigments.includes('Y')) spec.Y = true;
    specs.push(spec);
  }
  return specs;
}

const BLUEPRINTS: LevelBlueprint[] = [
  // =========================================================================
  // CHAPTER 1: FIRST WASH (4 levels)
  // =========================================================================
  {
    id: '1-1',
    chapter: 1,
    chapterTitle: 'First Wash',
    title: 'First Bloom',
    subtitle: 'Wet paper.',
    teachingNote: 'Tap or drag Black onto paper, then tap → to wash.',
    inks: ['K'],
    solvents: ['water'],
    directions: ['E'],
    preview: true,
    solution: [dot('K', 'C5'), run('water', 'E')],
  },
  {
    id: '1-2',
    chapter: 1,
    chapterTitle: 'First Wash',
    title: 'Missing Middle',
    subtitle: 'Unfinished chord.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E'],
    preview: true,
    solution: [dot('G', 'C5'), run('water', 'E')],
  },
  {
    id: '1-3',
    chapter: 1,
    chapterTitle: 'First Wash',
    title: 'Rising Tide',
    subtitle: 'Open compass.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'D7'), dot('O', 'F8'), run('water', 'N')],
  },
  {
    id: '1-4',
    chapter: 1,
    chapterTitle: 'First Wash',
    title: 'Crossing Paths',
    subtitle: 'Passing acquaintance.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'B5'), dot('V', 'C5'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 2: CROSSWIND (5 levels — 2-5 Still Life has trailing drop)
  // =========================================================================
  {
    id: '2-1',
    chapter: 2,
    chapterTitle: 'Crosswind',
    title: 'Diagonal',
    subtitle: 'Bias cut.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'C3'), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '2-2',
    chapter: 2,
    chapterTitle: 'Crosswind',
    title: 'Upwind',
    subtitle: 'Homeward.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'H8'), dot('V', 'F6'), run('water', 'W'), run('water', 'N')],
  },
  {
    id: '2-3',
    chapter: 2,
    chapterTitle: 'Crosswind',
    title: 'Twin Wake',
    subtitle: 'Parted water.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'B3'), run('water', 'E'), dot('K', 'G3'), run('water', 'S')],
  },
  {
    id: '2-4',
    chapter: 2,
    chapterTitle: 'Crosswind',
    title: 'Slipstream',
    subtitle: 'Drafting.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'B5'), run('water', 'E'), dot('O', 'B5'), run('water', 'E')],
  },
  {
    id: '2-5',
    chapter: 2,
    chapterTitle: 'Crosswind',
    title: 'Still Life',
    subtitle: 'Quiet corner.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'B2'), run('water', 'E'), run('water', 'S'), dot('V', 'E3')],
  },

  // =========================================================================
  // CHAPTER 3: TINCTURE (4 levels — Ethanol introduced)
  // =========================================================================
  {
    id: '3-1',
    chapter: 3,
    chapterTitle: 'Tincture',
    title: 'Clear Spirit',
    subtitle: 'Proof.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'C5'), run('ethanol', 'E')],
  },
  {
    id: '3-2',
    chapter: 3,
    chapterTitle: 'Tincture',
    title: 'Bent Triangle',
    subtitle: 'Out of true.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'C3'), run('water', 'E'), run('ethanol', 'S')],
  },
  {
    id: '3-3',
    chapter: 3,
    chapterTitle: 'Tincture',
    title: 'Middle Ground',
    subtitle: 'Between friends.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'B5'), run('water', 'E'), run('ethanol', 'E')],
  },
  {
    id: '3-4',
    chapter: 3,
    chapterTitle: 'Tincture',
    title: 'Eclipse',
    subtitle: 'Shadow play.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'E3'), dot('K', 'E6'), run('water', 'S'), run('ethanol', 'N')],
  },

  // =========================================================================
  // CHAPTER 4: BREAKWATER (3 levels — Wax barriers introduced)
  // =========================================================================
  {
    id: '4-1',
    chapter: 4,
    chapterTitle: 'Breakwater',
    title: 'The Dam',
    subtitle: 'Dead stop.',
    wax: ['F5'],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'C5'), run('water', 'E')],
  },
  {
    id: '4-2',
    chapter: 4,
    chapterTitle: 'Breakwater',
    title: 'Echo',
    subtitle: 'Distant call.',
    wax: ['E3'],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'E6'), run('ethanol', 'N'), run('water', 'S')],
  },
  {
    id: '4-3',
    chapter: 4,
    chapterTitle: 'Breakwater',
    title: 'Cornerstone',
    subtitle: 'Turning point.',
    wax: ['F4'],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('K', 'C4'), run('ethanol', 'E'), run('water', 'S')],
  },

  // =========================================================================
  // CHAPTER 5: TIDEPOOL (5 levels — Merging duplicates discovered)
  // =========================================================================
  {
    id: '5-1',
    chapter: 5,
    chapterTitle: 'Tidepool',
    title: 'Sandbar',
    subtitle: 'Low tide.',
    wax: ['G5'],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'C5'), dot('G', 'D5'), run('water', 'E')],
  },
  {
    id: '5-2',
    chapter: 5,
    chapterTitle: 'Tidepool',
    title: 'Selvage',
    subtitle: 'Woven end.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('O', 'F5'), dot('O', 'G5'), run('ethanol', 'E')],
  },
  {
    id: '5-3',
    chapter: 5,
    chapterTitle: 'Tidepool',
    title: 'Rendezvous',
    subtitle: 'Passing lane.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'B3'), run('water', 'E'), dot('V', 'C3'), run('water', 'S')],
  },
  {
    id: '5-4',
    chapter: 5,
    chapterTitle: 'Tidepool',
    title: 'Inverted Catch',
    subtitle: 'Change of pace.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('G', 'C3'), run('water', 'E'), dot('O', 'F3'), run('ethanol', 'S')],
  },
  {
    id: '5-5',
    chapter: 5,
    chapterTitle: 'Tidepool',
    title: 'Amber Lock',
    subtitle: 'Pressed glass.',
    wax: ['E7'],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('O', 'E3'), dot('O', 'E4'), run('ethanol', 'S'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 6: FINAL PROOF (4 levels — Printed pigment in 6-1 & 6-2, synthesis)
  // =========================================================================
  {
    id: '6-1',
    chapter: 6,
    chapterTitle: 'Final Proof',
    title: 'Watermark',
    subtitle: 'Faint trace.',
    printed: { D5: 'B' },
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [run('water', 'E'), dot('V', 'E5'), run('ethanol', 'S')],
  },
  {
    id: '6-2',
    chapter: 6,
    chapterTitle: 'Final Proof',
    title: 'Blotter',
    subtitle: 'Heavy paper.',
    printed: { C5: 'B' },
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('V', 'C5'), run('water', 'E'), dot('V', 'D5'), run('ethanol', 'S')],
  },
  {
    id: '6-3',
    chapter: 6,
    chapterTitle: 'Final Proof',
    title: 'Undertow',
    subtitle: 'Riptide.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [dot('O', 'F5'), dot('O', 'G5'), run('ethanol', 'E'), run('water', 'W')],
  },
  {
    id: '6-4',
    chapter: 6,
    chapterTitle: 'Final Proof',
    title: 'Distillation',
    subtitle: 'Last word.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    preview: false,
    solution: [
      dot('G', 'D4'),
      run('water', 'E'),
      run('ethanol', 'S'),
      dot('O', 'G5'),
      run('water', 'W'),
    ],
  },
];

export const CAMPAIGN_LEVELS: LevelDef[] = BLUEPRINTS.map((bp, idx) => {
  const width = 9;
  const height = 9;
  const wax: Array<[number, number]> = (bp.wax ?? []).map(parseCoord);
  const printed = parsePrinted(bp.printed);
  const finalBoard = replayActions({ width, height, wax, printed }, bp.solution);
  return {
    id: bp.id,
    index: idx + 1,
    chapter: bp.chapter,
    chapterTitle: bp.chapterTitle,
    title: bp.title,
    subtitle: bp.subtitle,
    teachingNote: bp.teachingNote,
    width,
    height,
    wax,
    printed,
    inks: bp.inks,
    solvents: bp.solvents,
    directions: bp.directions,
    preview: bp.preview,
    target: boardToTargetSpecs(finalBoard),
    canonicalSolution: bp.solution,
  };
});
