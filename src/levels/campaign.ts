import { Direction, GameAction, InkId, LevelDef, SolventId } from '../engine/types';
import { boardToTargetSpecs, replayActions } from '../engine/simulator';

interface LevelBlueprint {
  id: string;
  chapter: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  teachingNote?: string;
  wax?: Array<[number, number]>;
  inks: InkId[];
  solvents: SolventId[];
  directions: Direction[];
  preview?: boolean;
  solution: GameAction[];
}

const dot = (ink: InkId, x: number, y: number): GameAction => ({ type: 'dot', ink, x, y });
const run = (solvent: SolventId, dir: Direction): GameAction => ({
  type: 'run',
  solvent,
  dir,
});

const BLUEPRINTS: LevelBlueprint[] = [
  // =========================================================================
  // CHAPTER 1: FIRST WASH — Separation, Recipes & Four Directions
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
    solution: [dot('K', 2, 4), run('water', 'E')],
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
    solution: [dot('G', 2, 4), run('water', 'E')],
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
    solution: [dot('G', 3, 6), dot('O', 5, 7), run('water', 'N')],
  },
  {
    id: '1-4',
    chapter: 1,
    chapterTitle: 'First Wash',
    title: 'Interleaved',
    subtitle: 'Stitched tight.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 1, 4), dot('O', 0, 4), run('water', 'E'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 2: CONFLUENCE — Stacking (×2), Mixed Cells & Two-Axis Separation
  // =========================================================================
  {
    id: '2-1',
    chapter: 2,
    chapterTitle: 'Confluence',
    title: 'Double Dose',
    subtitle: 'Heavy hand.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 2, 4), dot('V', 2, 4), run('water', 'E')],
  },
  {
    id: '2-2',
    chapter: 2,
    chapterTitle: 'Confluence',
    title: 'Crossing Paths',
    subtitle: 'Passing acquaintance.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 1, 4), dot('V', 2, 4), run('water', 'E')],
  },
  {
    id: '2-3',
    chapter: 2,
    chapterTitle: 'Confluence',
    title: 'Trinity',
    subtitle: 'Borrowed shadow.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 2, 4), dot('O', 3, 4), dot('G', 4, 4), run('water', 'E')],
  },
  {
    id: '2-4',
    chapter: 2,
    chapterTitle: 'Confluence',
    title: 'Diagonal',
    subtitle: 'Bias cut.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 2), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '2-5',
    chapter: 2,
    chapterTitle: 'Confluence',
    title: 'Upwind',
    subtitle: 'Homeward.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 7, 7), dot('V', 5, 5), run('water', 'W'), run('water', 'N')],
  },

  // =========================================================================
  // CHAPTER 3: TIMING — Late Drops & Still Life
  // =========================================================================
  {
    id: '3-1',
    chapter: 3,
    chapterTitle: 'Timing',
    title: 'Second Drop',
    subtitle: 'Late arrival.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 1, 2), run('water', 'E'), dot('K', 6, 2), run('water', 'S')],
  },
  {
    id: '3-2',
    chapter: 3,
    chapterTitle: 'Timing',
    title: 'Slipstream',
    subtitle: 'Drafting.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 1, 4), run('water', 'E'), dot('O', 1, 4), run('water', 'E')],
  },
  {
    id: '3-3',
    chapter: 3,
    chapterTitle: 'Timing',
    title: 'Rendezvous',
    subtitle: 'Passing lane.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 1, 2), run('water', 'E'), dot('V', 2, 2), run('water', 'S')],
  },
  {
    id: '3-4',
    chapter: 3,
    chapterTitle: 'Timing',
    title: 'Still Life',
    subtitle: 'Quiet corner.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 1, 1), run('water', 'E'), run('water', 'S'), dot('V', 4, 2)],
  },
  {
    id: '3-5',
    chapter: 3,
    chapterTitle: 'Timing',
    title: 'Mirror Tide',
    subtitle: 'Counterpoint.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 1, 4), run('water', 'E'), run('water', 'E'), dot('K', 7, 4), run('water', 'W')],
  },

  // =========================================================================
  // CHAPTER 4: SECOND SOLVENT — Ethanol (▲1 ●2 ◆3)
  // =========================================================================
  {
    id: '4-1',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Clear Spirit',
    subtitle: 'Proof.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 4), run('ethanol', 'E')],
  },
  {
    id: '4-2',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Bent Triangle',
    subtitle: 'Out of true.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 2), run('water', 'E'), run('ethanol', 'S')],
  },
  {
    id: '4-3',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Middle Ground',
    subtitle: 'Between friends.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 1, 4), run('water', 'E'), run('ethanol', 'E')],
  },
  {
    id: '4-4',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Eclipse',
    subtitle: 'Shadow play.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 4, 2), dot('K', 4, 5), run('water', 'S'), run('ethanol', 'N')],
  },
  {
    id: '4-5',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Inverted Catch',
    subtitle: 'Change of pace.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('G', 2, 2), run('water', 'E'), dot('O', 5, 2), run('ethanol', 'S')],
  },
  {
    id: '4-6',
    chapter: 4,
    chapterTitle: 'Second Solvent',
    title: 'Undertow',
    subtitle: 'Riptide.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 4), run('water', 'E'), dot('O', 4, 4), run('ethanol', 'W')],
  },

  // =========================================================================
  // CHAPTER 5: WAX — Hydrophobic Barriers
  // =========================================================================
  {
    id: '5-1',
    chapter: 5,
    chapterTitle: 'Wax',
    title: 'The Dam',
    subtitle: 'Dead stop.',
    wax: [[5, 4]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 4), run('water', 'E')],
  },
  {
    id: '5-2',
    chapter: 5,
    chapterTitle: 'Wax',
    title: 'Peel Away',
    subtitle: 'Hard edge.',
    wax: [[4, 6]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 4, 3), run('water', 'S'), run('water', 'W')],
  },
  {
    id: '5-3',
    chapter: 5,
    chapterTitle: 'Wax',
    title: 'Bounce Back',
    subtitle: 'Echo.',
    wax: [[4, 2]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 4, 5), run('water', 'N'), run('water', 'S')],
  },
  {
    id: '5-4',
    chapter: 5,
    chapterTitle: 'Wax',
    title: 'Checkpoint',
    subtitle: 'Waiting room.',
    wax: [[5, 3]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 3), run('water', 'E'), dot('V', 3, 3), run('water', 'S')],
  },

  // =========================================================================
  // CHAPTER 6: OVERFLOW — Same-Colour Limit (≤ 3 Per Cell)
  // =========================================================================
  {
    id: '6-1',
    chapter: 6,
    chapterTitle: 'Overflow',
    title: 'The Funnel',
    subtitle: 'Brimming.',
    wax: [[4, 5]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('G', 1, 1),
      dot('G', 1, 2),
      dot('G', 1, 3),
      dot('G', 1, 4),
      run('water', 'E'),
      run('water', 'S'),
    ],
  },
  {
    id: '6-2',
    chapter: 6,
    chapterTitle: 'Overflow',
    title: 'Tidewall',
    subtitle: 'High water.',
    wax: [[3, 5]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('O', 1, 1),
      dot('O', 1, 2),
      dot('O', 1, 3),
      dot('O', 1, 4),
      run('water', 'E'),
      run('ethanol', 'S'),
    ],
  },
  {
    id: '6-3',
    chapter: 6,
    chapterTitle: 'Overflow',
    title: 'Spillway',
    subtitle: 'Fourth pour.',
    wax: [[4, 5]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('G', 1, 1),
      dot('G', 1, 2),
      dot('G', 1, 3),
      run('water', 'E'),
      dot('O', 4, 1),
      run('water', 'S'),
    ],
  },
  {
    id: '6-4',
    chapter: 6,
    chapterTitle: 'Overflow',
    title: 'Counterweight',
    subtitle: 'Off balance.',
    wax: [[3, 5]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('O', 1, 1),
      dot('O', 1, 2),
      dot('O', 1, 3),
      run('water', 'E'),
      dot('V', 3, 1),
      run('ethanol', 'S'),
    ],
  },

  // =========================================================================
  // CHAPTER 7: SYNTHESIS — Restored Classics & Cap-3 Grand Finale
  // =========================================================================
  {
    id: '7-1',
    chapter: 7,
    chapterTitle: 'Synthesis',
    title: 'Cornerstone',
    subtitle: 'Turning point.',
    wax: [[5, 3]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 3), run('ethanol', 'E'), run('water', 'S')],
  },
  {
    id: '7-2',
    chapter: 7,
    chapterTitle: 'Synthesis',
    title: 'Amber Lock',
    subtitle: 'Pressed glass.',
    wax: [[4, 6]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('V', 4, 2), dot('K', 4, 3), run('ethanol', 'S'), run('water', 'E')],
  },
  {
    id: '7-3',
    chapter: 7,
    chapterTitle: 'Synthesis',
    title: 'Two Walls',
    subtitle: 'Narrow passage.',
    wax: [
      [5, 2],
      [4, 4],
    ],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [dot('K', 2, 2), run('ethanol', 'E'), dot('G', 3, 2), run('water', 'S')],
  },
  {
    id: '7-4',
    chapter: 7,
    chapterTitle: 'Synthesis',
    title: 'Distillation',
    subtitle: 'Second proof.',
    wax: [
      [6, 2],
      [5, 5],
    ],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('K', 3, 2),
      run('water', 'E'),
      dot('V', 4, 2),
      run('ethanol', 'S'),
      run('water', 'W'),
    ],
  },
  {
    id: '7-5',
    chapter: 7,
    chapterTitle: 'Synthesis',
    title: 'Chromatograph',
    subtitle: 'Full measure.',
    wax: [
      [3, 5],
      [4, 4],
    ],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    solution: [
      dot('O', 1, 1),
      dot('O', 1, 2),
      dot('O', 1, 3),
      run('water', 'E'),
      dot('V', 3, 1),
      run('ethanol', 'S'),
      run('water', 'W'),
    ],
  },
];

export const CAMPAIGN_LEVELS: LevelDef[] = BLUEPRINTS.map((bp, idx) => {
  const width = 9;
  const height = 9;
  const wax = bp.wax ?? [];
  const printed = [] as LevelDef['printed'];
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
    preview: Boolean(bp.preview),
    target: boardToTargetSpecs(finalBoard),
    canonicalSolution: bp.solution,
  };
});
