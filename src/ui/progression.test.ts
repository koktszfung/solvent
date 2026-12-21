import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { solveLevel, verifyCanonicalSolution } from '../engine/solver';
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
  isPreviewLockedOff,
  requiredClearsForChapter,
} from './progression';
import {
  SaveState,
  addSavedNote,
  createDefaultSave,
  getVisibleNotesForLevel,
  removeSavedNote,
} from './storage';

function emptySave(): SaveState {
  return createDefaultSave();
}

describe('Progressive hints & solver arithmetic consistency (28-level v3 campaign)', () => {
  it('generates exact par, drop, and run counts matching canonical optimal solutions across all 28 levels', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(28);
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

      const h1 = hints[0].text.match(/\((\d+) drops?, (\d+) solvent runs?\)/);
      expect(h1).not.toBeNull();
      expect(Number(h1![1])).toBe(canon.dots);
      expect(Number(h1![2])).toBe(canon.runs);

      const h2 = hints[1].text.match(/^Run (\d+) wash(?:es)?/);
      expect(h2).not.toBeNull();
      expect(Number(h2![1])).toBe(canon.runs);

      expect(hints[2].text.split(' · ').length).toBe(canon.moves);

      for (const h of hints) {
        expect(h.text).not.toContain('cells');
        expect(h.text).not.toMatch(/1\/4|1\/2|3\/4/);
      }
    }
  });

  it('verifies 3-4 Still Life as the sole unwashed final-drop level with non-spoiler hints', () => {
    const stillLife = CAMPAIGN_LEVELS.find((l) => l.id === '3-4')!;
    expect(stillLife.title).toBe('Still Life');

    expect(stillLife.subtitle.toLowerCase()).not.toContain('wash');
    expect(stillLife.subtitle.toLowerCase()).not.toContain('run');
    expect(stillLife.subtitle.toLowerCase()).not.toContain('leave');

    const hints = buildProgressiveHints(stillLife);
    expect(hints[0].text.toLowerCase()).not.toContain('not every');
    expect(hints[0].text.toLowerCase()).not.toContain('unwashed');
    expect(hints[1].text).toContain('Not every sheet ends with a wash.');
    expect(hints[2].text.split(' · ').length).toBe(4);

    const solved = solveLevel(stillLife, { maxRuns: 4, maxPar: 4 });
    expect(solved.par).toBe(4);
    expect(solved.allOptimalUseUnwashed).toBe(true);

    // Wash-only requires 6 moves (strictly worse than par 4)
    const washOnly5 = solveLevel(stillLife, { maxRuns: 4, maxPar: 5, disallowUnwashed: true });
    expect(washOnly5.solvable).toBe(false);
  });

  it('specifically reports 2 drops and 3 solvent runs (par 5) on finale 6-4 Distillation', () => {
    const finale = CAMPAIGN_LEVELS.find((l) => l.id === '6-4')!;
    expect(finale.title).toBe('Distillation');
    const hints = buildProgressiveHints(finale);
    expect(hints[0].text).toContain('2 drops, 3 solvent runs');
    expect(hints[1].text).toContain('Run 3 washes in order');
    expect(hints[2].text.split(' · ').length).toBe(5);
  });
});

describe('Campaign gating, spoiler-safe Free Play, Field Guide (Ch.1–6), and preview policy', () => {
  it('locks chapters 2-6 and separates Free Play access from chapter/guide spoilers', () => {
    const save = emptySave();

    expect(getHighestUnlockedChapter(save)).toBe(1);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(1);
    expect(getGuideUnlockedChapter(save)).toBe(1);
    expect(isChapterUnlocked(save, 1)).toBe(true);
    expect(isChapterUnlocked(save, 2)).toBe(false);
    expect(isChapterUnlocked(save, 6)).toBe(false);

    // Chapter 1 has 4 levels -> requires 3 clears to unlock Chapter 2
    expect(requiredClearsForChapter(1)).toBe(3);
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['1-2'] = { completed: true, bestMoves: 2 };
    expect(isChapterUnlocked(save, 2)).toBe(false);

    save.levels['1-3'] = { completed: true, bestMoves: 3 };
    expect(isChapterUnlocked(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 4)).toBe(false);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(2);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    // Free Play WITHOUT spoilers unlocks all levels, but keeps later chapter & level names + Field Guide hidden
    const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!; // Clear Spirit
    const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!; // The Dam
    const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
    save.freePlayUnlocked = true;
    expect(getHighestUnlockedChapter(save)).toBe(6);
    expect(isChapterUnlocked(save, 6)).toBe(true);
    expect(isLevelUnlocked(save, lvl51)).toBe(true);
    expect(isChapterNameRevealed(save, 3)).toBe(false);
    expect(isChapterNameRevealed(save, 4)).toBe(false);
    expect(isChapterNameRevealed(save, 5)).toBe(false);
    expect(isLevelNameRevealed(save, lvl11)).toBe(true);
    expect(isLevelNameRevealed(save, lvl41)).toBe(false);
    expect(isLevelNameRevealed(save, lvl51)).toBe(false);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    // Completing a level in Free Play reveals that specific sheet's name without spoiling others
    save.levels['4-1'] = { completed: true, bestMoves: 2 };
    expect(isLevelNameRevealed(save, lvl41)).toBe(true);
    expect(isLevelNameRevealed(save, lvl51)).toBe(false);

    // Opting into spoilers explicitly reveals all 6 chapters, level names & Field Guide entries
    save.freePlaySpoilersUnlocked = true;
    expect(isChapterNameRevealed(save, 4)).toBe(true);
    expect(isChapterNameRevealed(save, 6)).toBe(true);
    expect(isLevelNameRevealed(save, lvl51)).toBe(true);
    expect(getGuideUnlockedChapter(save)).toBe(6);
  });

  it('requires all 28 sheets matched before declaring Campaign Complete', () => {
    const save = emptySave();
    save.freePlayUnlocked = true;
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['3-4'] = { completed: true, bestMoves: 4 };
    save.levels['6-4'] = { completed: true, bestMoves: 5 };

    expect(getTotalSolvedCount(save)).toBe(3);
    expect(isCampaignComplete(save)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      save.levels[lvl.id] = { completed: true, bestMoves: lvl.canonicalSolution.length };
    }
    expect(getTotalSolvedCount(save)).toBe(28);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it('covers all 6 chapters in Field Guide with zero fractions, no later-chapter spoilers in Ch.1, corner docs, and clean shortcuts', () => {
    expect(GUIDE_MECHANISMS.length).toBe(6);
    expect(GUIDE_MECHANISMS.some((m) => m.unlockChapter === 6)).toBe(true);

    const ch1Guide = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= 1);
    expect(ch1Guide.length).toBe(1);
    const ch1Text = (ch1Guide[0].title + ' ' + ch1Guide[0].bodyHtml).toLowerCase();
    for (const spoiler of ['ethanol', 'etoh', 'wax', 'deep dye', 'late', 'timing', '8-cell']) {
      expect(ch1Text).not.toContain(spoiler);
    }

    // Verify fixed corner assignment is documented in the Field Guide (Ch.1 & Ch.2)
    expect(ch1Guide[0].bodyHtml).toContain('Top-Left');
    expect(ch1Guide[0].bodyHtml).toContain('Top-Right');
    expect(ch1Guide[0].bodyHtml).toContain('Bottom-Left');
    expect(ch1Guide[0].bodyHtml).toContain('Bottom-Right');

    // Verify one-moment model and draggable bar are documented
    expect(ch1Text).toContain('ghost');
    const ch3Text = GUIDE_MECHANISMS.find((m) => m.unlockChapter === 3)!.bodyHtml.toLowerCase();
    expect(ch3Text).toContain('drag the wash bar');

    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toMatch(/1\/4|1\/2|3\/4|quarter-fraction|8-cell|short · 4|long · 8/);
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).not.toContain('solvent');
    expect(ch1Shortcuts).toContain('step playhead');
    expect(ch1Shortcuts).toContain('notes');

    const ch4Shortcuts = buildUnlockedShortcutsHtml(4).toLowerCase();
    expect(ch4Shortcuts).toContain('solvent');
  });

  it('matches Field Guide preview policy: on in Ch.1-2, off by default from Ch.3 onward, locked off in Ch.6', () => {
    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.chapter <= 2) {
        expect(lvl.previewByDefault).toBe(true);
      } else {
        expect(lvl.previewByDefault).toBe(false);
      }
      if (lvl.chapter === 6) {
        expect(isPreviewLockedOff(lvl)).toBe(true);
      } else {
        expect(isPreviewLockedOff(lvl)).toBe(false);
      }
    }
  });
});

describe('Persistent Lab Notebook (global & per-sheet notes)', () => {
  it('keeps global notes across levels and scopes per-level notes cleanly', () => {
    const save = emptySave();

    const g1 = addSavedNote(save, 'Black (H₂O): ●1 ◆2 ▲3', 'global', '1-1');
    expect(g1.added).toBe(true);
    expect(addSavedNote(save, 'Black (H₂O): ●1 ◆2 ▲3', 'global', '1-1').added).toBe(false);

    const l1 = addSavedNote(save, 'Drop first at C5', 'level', '1-1');
    expect(l1.added).toBe(true);

    expect(getVisibleNotesForLevel(save, '1-1').length).toBe(2);
    const on12 = getVisibleNotesForLevel(save, '1-2');
    expect(on12.length).toBe(1);
    expect(on12[0].note.text).toBe('Black (H₂O): ●1 ◆2 ▲3');

    expect(removeSavedNote(save, g1.note!.id, 'global', '1-2')).toBe(true);
    expect(getVisibleNotesForLevel(save, '1-2').length).toBe(0);
    expect(getVisibleNotesForLevel(save, '1-1').length).toBe(1);
  });
});
