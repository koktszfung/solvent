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
 * solver-verified canonical optimal solution so hint numbers can never drift.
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

/**
 * Generate free, progressive 3-stage hints directly from the solver-verified
 * optimal solution:
 *  Stage 1: Which ink bottles are needed + exact drop/run breakdown (never spoils final-drop trick!)
 *  Stage 2: Ordered solvent wash sequence (plus timing/final-drop nudge only at Stage 2+)
 *  Stage 3: Exact step-by-step optimal (par) timing and cell placement
 */
export function buildProgressiveHints(level: LevelDef): HintStage[] {
  const sol = level.canonicalSolution;
  const { dots, runs, hasLateDot, hasUnwashedDot } = getHintBreakdown(level);

  // Preserve ink appearance order from the solution
  const inkCounts = new Map<InkId, number>();
  for (const act of sol) {
    if (act.type === 'dot') {
      inkCounts.set(act.ink, (inkCounts.get(act.ink) ?? 0) + 1);
    }
  }
  const inkParts: string[] = [];
  for (const [ink, count] of inkCounts.entries()) {
    inkParts.push(`${count} ${INK_META[ink].name}`);
  }

  const dropWord = dots === 1 ? 'drop' : 'drops';
  const runWord = runs === 1 ? 'solvent run' : 'solvent runs';
  const stage1Text =
    dots === 1
      ? `Use ${inkParts[0]} drop (${dots} ${dropWord}, ${runs} ${runWord}).`
      : `Use ${inkParts.join(', ')} (${dots} ${dropWord}, ${runs} ${runWord}).`;

  // Stage 2: Wash sequence (clean single-wash solvent + direction, no wash-length noise)
  const runActions = sol.filter((a) => a.type === 'run');
  const runParts = runActions.map((r, idx) => {
    const sName = SOLVENT_META[r.solvent].name;
    const dMeta = DIR_META[r.dir];
    return runActions.length === 1
      ? `${sName} ${dMeta.arrow}`
      : `${idx + 1}) ${sName} ${dMeta.arrow}`;
  });

  let timingNudge = '';
  if (hasUnwashedDot) {
    timingNudge = ' Not every sheet ends with a wash.';
  } else if (hasLateDot) {
    timingNudge = ' (Hold back at least one drop until after an earlier wash!)';
  }

  const stage2Text =
    runActions.length === 1
      ? `Run 1 wash: ${runParts[0]}.${timingNudge}`
      : `Run ${runActions.length} washes in order: ${runParts.join(' · ')}.${timingNudge}`;

  // Stage 3: Exact par timeline
  const timeline: string[] = [];
  let beat = 1;
  for (const act of sol) {
    if (act.type === 'dot') {
      timeline.push(`${beat}. Drop ${INK_META[act.ink].name} at ${formatCoord(act.x, act.y)}`);
    } else {
      timeline.push(`${beat}. Wash ${SOLVENT_META[act.solvent].name} ${DIR_META[act.dir].arrow}`);
    }
    beat++;
  }
  const stage3Text = timeline.join(' · ');

  return [
    { stage: 1, label: 'Hint 1 · Inks', text: stage1Text },
    { stage: 2, label: 'Hint 2 · Washes', text: stage2Text },
    { stage: 3, label: 'Hint 3 · Exact Timing', text: stage3Text },
  ];
}
