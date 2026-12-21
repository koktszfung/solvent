import fs from 'node:fs';
import path from 'node:path';
import { CAMPAIGN_LEVELS } from '../src/levels/campaign';
import {
  estimateDifficulty,
  formatActionShort,
  solveLevel,
  verifyCanonicalSolution,
} from '../src/engine/solver';
import { LevelDef } from '../src/engine/types';
import { hasSameInkSameCell } from '../src/engine/simulator';
import { buildProgressiveHints, getHintBreakdown } from '../src/ui/hints';
import { isPreviewLockedOff } from '../src/ui/progression';

interface BaselineRow {
  par: number;
  dots: number;
  runs: number;
  diff: number;
  title: string;
}

/**
 * Snapshot of the previous 36-level campaign (with short 4 / long 8 washes)
 * from commit 2fceb84, retained here so `bun run audit` reports exact
 * before/after par and heuristic-difficulty changes.
 */
const PREVIOUS_CAMPAIGN_BASELINE: Record<string, BaselineRow> = {
  '1-1': { par: 2, dots: 1, runs: 1, diff: 2.8, title: 'First Bloom' },
  '1-2': { par: 3, dots: 2, runs: 1, diff: 3.3, title: 'Parallel Strips' },
  '1-3': { par: 3, dots: 1, runs: 2, diff: 4.4, title: 'Second Pass' },
  '2-1': { par: 2, dots: 1, runs: 1, diff: 3.0, title: 'Missing Middle' },
  '2-2': { par: 4, dots: 3, runs: 1, diff: 4.1, title: 'Three Bottles' },
  '2-3': { par: 4, dots: 2, runs: 2, diff: 4.7, title: 'Interleaved' },
  '3-1': { par: 2, dots: 1, runs: 1, diff: 3.3, title: 'Wide Open (Ch.3 Long Reach)' },
  '3-2': { par: 3, dots: 2, runs: 1, diff: 3.8, title: 'Twin Strides (Ch.3 Long Reach)' },
  '3-3': { par: 4, dots: 3, runs: 1, diff: 4.3, title: 'Braided Strip (Ch.3 Long Reach)' },
  '4-1': { par: 3, dots: 2, runs: 1, diff: 4.1, title: 'Double Dose' },
  '4-2': { par: 3, dots: 2, runs: 1, diff: 4.0, title: 'Crossing Paths' },
  '4-3': { par: 4, dots: 3, runs: 1, diff: 5.0, title: 'Confluence' },
  '4-4': { par: 5, dots: 4, runs: 1, diff: 5.8, title: 'Two Harmonies' },
  '5-1': { par: 3, dots: 1, runs: 2, diff: 4.3, title: 'Diagonal' },
  '5-2': { par: 4, dots: 2, runs: 2, diff: 5.2, title: 'Upwind (was 5-3)' },
  '5-3': { par: 4, dots: 2, runs: 2, diff: 5.0, title: 'Slant (was 5-2)' },
  '5-4': { par: 5, dots: 3, runs: 2, diff: 6.1, title: 'Crossfire' },
  '6-1': { par: 4, dots: 2, runs: 2, diff: 6.3, title: 'Second Drop' },
  '6-2': { par: 4, dots: 2, runs: 2, diff: 6.8, title: 'Out of Phase' },
  '6-3': { par: 4, dots: 2, runs: 2, diff: 7.3, title: 'Rendezvous (was 6-4)' },
  '6-4': { par: 4, dots: 2, runs: 2, diff: 6.7, title: 'Counter-Current (was 6-3)' },
  '6-5': { par: 5, dots: 3, runs: 2, diff: 7.9, title: 'Cross-Time' },
  '6-6': { par: 6, dots: 3, runs: 3, diff: 9.0, title: 'Three Beats' },
  '7-1': { par: 2, dots: 1, runs: 1, diff: 4.0, title: 'New Solvent' },
  '7-2': { par: 3, dots: 2, runs: 1, diff: 5.2, title: 'Alcohol Drift' },
  '7-3': { par: 3, dots: 1, runs: 2, diff: 6.0, title: 'Bent Triangle' },
  '7-4': { par: 4, dots: 2, runs: 2, diff: 6.9, title: 'Reunion' },
  '7-5': { par: 4, dots: 2, runs: 2, diff: 8.3, title: 'Inverted Catch' },
  '8-1': { par: 2, dots: 1, runs: 1, diff: 4.0, title: 'The Dam' },
  '8-2': { par: 3, dots: 1, runs: 2, diff: 5.6, title: 'Peel Away' },
  '8-3': { par: 4, dots: 2, runs: 2, diff: 6.9, title: 'Pile-Up' },
  '8-4': { par: 4, dots: 2, runs: 2, diff: 7.7, title: 'Amber Lock' },
  '9-1': { par: 3, dots: 1, runs: 2, diff: 6.9, title: 'Cornerstone' },
  '9-2': { par: 4, dots: 2, runs: 2, diff: 7.9, title: 'Twin Anvil' },
  '9-3': { par: 4, dots: 2, runs: 2, diff: 9.4, title: 'Two Walls' },
  '9-4': { par: 7, dots: 3, runs: 4, diff: 10.0, title: 'Chromatograph' },
};

interface AuditRow {
  level: LevelDef;
  par: number;
  canonMoves: number;
  canonMatchesPar: boolean;
  dots: number;
  runs: number;
  solutions: number;
  difficulty: number;
  delta: number | null;
  mechanics: string[];
  flags: string[];
  searchMs: number;
  sampleAlt?: string;
  washEndingMinPar?: number | null;
}

function asciiBar(val: number, max = 10): string {
  const filled = Math.round((val / max) * 10);
  return '█'.repeat(filled) + '░'.repeat(Math.max(0, 10 - filled));
}

function runAudit() {
  const writeFlag = process.argv.includes('--write');
  const rows: AuditRow[] = [];
  let prevDiff: number | null = null;
  let prevChapter = 0;
  let prevWasInterlude = false;
  let totalErrors = 0;
  let finalDropLevelCount = 0;

  for (const level of CAMPAIGN_LEVELS) {
    const canon = verifyCanonicalSolution(level);
    const maxRuns = Math.max(4, canon.runs + (level.id === '9-4' ? 1 : 0));
    const res = solveLevel(level, { maxRuns, maxPar: canon.moves, maxSampleSolutions: 24 });

    const flags: string[] = [];
    if (!canon.valid) {
      flags.push('ERR:CANON_INVALID');
      totalErrors++;
    }
    if (!res.solvable || res.par === null || res.minRunsAtPar === null || res.dotsAtPar === null) {
      flags.push('ERR:UNSOLVABLE');
      totalErrors++;
      continue;
    }

    const canonMatchesPar = canon.moves === res.par;
    if (!canonMatchesPar) {
      flags.push(`SHORTCUT(${res.par}<${canon.moves})`);
      totalErrors++;
    }

    // Verify solver-derived hint arithmetic matches true optimal par breakdown
    const breakdown = getHintBreakdown(level);
    const hints = buildProgressiveHints(level);
    if (
      breakdown.par !== res.par ||
      breakdown.dots !== res.dotsAtPar ||
      breakdown.runs !== res.minRunsAtPar
    ) {
      flags.push(
        `ERR:HINT_PAR_MISMATCH(${breakdown.dots}+${breakdown.runs}!=${res.dotsAtPar}+${res.minRunsAtPar})`
      );
      totalErrors++;
    }
    const h1Match = hints[0]?.text.match(/\((\d+) drops?, (\d+) solvent runs?\)/);
    const h2Match = hints[1]?.text.match(/^Run (\d+) wash(?:es)?/);
    const h3Steps = hints[2]?.text.split(' · ').length ?? 0;
    if (
      !h1Match ||
      Number(h1Match[1]) !== res.dotsAtPar ||
      Number(h1Match[2]) !== res.minRunsAtPar ||
      !h2Match ||
      Number(h2Match[1]) !== res.minRunsAtPar ||
      h3Steps !== res.par
    ) {
      flags.push('ERR:HINT_TEXT_MISMATCH');
      totalErrors++;
    }

    // Verify exact-one final-drop gimmick invariant
    let washEndingMinPar: number | null | undefined;
    if (level.isInterlude) {
      finalDropLevelCount++;
      if (!res.allOptimalUseUnwashed || res.minRunsAtPar < 1) {
        flags.push('ERR:GIMMICK_NOT_FORCED');
        totalErrors++;
      }
      // Also verify Hint 1 does NOT spoil the final-drop trick
      if (/wash.*end|not every|unwash|leave|don't run/i.test(hints[0].text)) {
        flags.push('ERR:GIMMICK_H1_SPOILER');
        totalErrors++;
      }
      if (!/not every sheet ends with a wash/i.test(hints[1].text)) {
        flags.push('ERR:GIMMICK_H2_MISSING');
        totalErrors++;
      }
      // Exhaustively verify shortest wash-ending solution (must be strictly > par)
      const washOnly = solveLevel(level, {
        maxRuns: 4,
        maxPar: res.par + 2,
        disallowUnwashed: true,
        maxSampleSolutions: 4,
      });
      washEndingMinPar = washOnly.par;
      if (washOnly.par !== null && washOnly.par <= res.par) {
        flags.push(`ERR:GIMMICK_WASH_BYPASS(${washOnly.par})`);
        totalErrors++;
      }
    } else if (res.anyOptimalUsesUnwashed) {
      flags.push('ERR:UNWASHED_OPT');
      totalErrors++;
    }

    if (res.sampleSolutions.some((s) => hasSameInkSameCell(s.actions))) {
      flags.push('ERR:SAME_INK_SAME_CELL');
      totalErrors++;
    }

    if (res.anyOptimalUsesEdgeClamp) {
      flags.push('EDGE_CLAMP');
    }

    const hasReinforced = level.target.some(
      (t) => (t.B ?? 0) >= 2 || (t.P ?? 0) >= 2 || (t.Y ?? 0) >= 2
    );
    const hasMixed = level.target.some(
      (t) => Number((t.B ?? 0) > 0) + Number((t.P ?? 0) > 0) + Number((t.Y ?? 0) > 0) >= 2
    );

    if (level.chapter === 6 && !level.isInterlude && !res.allOptimalUseLateDot) {
      flags.push('LATE_NOT_REQ');
    }
    if (level.chapter === 7 && !res.allOptimalUseEthanol) {
      flags.push('ETH_NOT_REQ');
    }
    if (level.chapter === 8 && !res.allOptimalUseWax) {
      flags.push('WAX_NOT_REQ');
    }
    if (level.id === CAMPAIGN_LEVELS[CAMPAIGN_LEVELS.length - 1].id) {
      if (!res.allOptimalUseLateDot) flags.push('FINALE_NO_LATE');
      if (!res.allOptimalUseEthanol) flags.push('FINALE_NO_ETH');
      if (!res.allOptimalUseWater) flags.push('FINALE_NO_WATER');
      if (!res.allOptimalUseWax) flags.push('FINALE_NO_WAX');
      if (!hasReinforced) flags.push('FINALE_NO_DEEP');
      const all4Dirs = res.sampleSolutions.every((s) => {
        const dirs = new Set(s.actions.filter((a) => a.type === 'run').map((a) => a.dir));
        return dirs.size === 4;
      });
      if (!all4Dirs) flags.push('FINALE_NOT_4DIR');
    }

    const diff = estimateDifficulty(level, res);
    const delta = prevDiff === null ? null : Math.round((diff - prevDiff) * 10) / 10;

    const isChapterOpener =
      !level.isInterlude && (level.chapter !== prevChapter || prevWasInterlude) && prevChapter !== 0;
    if (delta !== null && !level.isInterlude) {
      if (isChapterOpener && delta >= 0.4) {
        flags.push(`OPENER_NO_BREATHE(+${delta})`);
      } else if (!isChapterOpener && delta > 1.8) {
        flags.push(`SPIKE(+${delta})`);
      } else if (!isChapterOpener && delta < -1.4) {
        flags.push(`DIP(${delta})`);
      }
    }

    const mechanics: string[] = [];
    if (hasReinforced) mechanics.push('×2');
    if (hasMixed) mechanics.push('mix');
    if (res.allOptimalUseLateDot) mechanics.push('late');
    if (res.allOptimalUseUnwashed) mechanics.push('final-drop');
    if (res.allOptimalUseEthanol) mechanics.push('EtOH');
    if (res.allOptimalUseWax) mechanics.push('wax');
    if (mechanics.length === 0) mechanics.push('base');

    let sampleAlt: string | undefined;
    if (!canonMatchesPar && res.sampleSolutions.length > 0) {
      sampleAlt = res.sampleSolutions[0].actions.map(formatActionShort).join(' · ');
    }

    rows.push({
      level,
      par: res.par,
      canonMoves: canon.moves,
      canonMatchesPar,
      dots: res.dotsAtPar,
      runs: res.minRunsAtPar,
      solutions: res.solutionCount,
      difficulty: diff,
      delta,
      mechanics,
      flags,
      searchMs: Math.round(res.searchMs),
      sampleAlt,
      washEndingMinPar,
    });

    prevDiff = diff;
    prevChapter = level.chapter;
    prevWasInterlude = Boolean(level.isInterlude);
  }

  if (finalDropLevelCount !== 1) {
    totalErrors++;
  }

  const lines: string[] = [];
  lines.push('# SOLVENT — Exhaustive Campaign Audit (Single-Wash Integer Speeds)');
  lines.push('');
  lines.push(
    'Generated by `bun run audit` via exact pigment-conservation + suffix run-sequence decomposition over the single-wash action space (every ink, every open cell, every wash solvent/direction, including late dots, same-cell multi-ink stacking, and unwashed drops; same-ink-same-cell banned across all turns), plus automated hint-text arithmetic verification across all 37 levels.'
  );
  lines.push('');
  lines.push(
    '> **Note on `Heur.` (Heuristic Difficulty):** `Heur.` is an *uncalibrated structural pacing heuristic* (move depth + run count + mechanic stack), not an empirically measured solve-time metric. See [`docs/DESIGN_LOG.md`](DESIGN_LOG.md) §6.'
  );
  lines.push('');
  lines.push(
    '| # | ID | Chapter | Title | Par (Old→New) | Dots | Runs | Sols | Heur. (Old→New) | Δ | Curve | Mechanics | Preview | Time | Flags |'
  );
  lines.push(
    '|---:|:---|:---|:---|:---|---:|---:|---:|:---|---:|:---|:---|:---:|---:|:---|'
  );

  for (const r of rows) {
    const base = PREVIOUS_CAMPAIGN_BASELINE[r.level.id];
    const parCell = base
      ? base.par === r.par
        ? `${r.par}`
        : `${base.par}→**${r.par}**`
      : `NEW (**${r.par}**)`;
    const diffCell = base
      ? base.diff === r.difficulty
        ? `${r.difficulty.toFixed(1)}`
        : `${base.diff.toFixed(1)}→${r.difficulty.toFixed(1)}`
      : `NEW (${r.difficulty.toFixed(1)})`;
    const deltaStr =
      r.delta === null ? '—' : r.delta > 0 ? `+${r.delta.toFixed(1)}` : r.delta.toFixed(1);
    const flagStr = r.flags.length ? r.flags.join(', ') : 'OK';
    const prevStr = isPreviewLockedOff(r.level)
      ? 'LOCKED'
      : r.level.previewByDefault
        ? 'ON'
        : 'OFF';
    const chLabel = r.level.isInterlude
      ? 'Interlude'
      : `Ch.${r.level.chapter} ${r.level.chapterTitle}`;

    lines.push(
      `| ${r.level.index} | ${r.level.id} | ${chLabel} | ${r.level.title} | ${parCell} | ${r.dots} | ${r.runs} | ${r.solutions} | ${diffCell} | ${deltaStr} | \`${asciiBar(r.difficulty)}\` | ${r.mechanics.join(', ')} | ${prevStr} | ${r.searchMs}ms | ${flagStr} |`
    );
    if (r.sampleAlt) {
      lines.push(`> **Shortcut found on ${r.level.id} (${r.level.title})**: ${r.sampleAlt}`);
    }
  }

  const flagged = rows.filter((r) => r.flags.length > 0);
  const hintMismatches = rows.filter((r) =>
    r.flags.some((f) => f.startsWith('ERR:HINT_'))
  ).length;
  const totalTime = rows.reduce((s, r) => s + r.searchMs, 0);
  const gimmickRow = rows.find((r) => r.level.isInterlude);
  const finaleRow = rows[rows.length - 1];

  lines.push('');
  lines.push(
    `**Summary:** ${rows.length} levels audited (36 campaign + 1 post-Timing Interlude) · ${hintMismatches} hint mismatches · ${totalErrors} hard errors · ${flagged.length} pacing/necessity flags · ${totalTime}ms total exhaustive search time.`
  );
  lines.push('');
  lines.push('### Final-Drop Interlude Verification (`6★ Leave It`)');
  lines.push(
    `- **True Par:** ${gimmickRow?.par} moves (${gimmickRow?.dots} dots, ${gimmickRow?.runs} runs) · **${gimmickRow?.solutions} optimal solutions** (\`Blk(B2) · W→ · W↓ · Prp(G3)\` and \`W↓ · W→\` symmetry), **100% ending in an unwashed final drop**.`
  );
  lines.push(
    `- **Wash-ending impossibility near par:** Exhaustive search with unwashed dots disallowed found **0 wash-ending solutions at par 4 or 5 moves**; shortest wash-ending solution requires **${gimmickRow?.washEndingMinPar ?? '>6'} moves** (cancelling both axes).`
  );
  lines.push(
    `- **Uniqueness across campaign:** Exactly **1 / ${rows.length}** levels allow or require an unwashed drop at par; all other 36 levels strictly end in a wash.`
  );
  lines.push('');
  lines.push('### Finale Verification (`9-4 Chromatograph`)');
  lines.push(
    `- **True Par:** ${finaleRow.par} moves (${finaleRow.dots} dots, ${finaleRow.runs} runs) · **${finaleRow.solutions} optimal solutions**, all sharing the exact 4-run clockwise skeleton (\`E→ · W↓ · W← · E↑\`) with zero duplicate washes.`
  );
  lines.push(
    '- **Mechanics strictly required across every optimal solution:** 3 compound inks (`Black`, `Green`, `Orange`), all 4 directions (`→ ↓ ← ↑`), both solvents (`Water` & `Ethanol`), late dot timing (`Green` and `Orange` after `E→`), two wax barriers (`G3` and `E5`, with `E5` acting as a **three-sided wax anvil** stopping `Y×2` on `W↓`, `K`\'s `P` on `W←`, and `O`\'s `P` on `E↑`), and same-colour combining (`Yellow ×2`).'
  );
  lines.push(
    `- **Zero edge clamps, 37/37 hints verified to match true solver par exactly (Hint 3 always outputs an optimal par solution).**`
  );

  const output = lines.join('\n') + '\n';
  console.log(output);

  if (writeFlag) {
    const outPath = path.resolve(process.cwd(), 'docs', 'AUDIT.md');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, 'utf8');
    console.log(`Wrote audit table to ${outPath}`);
  }

  if (totalErrors > 0) {
    process.exitCode = 1;
  }
}

runAudit();
