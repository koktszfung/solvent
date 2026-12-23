import { DIR_META, INK_META, InkId, LevelDef, SOLVENT_META, formatCoord } from '../engine/types';

export interface HintStage {
  stage: number;
  label: string;
  text: string;
}

export interface HintBreakdown {
  par: number;
  dots: number;
  runs: number;
  inkCounts: Record<InkId, number>;
  hasLateDot: boolean;
  hasUnwashedDot: boolean;
}

/**
 * Derive exact par, drop count, run count, and ink counts directly from the
 * solver-verified canonical optimal solution.
 */
export function getHintBreakdown(level: LevelDef): HintBreakdown {
  const sol = level.canonicalSolution;
  const inkCounts: Record<InkId, number> = { K: 0, G: 0, V: 0, O: 0 };
  let dots = 0;
  let runs = 0;
  let seenRun = false;
  let hasLateDot = false;
  let lastActionWasDot = false;

  for (const act of sol) {
    if (act.type === 'dot') {
      dots++;
      inkCounts[act.ink]++;
      if (seenRun) hasLateDot = true;
      lastActionWasDot = true;
    } else {
      runs++;
      seenRun = true;
      lastActionWasDot = false;
    }
  }

  return {
    par: dots + runs,
    dots,
    runs,
    inkCounts,
    hasLateDot: hasLateDot && !lastActionWasDot,
    hasUnwashedDot: lastActionWasDot,
  };
}

function joinNatural(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Generate free, progressive 3-stage hints directly from the solver-verified
 * optimal solution under saturation rules:
 *  - Never mentions Deep / ×2 / pigment or move counts / step numbers.
 *  - Bottle names (Black, Green, Purple, Orange) map directly by reading to dock labels.
 *  - Stage 1: Which ink bottle(s) are needed (never spoils trailing-drop twist!).
 *  - Stage 2: Ordered solvent wash sequence (plus timing/trailing-drop nudge only at Stage 2+).
 *  - Stage 3: Exact optimal timing and cell placement sequence.
 */
export function buildProgressiveHints(level: LevelDef): HintStage[] {
  const sol = level.canonicalSolution;
  const { hasLateDot, hasUnwashedDot } = getHintBreakdown(level);

  // Stage 1: Bottle names in solution order (no numbers / no counts!)
  const inkSequence: InkId[] = [];
  for (const act of sol) {
    if (act.type === 'dot') {
      inkSequence.push(act.ink);
    }
  }

  let stage1Text: string;
  if (inkSequence.length === 1) {
    stage1Text = `Use ${INK_META[inkSequence[0]].name} ink.`;
  } else if (new Set(inkSequence).size === 1) {
    stage1Text = `Use ${INK_META[inkSequence[0]].name} ink more than once.`;
  } else {
    const names = inkSequence.map((ink) => INK_META[ink].name);
    stage1Text = `Use ${joinNatural(names)} inks.`;
  }

  // Stage 2: Wash sequence (no numbers / no counts!)
  const runActions = sol.filter((a) => a.type === 'run');
  const runParts = runActions.map(
    (r) => `${SOLVENT_META[r.solvent].name} ${DIR_META[r.dir].arrow}`
  );

  let timingNudge = '';
  if (hasUnwashedDot) {
    timingNudge = ' Not every sheet ends with a wash.';
  } else if (hasLateDot) {
    timingNudge = ' Hold a drop until after an earlier wash.';
  }

  const stage2Text =
    runParts.length === 1
      ? `Wash: ${runParts[0]}.${timingNudge}`
      : `Wash sequence: ${runParts.join(', then ')}.${timingNudge}`;

  // Stage 3: Exact par sequence (no step numbering!)
  const timeline: string[] = [];
  for (const act of sol) {
    if (act.type === 'dot') {
      timeline.push(`Drop ${INK_META[act.ink].name} at ${formatCoord(act.x, act.y)}`);
    } else {
      timeline.push(`Wash ${SOLVENT_META[act.solvent].name} ${DIR_META[act.dir].arrow}`);
    }
  }
  const stage3Text = timeline.join(' · ');

  return [
    { stage: 1, label: 'Hint · Inks', text: stage1Text },
    { stage: 2, label: 'Hint · Washes', text: stage2Text },
    { stage: 3, label: 'Hint · Exact Timing', text: stage3Text },
  ];
}
