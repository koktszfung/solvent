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
import { buildProgressiveHints, getHintBreakdown } from '../src/ui/hints';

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
  let totalErrors = 0;

  for (const level of CAMPAIGN_LEVELS) {
    const canon = verifyCanonicalSolution(level);
    // Exhaustively check up to canon.moves washes so ZERO below-par shortcut can hide at any wash count
    const res = solveLevel(level, {
      maxRuns: canon.moves,
      maxPar: canon.moves,
      maxSampleSolutions: 24,
    });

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

    // Verify hints: no Deep, no queuing/blocking, no merging explanation before Ch.5, exact step count on Hint 3
    const breakdown = getHintBreakdown(level);
    const hints = buildProgressiveHints(level);
    if (breakdown.par !== res.par) {
      flags.push(`ERR:HINT_PAR_MISMATCH(${breakdown.par}!=${res.par})`);
      totalErrors++;
    }
    const h3Steps = hints[2]?.text.split(' · ').length ?? 0;
    if (h3Steps !== res.par) {
      flags.push(`ERR:HINT3_STEPS(${h3Steps}!=${res.par})`);
      totalErrors++;
    }
    for (const h of hints) {
      if (/\bdeep\b|×\d|\b\d+\s+(?:drops?|washes?|solvent\s+runs?)\b|queue|queuing|disjoint/i.test(h.text)) {
        flags.push('ERR:HINT_FORBIDDEN_TERM');
        totalErrors++;
      }
      if (level.chapter < 5 && /\b(merge|merges|merging|duplicate|absorb)\b/i.test(h.text)) {
        flags.push('ERR:EARLY_MERGE_HINT');
        totalErrors++;
      }
    }

    // Verify 2-5 Still Life trailing drop and 6-1 Watermark wash-first
    let washEndingMinPar: number | null | undefined;
    if (level.id === '2-5') {
      if (!res.allOptimalUseUnwashed || res.minRunsAtPar < 1) {
        flags.push('ERR:FINAL_DROP_NOT_FORCED');
        totalErrors++;
      }
      const washOnly = solveLevel(level, {
        maxRuns: res.par + 1,
        maxPar: res.par + 1,
        disallowUnwashed: true,
        maxSampleSolutions: 4,
      });
      washEndingMinPar = washOnly.par;
      if (washOnly.par !== null && washOnly.par <= res.par) {
        flags.push(`ERR:FINAL_DROP_WASH_BYPASS(${washOnly.par})`);
        totalErrors++;
      }
    }

    if (level.id === '6-1' && !res.anyOptimalUsesWashFirst) {
      flags.push('ERR:WASH_FIRST_MISSING');
      totalErrors++;
    }

    const hasPrinted = level.printed.length > 0;
    const expectedPrinted = level.id === '6-1' || level.id === '6-2';
    if (hasPrinted !== expectedPrinted) {
      flags.push('ERR:PRINTED_SCOPE');
      totalErrors++;
    }

    const expectedPreview = level.id === '1-1' || level.id === '1-2';
    if (level.preview !== expectedPreview) {
      flags.push('ERR:PREVIEW_SCOPE');
      totalErrors++;
    }

    const hasMixed = level.target.some(
      (t) => Number(Boolean(t.B)) + Number(Boolean(t.P)) + Number(Boolean(t.Y)) >= 2
    );

    if (level.chapter === 3 && !res.allOptimalUseEthanol) {
      flags.push('ETH_NOT_REQ');
    }
    if (level.chapter === 4 && !res.allOptimalUseWax) {
      flags.push('WAX_NOT_REQ');
    }
    if (level.chapter === 5 && !res.allOptimalUseMerge) {
      flags.push('MERGE_NOT_REQ');
    }

    const diff = estimateDifficulty(level, res);
    const delta = prevDiff === null ? null : Math.round((diff - prevDiff) * 10) / 10;

    const isChapterOpener = level.chapter !== prevChapter && prevChapter !== 0;
    if (delta !== null && !isChapterOpener && level.id !== '2-5' && delta > 2.8) {
      flags.push(`SPIKE(+${delta})`);
    }

    const mechanics: string[] = [];
    if (hasMixed) mechanics.push('mix');
    if (res.allOptimalUseLateDot) mechanics.push('late');
    if (res.allOptimalUseUnwashed) mechanics.push('trailing-drop');
    if (res.allOptimalUseWashFirst) mechanics.push('wash-first');
    if (res.allOptimalUseEthanol) mechanics.push('EtOH');
    if (res.allOptimalUseWax) mechanics.push('wax');
    if (hasPrinted) mechanics.push('printed');
    if (res.allOptimalUseMerge) mechanics.push('merge');
    else if (res.anyOptimalUsesMerge) mechanics.push('merge?');
    if (res.anyOptimalUsesEdgeClamp) mechanics.push('edge');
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
  }

  if (CAMPAIGN_LEVELS.length !== 25) {
    totalErrors++;
  }

  const lines: string[] = [];
  lines.push('# SOLVENT — Exhaustive Merged-Duplicate Campaign Audit (25 Levels · 6 Chapters)');
  lines.push('');
  lines.push(
    'Generated by `bun run audit` via exact merged-duplicate set physics (each cell holds at most one B, P, Y; pigments move independently through occupied cells stopping only at wax or paper edge; duplicates merge on coincidence) with exhaustive optimal search proving exact canonical target at par and zero solutions below par across all 25 levels.'
  );
  lines.push('');
  lines.push(
    '| # | ID | Chapter | Title | Par | Dots | Runs | Sols | Heur. | Δ | Curve | Mechanics | Time | Flags |'
  );
  lines.push(
    '|---:|:---|:---|:---|---:|---:|---:|---:|---:|---:|:---|:---|---:|:---|'
  );

  for (const r of rows) {
    const deltaStr =
      r.delta === null ? '—' : r.delta > 0 ? `+${r.delta.toFixed(1)}` : r.delta.toFixed(1);
    const flagStr = r.flags.length ? r.flags.join(', ') : 'OK';
    const chLabel = `Ch.${r.level.chapter} ${r.level.chapterTitle}`;

    lines.push(
      `| ${r.level.index} | ${r.level.id} | ${chLabel} | ${r.level.title} | ${r.par} | ${r.dots} | ${r.runs} | ${r.solutions} | ${r.difficulty.toFixed(1)} | ${deltaStr} | \`${asciiBar(r.difficulty)}\` | ${r.mechanics.join(', ')} | ${r.searchMs}ms | ${flagStr} |`
    );
    if (r.sampleAlt) {
      lines.push(`> **Shortcut found on ${r.level.id} (${r.level.title})**: ${r.sampleAlt}`);
    }
  }

  const flagged = rows.filter((r) => r.flags.length > 0);
  const totalTime = rows.reduce((s, r) => s + r.searchMs, 0);
  const stillLifeRow = rows.find((r) => r.level.id === '2-5');
  const watermarkRow = rows.find((r) => r.level.id === '6-1');
  const finaleRow = rows[rows.length - 1];

  lines.push('');
  lines.push(
    `**Summary:** ${rows.length} levels audited (6 chapters, merged-duplicate campaign) · ${totalErrors} hard errors · ${flagged.length} flags · ${totalTime}ms total exhaustive search time.`
  );
  lines.push('');
  lines.push('### Key Sheet Checks');
  lines.push(
    `- **2-5 Still Life (trailing drop):** Par ${stillLifeRow?.par} (${stillLifeRow?.dots} drops, ${stillLifeRow?.runs} washes) · ${stillLifeRow?.solutions} optimal solution(s), 100% trailing-drop (wash-ending requires ${stillLifeRow?.washEndingMinPar ?? '>5'} moves).`
  );
  lines.push(
    `- **6-1 Watermark (wash-first + printed pigment):** Par ${watermarkRow?.par} (${watermarkRow?.dots} drop, ${watermarkRow?.runs} washes) · ${watermarkRow?.solutions} optimal solution(s).`
  );
  lines.push(
    `- **6-4 Distillation (finale):** Par ${finaleRow.par} (${finaleRow.dots} drops, ${finaleRow.runs} washes) · ${finaleRow.solutions} optimal solution(s) · Mechanics: ${finaleRow.mechanics.join(', ')}.`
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
