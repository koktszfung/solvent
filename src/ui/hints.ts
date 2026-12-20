import { DIR_META, INK_META, InkId, LevelDef, SOLVENT_META, formatCoord } from '../engine/types';

export interface HintStage {
  stage: number;
  label: string;
  text: string;
}

/**
 * Generate free, progressive 3-stage hints directly from the verified optimal solution:
 *  Stage 1: Which ink bottles are needed
 *  Stage 2: Which solvent washes (order, solvent, direction, length)
 *  Stage 3: Exact timing and placement of each drop
 */
export function buildProgressiveHints(level: LevelDef): HintStage[] {
  const sol = level.canonicalSolution;

  // Stage 1: Ink recipe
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
  const totalDots = Array.from(inkCounts.values()).reduce((a, b) => a + b, 0);
  const stage1Text =
    totalDots === 1
      ? `You only need ${inkParts[0]} drop.`
      : `Use ${inkParts.join(', ')} (${totalDots} drops total).`;

  // Stage 2: Wash sequence
  const runs = sol.filter((a) => a.type === 'run');
  const runParts = runs.map((r) => {
    const sName = SOLVENT_META[r.solvent].name;
    const dMeta = DIR_META[r.dir];
    return `${sName} ${dMeta.arrow} ${r.dist}`;
  });
  const hasLateDot = (() => {
    let seenRun = false;
    for (const a of sol) {
      if (a.type === 'run') seenRun = true;
      else if (seenRun) return true;
    }
    return false;
  })();

  const stage2Text =
    runParts.length === 1
      ? `Run a single wash: ${runParts[0]}.`
      : `Run ${runParts.length} washes in order: ${runParts.join(' → ')}.${
          hasLateDot ? ' (Hold back at least one drop until after an earlier wash!)' : ''
        }`;

  // Stage 3: Exact timeline
  const timeline: string[] = [];
  let beat = 1;
  for (const act of sol) {
    if (act.type === 'dot') {
      timeline.push(`${beat}. Drop ${INK_META[act.ink].name} at ${formatCoord(act.x, act.y)}`);
    } else {
      timeline.push(
        `${beat}. Wash ${SOLVENT_META[act.solvent].name} ${DIR_META[act.dir].arrow} ${act.dist}`
      );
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
