import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { solveLevel, verifyCanonicalSolution } from '../engine/solver';
import { addDrop, addWash, createInitialProgram } from '../engine/timeline';
import { buildProgressiveHints, getHintBreakdown } from './hints';
import {
  GUIDE_MECHANISMS,
  TOTAL_CHAPTERS,
  buildUnlockedShortcutsHtml,
  getGuideUnlockedChapter,
  getHighestUnlockedChapter,
  getNaturalHighestUnlockedChapter,
  getTotalSolvedCount,
  isCampaignComplete,
  isChapterNameRevealed,
  isChapterUnlocked,
  isLevelNameRevealed,
  isLevelUnlocked,
  requiredClearsForChapter,
} from './progression';
import {
  SaveState,
  createDefaultSave,
  hasCelebratedSignature,
  loadLevelProgram,
  markSignatureCelebrated,
  parseSaveJson,
  saveLevelProgram,
} from './storage';

function emptySave(): SaveState {
  return createDefaultSave();
}

describe('Progressive hints & 24-level saturation campaign invariants', () => {
  it('generates count-free, Deep-free hints matching bottle names and exact par across all 24 levels', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(24);
    expect(TOTAL_CHAPTERS).toBe(6);

    for (const lvl of CAMPAIGN_LEVELS) {
      const canon = verifyCanonicalSolution(lvl);
      expect(canon.valid).toBe(true);

      const breakdown = getHintBreakdown(lvl);
      expect(breakdown.dots).toBe(canon.dots);
      expect(breakdown.runs).toBe(canon.runs);
      expect(breakdown.par).toBe(canon.moves);

      const hints = buildProgressiveHints(lvl);
      expect(hints.length).toBe(3);

      // Hint 1 names real bottle names (Black/Green/Purple/Orange) so colourblind players map by reading
      expect(hints[0].text).toMatch(/\b(Black|Green|Purple|Orange)\b/);
      // Hint 3 has one segment per optimal move (no step numbers!)
      expect(hints[2].text.split(' · ').length).toBe(canon.moves);

      for (const h of hints) {
        expect(h.text).not.toMatch(/\bdeep\b/i);
        expect(h.text).not.toMatch(/×\d/);
        expect(h.text).not.toMatch(/\b\d+\s+(?:drops?|washes?|solvent\s+runs?|cells?)\b/i);
        expect(h.text).not.toMatch(/^\d+[.)]/);
        expect(h.text).not.toMatch(/1\/4|1\/2|3\/4/);
      }
    }
  });

  it('scopes preview to 1-1/1-2 only, printed levels to 5-1/5-2/5-3/5-5 only, and teachingNote to 1-1 only', () => {
    const previewIds = CAMPAIGN_LEVELS.filter((l) => l.preview).map((l) => l.id);
    expect(previewIds).toEqual(['1-1', '1-2']);

    const printedIds = CAMPAIGN_LEVELS.filter((l) => l.printed.length > 0).map((l) => l.id);
    expect(printedIds).toEqual(['5-1', '5-2', '5-3', '5-5']);

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.id === '1-1') {
        expect(lvl.teachingNote).toBeDefined();
      } else {
        expect(lvl.teachingNote).toBeUndefined();
      }
    }
  });

  it('verifies 2-5 Still Life as the sole trailing-drop level with non-spoiler Hint 1', () => {
    const stillLife = CAMPAIGN_LEVELS.find((l) => l.id === '2-5')!;
    expect(stillLife.title).toBe('Still Life');

    const hints = buildProgressiveHints(stillLife);
    expect(hints[0].text.toLowerCase()).not.toContain('not every');
    expect(hints[0].text.toLowerCase()).not.toContain('unwashed');
    expect(hints[1].text).toContain('Not every sheet ends with a wash.');
    expect(hints[2].text.split(' · ').length).toBe(4);

    const solved = solveLevel(stillLife, { maxRuns: 4, maxPar: 4 });
    expect(solved.par).toBe(4);
    expect(solved.allOptimalUseUnwashed).toBe(true);

    const washOnly5 = solveLevel(stillLife, { maxRuns: 4, maxPar: 5, disallowUnwashed: true });
    expect(washOnly5.solvable).toBe(false);
  });

  it('verifies finale 6-3 Distillation at par 5 (2 drops, 3 washes, wax F4+E7)', () => {
    const finale = CAMPAIGN_LEVELS.find((l) => l.id === '6-3')!;
    expect(finale.title).toBe('Distillation');
    expect(finale.wax.length).toBe(2);
    const solved = solveLevel(finale, { maxRuns: 3, maxPar: 5 });
    expect(solved.par).toBe(5);
    expect(solved.dotsAtPar).toBe(2);
    expect(solved.minRunsAtPar).toBe(3);
    expect(solved.allOptimalUseQueue).toBe(true);
    expect(solved.allOptimalUseWax).toBe(true);
    expect(solved.allOptimalUseEthanol).toBe(true);
    expect(solved.allOptimalUseWater).toBe(true);
    expect(solved.allOptimalUseLateDot).toBe(true);
  });
});

describe('Campaign gating, spoiler-safe Free Play, and Field Guide (Ch.1–6 saturation)', () => {
  it('locks chapters 2-6 and separates Free Play access from chapter/guide spoilers', () => {
    const save = emptySave();

    expect(getHighestUnlockedChapter(save)).toBe(1);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(1);
    expect(getGuideUnlockedChapter(save)).toBe(1);
    expect(isChapterUnlocked(save, 1)).toBe(true);
    expect(isChapterUnlocked(save, 2)).toBe(false);
    expect(isChapterUnlocked(save, 6)).toBe(false);

    expect(requiredClearsForChapter(1)).toBe(3);
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['1-2'] = { completed: true, bestMoves: 2 };
    expect(isChapterUnlocked(save, 2)).toBe(false);

    save.levels['1-3'] = { completed: true, bestMoves: 3 };
    expect(isChapterUnlocked(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 3)).toBe(false);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(2);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    const lvl31 = CAMPAIGN_LEVELS.find((l) => l.id === '3-1')!;
    const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!;
    const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
    save.freePlayUnlocked = true;
    expect(getHighestUnlockedChapter(save)).toBe(6);
    expect(isChapterUnlocked(save, 6)).toBe(true);
    expect(isLevelUnlocked(save, lvl51)).toBe(true);
    expect(isChapterNameRevealed(save, 3)).toBe(false);
    expect(isLevelNameRevealed(save, lvl11)).toBe(true);
    expect(isLevelNameRevealed(save, lvl31)).toBe(false);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    save.levels['3-1'] = { completed: true, bestMoves: 2 };
    expect(isLevelNameRevealed(save, lvl31)).toBe(true);

    save.freePlaySpoilersUnlocked = true;
    expect(isChapterNameRevealed(save, 6)).toBe(true);
    expect(isLevelNameRevealed(save, lvl51)).toBe(true);
    expect(getGuideUnlockedChapter(save)).toBe(6);
  });

  it('requires all 24 sheets matched before declaring Campaign Complete', () => {
    const save = emptySave();
    save.freePlayUnlocked = true;
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['2-5'] = { completed: true, bestMoves: 4 };
    save.levels['6-3'] = { completed: true, bestMoves: 5 };

    expect(getTotalSolvedCount(save)).toBe(3);
    expect(isCampaignComplete(save)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      save.levels[lvl.id] = { completed: true, bestMoves: lvl.canonicalSolution.length };
    }
    expect(getTotalSolvedCount(save)).toBe(24);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it('keeps Field Guide completely free of Deep/×2/Select-mode/corner-dot remnants and unlocks Ethanol shortcut at Ch.3', () => {
    expect(GUIDE_MECHANISMS.length).toBe(6);

    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toContain('deep');
      expect(full).not.toContain('×2');
      expect(full).not.toContain('corner marker');
      expect(full).not.toContain('lab notes');
      expect(full).not.toContain('ghost pin');
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).toContain('arm bottle');
    expect(ch1Shortcuts).toContain('disarm');
    expect(ch1Shortcuts).not.toContain('select mode');
    expect(ch1Shortcuts).not.toContain('solvent');

    const ch3Shortcuts = buildUnlockedShortcutsHtml(3).toLowerCase();
    expect(ch3Shortcuts).toContain('solvent');
  });
});

describe('Save persistence & saturation restore validation', () => {
  it('parses legacy save cleanly and validates restored saturation programmes', () => {
    const legacyJson = JSON.stringify({
      levels: { '1-1': { completed: true, bestMoves: 2 } },
      lastLevelId: '2-1',
      soundEnabled: false,
      showLetterLabels: true,
      freePlayUnlocked: true,
      notebook: { global: [] },
      savedPrograms: {},
      celebratedSignatures: { '1-1': ['sig-1'] },
    });

    const parsed = parseSaveJson(legacyJson);
    expect(parsed.levels['1-1']).toEqual({ completed: true, bestMoves: 2 });
    expect(parsed.showLetterLabels).toBe(true);
    expect(hasCelebratedSignature(parsed, '1-1', 'sig-1')).toBe(true);
    expect(JSON.stringify(parsed)).not.toContain('notebook');

    // Valid saturation programme persists & restores
    const save = emptySave();
    const lvl24 = CAMPAIGN_LEVELS.find((l) => l.id === '2-4')!;
    let prog = createInitialProgram();
    prog = addDrop(prog, 'G', 1, 4, 0, lvl24).next;
    prog = addWash(prog, 'water', 'E', undefined, lvl24).next;
    prog = addDrop(prog, 'O', 1, 4, 1, lvl24).next;
    saveLevelProgram(save, lvl24.id, prog, 1);

    const restored = loadLevelProgram(save, lvl24);
    expect(restored.playheadTurn).toBe(1);
    expect(restored.program.drops.length).toBe(2);
    expect(restored.program.washes.length).toBe(1);

    // Illegal overlapping saved programme (e.g. from old stacking era) is safely discarded on load
    save.savedPrograms[lvl24.id] = {
      program: {
        drops: [
          { id: 1, ink: 'G', x: 1, y: 4, turn: 0 },
          { id: 2, ink: 'V', x: 1, y: 4, turn: 0 },
        ],
        washes: [],
        nextId: 3,
      },
      playheadTurn: 0,
    };
    const sanitized = loadLevelProgram(save, lvl24);
    expect(sanitized.program.drops.length).toBe(0);

    markSignatureCelebrated(save, '1-1', 'sig-A');
    expect(hasCelebratedSignature(save, '1-1', 'sig-A')).toBe(true);
  });
});
