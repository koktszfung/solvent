import { Direction, GameAction, InkId, LevelDef, SolventId } from '../engine/types';
import { boardToTargetSpecs, replayActions } from '../engine/simulator';

interface LevelBlueprint {
  id: string;
  chapter: number;
  chapterTitle: string;
  title: string;
  subtitle: string;
  teachingNote?: string;
  isInterlude?: boolean;
  wax?: Array<[number, number]>;
  inks: InkId[];
  solvents: SolventId[];
  directions: Direction[];
  previewByDefault: boolean;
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
  // CHAPTER 1: BLACK ISN'T BLACK — Separation & Water Speeds (●1 ◆2 ▲3)
  // =========================================================================
  {
    id: '1-1',
    chapter: 1,
    chapterTitle: "Black Isn't Black",
    title: 'First Bloom',
    subtitle: 'Drop black ink on the paper, then wash it right with water.',
    teachingNote: 'In water, each wash moves Blue ● 1, Pink ◆ 2, and Yellow ▲ 3 cells.',
    inks: ['K'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: true,
    solution: [dot('K', 2, 4), run('water', 'E')],
  },
  {
    id: '1-2',
    chapter: 1,
    chapterTitle: "Black Isn't Black",
    title: 'Parallel Strips',
    subtitle: 'One wash sweeps the whole sheet at once.',
    inks: ['K'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: true,
    solution: [dot('K', 1, 2), dot('K', 3, 6), run('water', 'E')],
  },
  {
    id: '1-3',
    chapter: 1,
    chapterTitle: "Black Isn't Black",
    title: 'Second Pass',
    subtitle: 'Washes accumulate — separated spots keep travelling.',
    teachingNote:
      'Try predicting this one by eye — landing preview starts off here (toggle Preview anytime to check).',
    inks: ['K'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: false,
    solution: [dot('K', 1, 4), run('water', 'E'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 2: RECIPES — Compound Inks (Green, Purple, Orange, Black)
  // =========================================================================
  {
    id: '2-1',
    chapter: 2,
    chapterTitle: 'Recipes',
    title: 'Missing Middle',
    subtitle: 'Each bottle hides a different recipe of pigments.',
    teachingNote: 'Green = Blue + Yellow · Purple = Blue + Pink · Orange = Pink + Yellow.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: true,
    solution: [dot('G', 2, 4), run('water', 'E')],
  },
  {
    id: '2-2',
    chapter: 2,
    chapterTitle: 'Recipes',
    title: 'Three Bottles',
    subtitle: 'Read the gap between spots to name the bottle.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: true,
    solution: [dot('V', 2, 2), dot('G', 1, 4), dot('O', 3, 6), run('water', 'E')],
  },
  {
    id: '2-3',
    chapter: 2,
    chapterTitle: 'Recipes',
    title: 'Interleaved',
    subtitle: 'Two bottles on the same strip, carried twice.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E'],
    previewByDefault: true,
    solution: [dot('G', 1, 4), dot('O', 0, 4), run('water', 'E'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 3: BEARINGS — Four Directions & Positional Deduction
  // =========================================================================
  {
    id: '3-1',
    chapter: 3,
    chapterTitle: 'Bearings',
    title: 'Backwash',
    subtitle: 'Solvent can sweep from any edge — read separation in reverse.',
    teachingNote:
      'Aim any direction (→ ← ↓ ↑). Yellow ▲ still leads 3 cells ahead of the drop; Blue ● trails 1 cell away.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 6, 4), run('water', 'W')],
  },
  {
    id: '3-2',
    chapter: 3,
    chapterTitle: 'Bearings',
    title: 'Rising Tide',
    subtitle: 'Read two bottles travelling upward from the bottom edge.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('G', 3, 6), dot('O', 5, 7), run('water', 'N')],
  },
  {
    id: '3-3',
    chapter: 3,
    chapterTitle: 'Bearings',
    title: 'Braided Strip',
    subtitle: 'Untangle five spots sweeping left along a shared row.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 7, 4), dot('O', 5, 4), dot('V', 6, 2), run('water', 'W')],
  },

  // =========================================================================
  // CHAPTER 4: DEEP DYE — Same-Colour Combining (×2) & Cross-Collisions
  // =========================================================================
  {
    id: '4-1',
    chapter: 4,
    chapterTitle: 'Deep Dye',
    title: 'Double Dose',
    subtitle: 'Two matching pigments on one cell reinforce into a Deep (×2) spot.',
    teachingNote: 'Double rings mark Deep (×2) pigment — stack two inks sharing that colour.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('G', 2, 4), dot('V', 2, 4), run('water', 'E')],
  },
  {
    id: '4-2',
    chapter: 4,
    chapterTitle: 'Deep Dye',
    title: 'Crossing Paths',
    subtitle: 'Different pigments can land together and recombine.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('G', 1, 4), dot('V', 2, 4), run('water', 'E')],
  },
  {
    id: '4-3',
    chapter: 4,
    chapterTitle: 'Deep Dye',
    title: 'Confluence',
    subtitle: 'Six pigments look like two blacks — look closer at how they split.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('G', 1, 4), dot('V', 1, 4), dot('O', 2, 4), run('water', 'E')],
  },
  {
    id: '4-4',
    chapter: 4,
    chapterTitle: 'Deep Dye',
    title: 'Two Harmonies',
    subtitle: 'One downward sweep: a deep spot on the left, a merged spot on the right.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [
      dot('V', 2, 1),
      dot('O', 2, 1),
      dot('G', 6, 1),
      dot('V', 6, 2),
      run('water', 'S'),
    ],
  },

  // =========================================================================
  // CHAPTER 5: CROSSWINDS — Two-Axis 2D Separation & Collisions
  // =========================================================================
  {
    id: '5-1',
    chapter: 5,
    chapterTitle: 'Crosswinds',
    title: 'Diagonal',
    subtitle: 'Wash across, then wash down.',
    teachingNote: 'Perpendicular washes separate one dot along a straight diagonal.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 2, 2), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '5-2',
    chapter: 5,
    chapterTitle: 'Crosswinds',
    title: 'Upwind',
    subtitle: 'Reverse the flow and meet in the middle.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('G', 7, 7), dot('V', 5, 5), run('water', 'W'), run('water', 'N')],
  },
  {
    id: '5-3',
    chapter: 5,
    chapterTitle: 'Crosswinds',
    title: 'Slant',
    subtitle: 'Twice as far across as down — read the two axes independently.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 1, 1), dot('G', 1, 4), run('water', 'E'), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '5-4',
    chapter: 5,
    chapterTitle: 'Crosswinds',
    title: 'Crossfire',
    subtitle: 'Deep pigment and a second ink travelling uphill on a shallow slope.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [
      dot('V', 7, 7),
      dot('O', 7, 7),
      dot('G', 7, 5),
      run('water', 'W'),
      run('water', 'W'),
      run('water', 'N'),
    ],
  },

  // =========================================================================
  // CHAPTER 6: TIMING — Late Dots (Intuition Mode starts after opener 6-1)
  // =========================================================================
  {
    id: '6-1',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Second Drop',
    subtitle: 'A dot added after a wash misses that separation completely.',
    teachingNote:
      'Place the first ink, wash right, then place the second ink before washing down.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 1, 2), run('water', 'E'), dot('K', 6, 2), run('water', 'S')],
  },
  {
    id: '6-2',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Out of Phase',
    subtitle: 'Same direction, different arrival times.',
    teachingNote:
      'Your eye knows water now — landing previews are tucked away (toggle anytime in the toolbar).',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 1, 3), run('water', 'E'), dot('G', 1, 6), run('water', 'E')],
  },
  {
    id: '6-3',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Rendezvous',
    subtitle: 'Drop the second ink directly onto a pigment already in motion.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('G', 1, 2), run('water', 'E'), dot('V', 2, 2), run('water', 'S')],
  },
  {
    id: '6-4',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Counter-Current',
    subtitle: 'Two pushes right, one pull left — early and late ink part ways.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [
      dot('K', 1, 2),
      run('water', 'E'),
      run('water', 'E'),
      dot('V', 7, 6),
      run('water', 'W'),
    ],
  },
  {
    id: '6-5',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Cross-Time',
    subtitle: 'Two early drops and one late rendezvous.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [
      dot('G', 1, 2),
      dot('V', 5, 4),
      run('water', 'E'),
      dot('O', 4, 2),
      run('water', 'S'),
    ],
  },
  {
    id: '6-6',
    chapter: 6,
    chapterTitle: 'Timing',
    title: 'Three Beats',
    subtitle: 'Three drops, three washes, three moments in time.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [
      dot('G', 1, 2),
      run('water', 'E'),
      dot('O', 4, 2),
      run('water', 'S'),
      dot('V', 1, 7),
      run('water', 'E'),
    ],
  },

  // =========================================================================
  // INTERLUDE (POST-TIMING) — Exactly one final-drop punchline sheet
  // =========================================================================
  {
    id: '6★',
    chapter: 6,
    chapterTitle: 'Interlude',
    title: 'Leave It',
    subtitle: 'Two bottles, four spots.',
    isInterlude: true,
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 1, 1), run('water', 'E'), run('water', 'S'), dot('V', 6, 2)],
  },

  // =========================================================================
  // CHAPTER 7: ETHANOL — Second Solvent (▲1 ●2 ◆3)
  // =========================================================================
  {
    id: '7-1',
    chapter: 7,
    chapterTitle: 'Ethanol',
    title: 'New Solvent',
    subtitle: 'Ethanol changes every pigment speed.',
    teachingNote: 'In ethanol, speeds rotate: Yellow ▲ moves 1, Blue ● moves 2, Pink ◆ moves 3.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 2, 4), run('ethanol', 'E')],
  },
  {
    id: '7-2',
    chapter: 7,
    chapterTitle: 'Ethanol',
    title: 'Alcohol Drift',
    subtitle: 'Notice how yellow stays close while pink runs ahead.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('G', 2, 3), dot('O', 2, 6), run('ethanol', 'E')],
  },
  {
    id: '7-3',
    chapter: 7,
    chapterTitle: 'Ethanol',
    title: 'Bent Triangle',
    subtitle: 'Water and ethanol never agree on a straight line.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 2, 2), run('water', 'E'), run('ethanol', 'S')],
  },
  {
    id: '7-4',
    chapter: 7,
    chapterTitle: 'Ethanol',
    title: 'Reunion',
    subtitle: 'Push right with water, pull back with ethanol.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 3, 3), dot('G', 2, 6), run('water', 'E'), run('ethanol', 'W')],
  },
  {
    id: '7-5',
    chapter: 7,
    chapterTitle: 'Ethanol',
    title: 'Inverted Catch',
    subtitle: 'Catch yellow in water, then hold it back in ethanol.',
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('G', 2, 2), run('water', 'E'), dot('O', 5, 2), run('ethanol', 'S')],
  },

  // =========================================================================
  // CHAPTER 8: WAX — Hydrophobic Barriers (Stops Dead Before Wax)
  // =========================================================================
  {
    id: '8-1',
    chapter: 8,
    chapterTitle: 'Wax',
    title: 'The Dam',
    subtitle: 'Wax blocks ink — moving pigments stop dead at its edge.',
    teachingNote: 'Pigments cannot enter or cross wax; they settle on the last open cell before it.',
    wax: [[5, 4]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: true,
    solution: [dot('K', 2, 4), run('water', 'E')],
  },
  {
    id: '8-2',
    chapter: 8,
    chapterTitle: 'Wax',
    title: 'Peel Away',
    subtitle: 'Trap two pigments against wax, then wash them apart.',
    wax: [[5, 4]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 2, 4), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '8-3',
    chapter: 8,
    chapterTitle: 'Wax',
    title: 'Pile-Up',
    subtitle: 'Two separate drops collide against wax to forge a deep spot.',
    wax: [[5, 4]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('G', 1, 4), dot('K', 2, 4), run('water', 'E'), run('water', 'S')],
  },
  {
    id: '8-4',
    chapter: 8,
    chapterTitle: 'Wax',
    title: 'Amber Lock',
    subtitle: 'Pin pink and blue against wax in ethanol, double them, then peel sideways in water.',
    wax: [[4, 6]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('V', 4, 2), dot('K', 4, 3), run('ethanol', 'S'), run('water', 'E')],
  },

  // =========================================================================
  // CHAPTER 9: SYNTHESIS — Mastery & Grand Finale (Preview Locked Off)
  // =========================================================================
  {
    id: '9-1',
    chapter: 9,
    chapterTitle: 'Synthesis',
    title: 'Cornerstone',
    subtitle: 'A single drop, two solvents, and one wax wall.',
    teachingNote:
      'Chapter 9 Mastery — landing previews are locked off here. Read the sheet using your intuition and the speed strip.',
    wax: [[5, 3]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 2, 3), run('ethanol', 'E'), run('water', 'S')],
  },
  {
    id: '9-2',
    chapter: 9,
    chapterTitle: 'Synthesis',
    title: 'Twin Anvil',
    subtitle: 'Compress two early drops in ethanol, then separate in water.',
    wax: [[6, 3]],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('O', 2, 3), dot('K', 3, 3), run('ethanol', 'E'), run('water', 'S')],
  },
  {
    id: '9-3',
    chapter: 9,
    chapterTitle: 'Synthesis',
    title: 'Two Walls',
    subtitle: 'Catch yellow in ethanol, double it late, then stop it against a second barrier.',
    wax: [
      [5, 2],
      [3, 5],
    ],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [dot('K', 2, 2), run('ethanol', 'E'), dot('G', 3, 2), run('water', 'S')],
  },
  {
    id: '9-4',
    chapter: 9,
    chapterTitle: 'Synthesis',
    title: 'Chromatograph',
    subtitle:
      'Everything on one sheet: timing, both solvents, all four directions, deep dye, and a three-sided wax anvil.',
    teachingNote: 'Finale — every technique you learned belongs here.',
    wax: [
      [6, 2],
      [4, 4],
    ],
    inks: ['K', 'G', 'V', 'O'],
    solvents: ['water', 'ethanol'],
    directions: ['E', 'W', 'S', 'N'],
    previewByDefault: false,
    solution: [
      dot('K', 3, 2),
      run('ethanol', 'E'),
      dot('G', 4, 2),
      run('water', 'S'),
      dot('O', 6, 7),
      run('water', 'W'),
      run('ethanol', 'N'),
    ],
  },
];

export const CAMPAIGN_LEVELS: LevelDef[] = BLUEPRINTS.map((bp, idx) => {
  const width = 9;
  const height = 9;
  const wax = bp.wax ?? [];
  const finalBoard = replayActions({ width, height, wax }, bp.solution);
  return {
    id: bp.id,
    index: idx + 1,
    chapter: bp.chapter,
    chapterTitle: bp.chapterTitle,
    title: bp.title,
    subtitle: bp.subtitle,
    teachingNote: bp.teachingNote,
    isInterlude: bp.isInterlude,
    width,
    height,
    wax,
    inks: bp.inks,
    solvents: bp.solvents,
    directions: bp.directions,
    previewByDefault: bp.previewByDefault,
    target: boardToTargetSpecs(finalBoard),
    canonicalSolution: bp.solution,
  };
});
