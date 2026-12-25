import {
  DIR_META,
  INK_META,
  InkId,
  LevelDef,
  MAX_PIGMENT_COUNT,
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
  usesStack: boolean;
  usesCap: boolean;
  usesWaxCap: boolean;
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
  let usesStack = false;
  let usesCap = false;
  let usesWaxCap = false;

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
        const raw = cell[p] + 1;
        if (raw >= 2) usesStack = true;
        if (raw > MAX_PIGMENT_COUNT) usesCap = true;
        cell[p] = Math.min(MAX_PIGMENT_COUNT, raw);
      }
    } else {
      runs++;
      seenRun = true;
      lastActionWasDot = false;

      const res = simulateWash(board, act);
      if (res.hitAnyStack) usesStack = true;
      if (res.hitAnyCap) usesCap = true;
      for (const m of res.motions) {
        if (m.hitCap && m.hitWax) usesWaxCap = true;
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
    usesStack,
    usesCap,
    usesWaxCap,
  };
}

function joinNatural(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;
}

/**
 * Generate progressive 3-stage hints directly from each level's canonical programme:
 * - Stage 1: Which bottle(s) the programme draws from (never spoils trailing drops or overflow).
 * - Stage 2: Wash order & timing/technique nudge (never spoils the <=3 cap before Chapter 6).
 * - Stage 3: Complete canonical sequence at exact par.
 */
export function buildProgressiveHints(level: LevelDef): HintStage[] {
  const sol = level.canonicalSolution;
  const info = getHintBreakdown(level);

  // Stage 1 — Bottles
  const inkSeq: InkId[] = [];
  for (const act of sol) {
    if (act.type === 'dot') inkSeq.push(act.ink);
  }

  const uniqueInks = Array.from(new Set(inkSeq));
  let stage1Text: string;
  if (inkSeq.length === 1) {
    const name = INK_META[inkSeq[0]].name;
    stage1Text = `Reach for ${name} ink alone.`;
  } else if (uniqueInks.length === 1) {
    const name = INK_META[uniqueInks[0]].name;
    stage1Text = `Use ${name} ink across multiple cells.`;
  } else {
    const names = uniqueInks.map((id) => INK_META[id].name);
    stage1Text = `Combine ${joinNatural(names)} inks.`;
  }

  // Stage 2 — Washes & Timing (no <=3 overflow hint before Chapter 6)
  const runActions = sol.filter((a) => a.type === 'run');
  const runParts = runActions.map(
    (r) => `${SOLVENT_META[r.solvent].name} ${DIR_META[r.dir].arrow}`
  );

  const nudges: string[] = [];
  if (info.hasUnwashedDot) {
    nudges.push('Leave the last drop unwashed at the end.');
  } else if (info.hasLateDot) {
    nudges.push('Add a later drop after an earlier wash has swept through.');
  }

  if (level.chapter >= 6 && info.usesCap) {
    if (info.usesWaxCap) {
      nudges.push(
        'Pile matching pigment against the wax so any excess past three layers merges into three.'
      );
    } else {
      nudges.push(
        'Stack matching pigment onto a cell so any excess past three layers merges into three.'
      );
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
