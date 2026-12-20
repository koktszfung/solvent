import { describe, expect, it } from 'bun:test';
import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { solveLevel, verifyCanonicalSolution } from '../engine/solver';
import { buildProgressiveHints, getHintBreakdown } from './hints';
import {
  GUIDE_MECHANISMS,
  buildUnlockedShortcutsHtml,
  getHighestUnlockedChapter,
  isChapterUnlocked,
  isLevelUnlocked,
  isPreviewLockedOff,
  requiredClearsForChapter,
} from './progression';
import { SaveState } from './storage';

function emptySave(): SaveState {
  return {
    levels: {},
    lastLevelId: '1-1',
    soundEnabled: true,
    showLetterLabels: false,
    freePlayUnlocked: false,
  };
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

      // Ensure no legacy fractions or wash-length wording ever appear in hints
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

    // Subtitle must not explain the trick
    expect(gimmick.subtitle.toLowerCase()).not.toContain('wash');
    expect(gimmick.subtitle.toLowerCase()).not.toContain('run');
    expect(gimmick.subtitle.toLowerCase()).not.toContain('leave');

    // Hint 1 must not spoil it; Hint 2 nudges "Not every sheet ends with a wash."
    const hints = buildProgressiveHints(gimmick);
    expect(hints[0].text.toLowerCase()).not.toContain('not every');
    expect(hints[0].text.toLowerCase()).not.toContain('unwashed');
    expect(hints[1].text).toContain('Not every sheet ends with a wash.');
    expect(hints[2].text.split(' · ').length).toBe(4);

    // Exhaustive solver check: forced unwashed at par 4, and 0 wash-ending solutions at par 4 or 5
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

describe('Campaign chapter gating, Field Guide integer-speed copy, and Chapter 9 mastery preview lock', () => {
  it('locks chapters 2-9 and Interlude on a fresh save and unlocks sequentially', () => {
    const save = emptySave();
    const interlude = CAMPAIGN_LEVELS.find((l) => l.isInterlude)!;

    expect(getHighestUnlockedChapter(save)).toBe(1);
    expect(isChapterUnlocked(save, 1)).toBe(true);
    expect(isChapterUnlocked(save, 2)).toBe(false);
    expect(isChapterUnlocked(save, 9)).toBe(false);
    expect(isLevelUnlocked(save, interlude)).toBe(false);

    expect(requiredClearsForChapter(1)).toBe(2);
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    expect(isChapterUnlocked(save, 2)).toBe(false);

    save.levels['1-2'] = { completed: true, bestMoves: 3 };
    expect(isChapterUnlocked(save, 2)).toBe(true);
    expect(isChapterUnlocked(save, 3)).toBe(false);
    expect(getHighestUnlockedChapter(save)).toBe(2);

    save.freePlayUnlocked = true;
    expect(getHighestUnlockedChapter(save)).toBe(9);
    expect(isChapterUnlocked(save, 9)).toBe(true);
    expect(isLevelUnlocked(save, interlude)).toBe(true);
  });

  it('keeps Field Guide completely free of fractions, wash lengths, and Ch.1 spoilers', () => {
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

    // Zero fractions or wash-length wording across ALL Field Guide entries
    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toMatch(/1\/4|1\/2|3\/4|quarter-fraction|8-cell|short · 4|long · 8/);
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).not.toContain('solvent');
    expect(ch1Shortcuts).not.toContain('4/8');
    expect(ch1Shortcuts).not.toContain('arrows');
  });

  it('locks landing preview off in Chapter 9 and sets early prediction check on 1-3', () => {
    const lvl13 = CAMPAIGN_LEVELS.find((l) => l.id === '1-3')!;
    expect(lvl13.previewByDefault).toBe(false);
    expect(isPreviewLockedOff(lvl13)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.chapter === 9) {
        expect(isPreviewLockedOff(lvl)).toBe(true);
        expect(lvl.previewByDefault).toBe(false);
      } else {
        expect(isPreviewLockedOff(lvl)).toBe(false);
      }
    }
  });
});
