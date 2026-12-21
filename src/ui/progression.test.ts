import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { solveLevel, verifyCanonicalSolution } from '../engine/solver';
import { buildProgressiveHints, getHintBreakdown } from './hints';
import {
  GUIDE_MECHANISMS,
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

describe('Progressive hints & solver arithmetic consistency (37 single-wash levels)', () => {
  it('generates exact par, drop, and run counts matching canonical optimal solutions across all 37 levels', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(37);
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

  it('verifies the single post-Timing final-drop Interlude (6★ Leave It) and its non-spoiler hints', () => {
    const interludes = CAMPAIGN_LEVELS.filter((l) => l.isInterlude);
    expect(interludes.length).toBe(1);
    const gimmick = interludes[0];
    expect(gimmick.id).toBe('6★');
    expect(gimmick.title).toBe('Leave It');

    expect(gimmick.subtitle.toLowerCase()).not.toContain('wash');
    expect(gimmick.subtitle.toLowerCase()).not.toContain('run');
    expect(gimmick.subtitle.toLowerCase()).not.toContain('leave');

    const hints = buildProgressiveHints(gimmick);
    expect(hints[0].text.toLowerCase()).not.toContain('not every');
    expect(hints[0].text.toLowerCase()).not.toContain('unwashed');
    expect(hints[1].text).toContain('Not every sheet ends with a wash.');
    expect(hints[2].text.split(' · ').length).toBe(4);

    const solved = solveLevel(gimmick, { maxRuns: 4, maxPar: 4 });
    expect(solved.par).toBe(4);
    expect(solved.allOptimalUseUnwashed).toBe(true);

    const washOnly = solveLevel(gimmick, { maxRuns: 4, maxPar: 5, disallowUnwashed: true });
    expect(washOnly.solvable).toBe(false);
  });

  it('specifically reports 3 drops and 4 solvent runs (par 7) on finale 9-4', () => {
    const finale = CAMPAIGN_LEVELS.find((l) => l.id === '9-4')!;
    const hints = buildProgressiveHints(finale);
    expect(hints[0].text).toContain('3 drops, 4 solvent runs');
    expect(hints[1].text).toContain('Run 4 washes in order');
    expect(hints[2].text.split(' · ').length).toBe(7);
  });
});

describe('Campaign gating, spoiler-safe Free Play, Field Guide (Ch.1–9), and preview policy', () => {
  it('locks chapters 2-9 and separates Free Play access from chapter/guide spoilers', () => {
    const save = emptySave();
    const interlude = CAMPAIGN_LEVELS.find((l) => l.isInterlude)!;

    expect(getHighestUnlockedChapter(save)).toBe(1);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(1);
    expect(getGuideUnlockedChapter(save)).toBe(1);
    expect(isChapterUnlocked(save, 1)).toBe(true);
    expect(isChapterUnlocked(save, 2)).toBe(false);
    expect(isChapterUnlocked(save, 9)).toBe(false);
    expect(isLevelUnlocked(save, interlude)).toBe(false);

    expect(requiredClearsForChapter(1)).toBe(2);
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    expect(isChapterUnlocked(save, 2)).toBe(false);

    save.levels['1-2'] = { completed: true, bestMoves: 3 };
    expect(isChapterUnlocked(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 2)).toBe(true);
    expect(isChapterNameRevealed(save, 7)).toBe(false);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(2);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    // Free Play WITHOUT spoilers unlocks all levels, but keeps later chapter & level names + Field Guide hidden!
    const lvl71 = CAMPAIGN_LEVELS.find((l) => l.id === '7-1')!; // New Solvent
    const lvl81 = CAMPAIGN_LEVELS.find((l) => l.id === '8-1')!; // The Dam
    const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
    save.freePlayUnlocked = true;
    expect(getHighestUnlockedChapter(save)).toBe(9);
    expect(isChapterUnlocked(save, 9)).toBe(true);
    expect(isLevelUnlocked(save, interlude)).toBe(true);
    expect(isChapterNameRevealed(save, 4)).toBe(false);
    expect(isChapterNameRevealed(save, 7)).toBe(false);
    expect(isChapterNameRevealed(save, 8)).toBe(false);
    expect(isLevelNameRevealed(save, lvl11)).toBe(true);
    expect(isLevelNameRevealed(save, lvl71)).toBe(false);
    expect(isLevelNameRevealed(save, lvl81)).toBe(false);
    expect(isLevelNameRevealed(save, interlude)).toBe(false);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    // Completing a level in Free Play reveals that specific sheet's name without spoiling others
    save.levels['7-1'] = { completed: true, bestMoves: 2 };
    expect(isLevelNameRevealed(save, lvl71)).toBe(true);
    expect(isLevelNameRevealed(save, lvl81)).toBe(false);

    // Opting into spoilers explicitly reveals all 9 chapters, level names & Field Guide entries
    save.freePlaySpoilersUnlocked = true;
    expect(isChapterNameRevealed(save, 7)).toBe(true);
    expect(isChapterNameRevealed(save, 9)).toBe(true);
    expect(isLevelNameRevealed(save, lvl81)).toBe(true);
    expect(isLevelNameRevealed(save, interlude)).toBe(true);
    expect(getGuideUnlockedChapter(save)).toBe(9);
  });

  it('requires all 37 sheets matched before declaring Campaign Complete', () => {
    const save = emptySave();
    save.freePlayUnlocked = true;
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['6-1'] = { completed: true, bestMoves: 4 };
    save.levels['6★'] = { completed: true, bestMoves: 4 };
    save.levels['9-4'] = { completed: true, bestMoves: 7 };

    expect(getTotalSolvedCount(save)).toBe(4);
    expect(isCampaignComplete(save)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      save.levels[lvl.id] = { completed: true, bestMoves: lvl.canonicalSolution.length };
    }
    expect(getTotalSolvedCount(save)).toBe(37);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it('covers all 9 chapters in Field Guide with zero fractions, no Ch.1 spoilers, corner docs, and clean shortcuts', () => {
    expect(GUIDE_MECHANISMS.length).toBe(9);
    expect(GUIDE_MECHANISMS.some((m) => m.unlockChapter === 9)).toBe(true);

    const ch1Guide = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= 1);
    expect(ch1Guide.length).toBe(1);
    const ch1Text = (ch1Guide[0].title + ' ' + ch1Guide[0].bodyHtml).toLowerCase();
    for (const spoiler of [
      'ethanol',
      'etoh',
      'wax',
      'deep dye',
      'late',
      'timing',
      '8-cell',
      'green',
      'purple',
      'orange',
    ]) {
      expect(ch1Text).not.toContain(spoiler);
    }

    // Verify fixed corner assignment is documented in the Field Guide (Ch.2 & Ch.4)
    const ch2Text = GUIDE_MECHANISMS.find((m) => m.unlockChapter === 2)!.bodyHtml;
    expect(ch2Text).toContain('Top-Left');
    expect(ch2Text).toContain('Top-Right');
    expect(ch2Text).toContain('Bottom-Left');
    expect(ch2Text).toContain('Bottom-Right');

    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toMatch(/1\/4|1\/2|3\/4|quarter-fraction|8-cell|short · 4|long · 8/);
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).not.toContain('solvent');
    expect(ch1Shortcuts).not.toContain('4/8');
    expect(ch1Shortcuts).not.toContain('arrows');
    expect(ch1Shortcuts).not.toContain('scrub timeline');
    expect(ch1Shortcuts).toContain('notes');
  });

  it('matches Field Guide preview policy: off by default from Chapter 6 onward, locked off in Chapter 9', () => {
    const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
    expect(lvl13.previewByDefault).toBe(false);
    expect(isPreviewLockedOff(lvl13)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.chapter >= 6) {
        expect(lvl.previewByDefault).toBe(false);
      }
      if (lvl.chapter === 9) {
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
    // Duplicate ignored
    expect(addSavedNote(save, 'Black (H₂O): ●1 ◆2 ▲3', 'global', '1-1').added).toBe(false);

    const l1 = addSavedNote(save, 'Drop first at C5', 'level', '1-1');
    expect(l1.added).toBe(true);

    // On 1-1: sees both level note and global note
    expect(getVisibleNotesForLevel(save, '1-1').length).toBe(2);
    // On 1-2: still sees global note, not 1-1's sheet-specific note
    const on12 = getVisibleNotesForLevel(save, '1-2');
    expect(on12.length).toBe(1);
    expect(on12[0].note.text).toBe('Black (H₂O): ●1 ◆2 ▲3');

    // Remove global note
    expect(removeSavedNote(save, g1.note!.id, 'global', '1-2')).toBe(true);
    expect(getVisibleNotesForLevel(save, '1-2').length).toBe(0);
    expect(getVisibleNotesForLevel(save, '1-1').length).toBe(1);
  });
});
