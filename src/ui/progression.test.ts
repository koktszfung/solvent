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
  STORAGE_KEY,
  SaveState,
  createDefaultSave,
  hasCelebratedSignature,
  loadLevelProgram,
  loadSaveFromStorage,
  markSignatureCelebrated,
  saveLevelProgram,
} from './storage';

function emptySave(): SaveState {
  return createDefaultSave();
}

function createMemoryStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem(key: string): string | null {
      return map.has(key) ? map.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      map.set(key, value);
    },
    snapshot(): Record<string, string> {
      return Object.fromEntries(map.entries());
    },
  };
}

describe('Progressive hints & 33-level cap-at-3 stacking campaign invariants', () => {
  it('generates clean hints matching exact par and never spoiling <=3 overflow before Ch. 6', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(33);
    expect(TOTAL_CHAPTERS).toBe(7);

    for (const lvl of CAMPAIGN_LEVELS) {
      const canon = verifyCanonicalSolution(lvl);
      expect(canon.valid).toBe(true);

      const breakdown = getHintBreakdown(lvl);
      expect(breakdown.dots).toBe(canon.dots);
      expect(breakdown.runs).toBe(canon.runs);
      expect(breakdown.par).toBe(canon.moves);

      const hints = buildProgressiveHints(lvl);
      expect(hints.length).toBe(3);

      expect(hints[0].text).toMatch(/\b(Black|Green|Purple|Orange)\b/);
      expect(hints[2].text.split(' · ').length).toBe(canon.moves);

      for (const h of hints) {
        expect(h.text).not.toMatch(/\bdeep\b/i);
        expect(h.text).not.toMatch(/×\d/);
        expect(h.text).not.toMatch(/queue|queuing|disjoint/i);
        if (lvl.chapter < 6) {
          expect(h.text).not.toMatch(/\b(three\s+layers|overflow|merges\s+into\s+three)\b/i);
        }
      }
    }
  });

  it('scopes preview to 1-1/1-2 only and teachingNote to 1-1 only', () => {
    const previewIds = CAMPAIGN_LEVELS.filter((l) => l.preview).map((l) => l.id);
    expect(previewIds).toEqual(['1-1', '1-2']);

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.id === '1-1') {
        expect(lvl.teachingNote).toBeDefined();
      } else {
        expect(lvl.teachingNote).toBeUndefined();
      }
    }
  });

  it('verifies 3-4 Still Life trailing-drop, Ch.6 Overflow cap-3 levels, and 7-5 Chromatograph Grand Finale', () => {
    const stillLife = CAMPAIGN_LEVELS.find((l) => l.id === '3-4')!;
    expect(stillLife.title).toBe('Still Life');
    const solved34 = solveLevel(stillLife, { maxRuns: 4, maxPar: 4 });
    expect(solved34.par).toBe(4);
    expect(solved34.allOptimalUseUnwashed).toBe(true);

    const funnel = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!;
    expect(funnel.title).toBe('The Funnel');
    const solved61 = solveLevel(funnel, { maxRuns: 4, maxPar: 6 });
    expect(solved61.par).toBe(6);
    expect(solved61.solutionCount).toBe(1);
    expect(solved61.allOptimalUseCap).toBe(true);
    expect(solved61.allOptimalUseWax).toBe(true);

    const finale = CAMPAIGN_LEVELS.find((l) => l.id === '7-5')!;
    expect(finale.title).toBe('Chromatograph');
    const solved75 = solveLevel(finale, { maxRuns: 4, maxPar: 7 });
    expect(solved75.par).toBe(7);
    expect(solved75.dotsAtPar).toBe(4);
    expect(solved75.minRunsAtPar).toBe(3);
    expect(solved75.solutionCount).toBe(1);
    expect(solved75.allOptimalUseCap).toBe(true);
    expect(solved75.allOptimalUseStack).toBe(true);
    expect(solved75.allOptimalUseEthanol).toBe(true);
    expect(solved75.allOptimalUseWater).toBe(true);
    expect(solved75.allOptimalUseLateDot).toBe(true);
    expect(solved75.allOptimalUseWax).toBe(true);
  });
});

describe('Campaign gating, spoiler-safe Free Play, and Field Guide (Ch.1–7)', () => {
  it('locks chapters 2-7 and separates Free Play access from chapter/guide spoilers', () => {
    const save = emptySave();

    expect(getHighestUnlockedChapter(save)).toBe(1);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(1);
    expect(getGuideUnlockedChapter(save)).toBe(1);
    expect(isChapterUnlocked(save, 1)).toBe(true);
    expect(isChapterUnlocked(save, 2)).toBe(false);
    expect(isChapterUnlocked(save, 7)).toBe(false);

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

    const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!;
    const lvl61 = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!;
    const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
    save.freePlayUnlocked = true;
    expect(getHighestUnlockedChapter(save)).toBe(7);
    expect(isChapterUnlocked(save, 7)).toBe(true);
    expect(isLevelUnlocked(save, lvl61)).toBe(true);
    expect(isChapterNameRevealed(save, 4)).toBe(false);
    expect(isLevelNameRevealed(save, lvl11)).toBe(true);
    expect(isLevelNameRevealed(save, lvl41)).toBe(false);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    save.levels['4-1'] = { completed: true, bestMoves: 2 };
    expect(isLevelNameRevealed(save, lvl41)).toBe(true);

    save.freePlaySpoilersUnlocked = true;
    expect(isChapterNameRevealed(save, 7)).toBe(true);
    expect(isLevelNameRevealed(save, lvl61)).toBe(true);
    expect(getGuideUnlockedChapter(save)).toBe(7);
  });

  it('requires all 33 sheets matched before declaring Campaign Complete', () => {
    const save = emptySave();
    save.freePlayUnlocked = true;
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['3-4'] = { completed: true, bestMoves: 4 };
    save.levels['7-5'] = { completed: true, bestMoves: 7 };

    expect(getTotalSolvedCount(save)).toBe(3);
    expect(isCampaignComplete(save)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      save.levels[lvl.id] = { completed: true, bestMoves: lvl.canonicalSolution.length };
    }
    expect(getTotalSolvedCount(save)).toBe(33);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it('enforces Field Guide content across all 7 chapters', () => {
    expect(GUIDE_MECHANISMS.length).toBe(7);

    const ch1 = (GUIDE_MECHANISMS[0].title + ' ' + GUIDE_MECHANISMS[0].bodyHtml).toLowerCase();
    expect(ch1).toContain('shaped pips');
    expect(ch1).not.toMatch(/\b(three layers|overflow)\b/);

    const ch6 = (GUIDE_MECHANISMS[5].title + ' ' + GUIDE_MECHANISMS[5].bodyHtml).toLowerCase();
    expect(ch6).toContain('overflow');
    expect(ch6).toContain('three layers');

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).toContain('arm bottle');
    expect(ch1Shortcuts).not.toContain('solvent');

    const ch4Shortcuts = buildUnlockedShortcutsHtml(4).toLowerCase();
    expect(ch4Shortcuts).toContain('solvent');
  });
});

describe('Save state migration to solvent_save_v4', () => {
  it('migrates sound & letter settings from solvent_save_v3 cleanly while resetting campaign progress', () => {
    const prevSave = JSON.stringify({
      levels: { '1-1': { completed: true, bestMoves: 2 } },
      lastLevelId: '5-1',
      soundEnabled: false,
      showLetterLabels: true,
      freePlayUnlocked: true,
      freePlaySpoilersUnlocked: true,
      seenTimelineHint: true,
      savedPrograms: {},
      celebratedSignatures: { '1-1': ['sig-old'] },
    });

    const mem = createMemoryStorage({ solvent_save_v3: prevSave });
    const migrated = loadSaveFromStorage(mem);

    expect(migrated.soundEnabled).toBe(false);
    expect(migrated.showLetterLabels).toBe(true);
    expect(migrated.levels).toEqual({});
    expect(migrated.lastLevelId).toBe('1-1');
    expect(hasCelebratedSignature(migrated, '1-1', 'sig-old')).toBe(false);
    expect(STORAGE_KEY).toBe('solvent_save_v4');
    expect(mem.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('persists and validates restored stacking programmes', () => {
    const save = emptySave();
    const lvl21 = CAMPAIGN_LEVELS.find((l) => l.id === '2-1')!;
    let prog = createInitialProgram();
    prog = addDrop(prog, 'G', 2, 4, 0, lvl21).next;
    prog = addDrop(prog, 'V', 2, 4, 0, lvl21).next;
    prog = addWash(prog, 'water', 'E', undefined, lvl21).next;
    saveLevelProgram(save, lvl21.id, prog, 1);

    const restored = loadLevelProgram(save, lvl21);
    expect(restored.playheadTurn).toBe(1);
    expect(restored.program.drops.length).toBe(2);
    expect(restored.program.washes.length).toBe(1);

    markSignatureCelebrated(save, '1-1', 'sig-A');
    expect(hasCelebratedSignature(save, '1-1', 'sig-A')).toBe(true);
  });
});
