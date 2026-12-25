import {
  DIR_META,
  INK_META,
  InkId,
  LevelDef,
  SOLVENT_META,
  formatCoord,
} from '../engine/types';
import { createBoardFromLevel, simulateWash } from '../engine/simulator';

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
  startsWithWash: boolean;
  usesDropOntoPigmentMerge: boolean;
  usesWaxMerge: boolean;
  usesEdgeMerge: boolean;
}

/**
 * Derive structural facts directly from the level's canonical programme.
 */
export function getHintBreakdown(level: LevelDef): HintBreakdown {
  const sol = level.canonicalSolution;
  const inkCounts: Record<InkId, number> = { K: 0, G: 0, V: 0, O: 0 };
  let dots = 0;
  let runs = 0;
  let seenRun = false;
  let hasLateDot = false;
  let lastActionWasDot = false;
  let usesDropOntoPigmentMerge = false;
  let usesWaxMerge = false;
  let usesEdgeMerge = false;

  const startsWithWash = sol.length > 0 && sol[0].type === 'run';

  let board = createBoardFromLevel(level);
  for (const act of sol) {
    if (act.type === 'dot') {
      dots++;
      inkCounts[act.ink]++;
      if (seenRun) hasLateDot = true;
      lastActionWasDot = true;

      const idx = act.y * board.width + act.x;
      const cell = board.cells[idx];
      for (const p of INK_META[act.ink].pigments) {
        if (cell[p]) usesDropOntoPigmentMerge = true;
        cell[p] = true;
      }
    } else {
      runs++;
      seenRun = true;
      lastActionWasDot = false;

      const res = simulateWash(board, act);
      for (const m of res.motions) {
        if (m.hitMerge && m.hitWax) usesWaxMerge = true;
        if (m.hitMerge && m.hitEdge) usesEdgeMerge = true;
      }
      board = res.nextBoard;
    }
  }

  return {
    par: dots + runs,
    dots,
    runs,
    inkCounts,
    hasLateDot: hasLateDot && !lastActionWasDot,
    hasUnwashedDot: lastActionWasDot,
    startsWithWash,
    usesDropOntoPigmentMerge,
    usesWaxMerge,
    usesEdgeMerge,
  };
}

function joinNatural(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Generate fresh progressive 3-stage hints directly from each level's canonical programme:
 * - Stage 1: Which bottle(s) the programme draws from (never spoils trailing drops or merging).
 * - Stage 2: Wash order & timing/technique nudge (never explains duplicate-merging before Ch. 5).
 * - Stage 3: Complete canonical sequence at exact par.
 */
export function buildProgressiveHints(level: LevelDef): HintStage[] {
  const sol = level.canonicalSolution;
  const info = getHintBreakdown(level);

  // Stage 1 — Bottles (fresh wording, no numeric counts, no spoilers)
  const inkSeq: InkId[] = [];
  for (const act of sol) {
    if (act.type === 'dot') inkSeq.push(act.ink);
  }

  let stage1Text: string;
  if (inkSeq.length === 1) {
    const name = INK_META[inkSeq[0]].name;
    stage1Text =
      level.printed.length > 0
        ? `Only ${name} ink is needed alongside the printed trace.`
        : `Reach for ${name} ink alone.`;
  } else if (new Set(inkSeq).size === 1) {
    const name = INK_META[inkSeq[0]].name;
    stage1Text = `Place ${name} ink more than once.`;
  } else {
    const names = inkSeq.map((id) => INK_META[id].name);
    stage1Text = `Combine ${joinNatural(names)} inks.`;
  }

  // Stage 2 — Washes & Timing (NO duplicate-merging explanation before Chapter 5!)
  const runActions = sol.filter((a) => a.type === 'run');
  const runParts = runActions.map(
    (r) => `${SOLVENT_META[r.solvent].name} ${DIR_META[r.dir].arrow}`
  );

  const nudges: string[] = [];
  if (info.startsWithWash) {
    nudges.push('Wash the printed pigment before placing your first drop.');
  }
  if (info.hasUnwashedDot) {
    nudges.push('Leave the last drop unwashed at the end.');
  } else if (info.hasLateDot && !info.startsWithWash) {
    nudges.push('Add a later drop after an earlier wash has swept through.');
  }

  // Duplicate-merging nudges appear ONLY from Chapter 5 onward
  if (level.chapter >= 5) {
    if (info.usesDropOntoPigmentMerge) {
      nudges.push(
        level.printed.length > 0
          ? 'Drop directly onto colour already on the sheet to absorb the duplicate pigment.'
          : 'Drop right onto resting pigment so matching colour merges into one.'
      );
    } else if (info.usesWaxMerge) {
      nudges.push('Let matching pigments catch up and merge against the wax barrier.');
    } else if (info.usesEdgeMerge) {
      nudges.push('Pin matching pigments together at the paper edge so duplicates merge.');
    }
  }

  const washBase =
    runParts.length === 1
      ? `Run ${runParts[0]}.`
      : `Run ${runParts.join(', then ')}.`;

  const stage2Text = nudges.length > 0 ? `${washBase} ${nudges.join(' ')}` : washBase;

  // Stage 3 — Exact canonical sequence (exact par segments)
  const steps: string[] = [];
  for (const act of sol) {
    if (act.type === 'dot') {
      steps.push(`Drop ${INK_META[act.ink].name} at ${formatCoord(act.x, act.y)}`);
    } else {
      steps.push(`Wash ${SOLVENT_META[act.solvent].name} ${DIR_META[act.dir].arrow}`);
    }
  }
  const stage3Text = steps.join(' · ');

  return [
    { stage: 1, label: 'Hint · Bottles', text: stage1Text },
    { stage: 2, label: 'Hint · Washes', text: stage2Text },
    { stage: 3, label: 'Hint · Sequence', text: stage3Text },
  ];
}
