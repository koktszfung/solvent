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

describe('Progressive hints & 25-level merged-duplicate campaign invariants', () => {
  it('generates fresh, count-free hints matching exact par and never explaining duplicate-merging before Ch. 5', () => {
    expect(CAMPAIGN_LEVELS.length).toBe(25);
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

      expect(hints[0].text).toMatch(/\b(Black|Green|Purple|Orange)\b/);
      expect(hints[2].text.split(' · ').length).toBe(canon.moves);

      for (const h of hints) {
        expect(h.text).not.toMatch(/\bdeep\b/i);
        expect(h.text).not.toMatch(/×\d/);
        expect(h.text).not.toMatch(/\b\d+\s+(?:drops?|washes?|solvent\s+runs?|cells?)\b/i);
        expect(h.text).not.toMatch(/queue|queuing|disjoint/i);
        if (lvl.chapter < 5) {
          expect(h.text).not.toMatch(/\b(merge|merges|merging|duplicate|absorb)\b/i);
        }
      }
    }
  });

  it('scopes preview to 1-1/1-2 only, printed levels to 6-1/6-2 only, and teachingNote to 1-1 only', () => {
    const previewIds = CAMPAIGN_LEVELS.filter((l) => l.preview).map((l) => l.id);
    expect(previewIds).toEqual(['1-1', '1-2']);

    const printedIds = CAMPAIGN_LEVELS.filter((l) => l.printed.length > 0).map((l) => l.id);
    expect(printedIds).toEqual(['6-1', '6-2']);

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.id === '1-1') {
        expect(lvl.teachingNote).toBeDefined();
      } else {
        expect(lvl.teachingNote).toBeUndefined();
      }
    }
  });

  it('verifies 2-5 Still Life trailing-drop, 6-1 Watermark wash-first, and 6-4 Distillation finale', () => {
    const stillLife = CAMPAIGN_LEVELS.find((l) => l.id === '2-5')!;
    expect(stillLife.title).toBe('Still Life');
    const solved25 = solveLevel(stillLife, { maxRuns: 4, maxPar: 4 });
    expect(solved25.par).toBe(4);
    expect(solved25.allOptimalUseUnwashed).toBe(true);

    const watermark = CAMPAIGN_LEVELS.find((l) => l.id === '6-1')!;
    expect(watermark.title).toBe('Watermark');
    const solved61 = solveLevel(watermark, { maxRuns: 3, maxPar: 3 });
    expect(solved61.par).toBe(3);
    expect(solved61.allOptimalUseWashFirst).toBe(true);
    expect(solved61.allOptimalUseMerge).toBe(true);

    const finale = CAMPAIGN_LEVELS.find((l) => l.id === '6-4')!;
    expect(finale.title).toBe('Distillation');
    const solved64 = solveLevel(finale, { maxRuns: 5, maxPar: 5 });
    expect(solved64.par).toBe(5);
    expect(solved64.dotsAtPar).toBe(2);
    expect(solved64.minRunsAtPar).toBe(3);
    expect(solved64.allOptimalUseMerge).toBe(true);
    expect(solved64.allOptimalUseEthanol).toBe(true);
    expect(solved64.allOptimalUseWater).toBe(true);
    expect(solved64.allOptimalUseLateDot).toBe(true);
  });
});

describe('Campaign gating, spoiler-safe Free Play, and rewritten Field Guide (Ch.1–6)', () => {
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

  it('requires all 25 sheets matched before declaring Campaign Complete', () => {
    const save = emptySave();
    save.freePlayUnlocked = true;
    save.levels['1-1'] = { completed: true, bestMoves: 2 };
    save.levels['2-5'] = { completed: true, bestMoves: 4 };
    save.levels['6-4'] = { completed: true, bestMoves: 5 };

    expect(getTotalSolvedCount(save)).toBe(3);
    expect(isCampaignComplete(save)).toBe(false);

    for (const lvl of CAMPAIGN_LEVELS) {
      save.levels[lvl.id] = { completed: true, bestMoves: lvl.canonicalSolution.length };
    }
    expect(getTotalSolvedCount(save)).toBe(25);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it('enforces Field Guide content rules (triangle vertices in Ch.1, Tidepool merging in Ch.5, printed in Ch.6, zero queuing/blocking/disjoint/B|P|Y text)', () => {
    expect(GUIDE_MECHANISMS.length).toBe(6);

    const ch1 = (GUIDE_MECHANISMS[0].title + ' ' + GUIDE_MECHANISMS[0].bodyHtml)
      .replace(/\s+/g, ' ')
      .toLowerCase();
    expect(ch1).toContain('triangle vertices');
    expect(ch1).toContain('dropping onto existing pigment is legal');
    expect(ch1).not.toMatch(/\b(merge|merging|destroy|eliminate|duplicate pigment)\b/);

    const ch5 = (GUIDE_MECHANISMS[4].title + ' ' + GUIDE_MECHANISMS[4].bodyHtml).toLowerCase();
    expect(ch5).toContain('tidepool');
    expect(ch5).toContain('merge');
    expect(ch5).not.toContain('printed');

    const ch6 = (GUIDE_MECHANISMS[5].title + ' ' + GUIDE_MECHANISMS[5].bodyHtml).toLowerCase();
    expect(ch6).toContain('printed');

    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toMatch(/queue|queuing/);
      expect(full).not.toMatch(/\bblock(s|ed|ing)?\b/);
      expect(full).not.toContain('disjoint');
      expect(full).not.toContain('b | p | y');
      expect(full).not.toContain('b|p|y');
      expect(full).not.toContain('slots');
      expect(full).not.toContain('deep');
      expect(full).not.toContain('×2');
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).toContain('arm bottle');
    expect(ch1Shortcuts).not.toContain('solvent');

    const ch3Shortcuts = buildUnlockedShortcutsHtml(3).toLowerCase();
    expect(ch3Shortcuts).toContain('solvent');
  });
});

describe('Save state reset & settings-only migration from previous campaign', () => {
  it('starts the new 25-level campaign completely clean from a previous solvent_save_v2 save while keeping ONLY sound & letter settings', () => {
    const previousCampaignSave = JSON.stringify({
      levels: {
        '1-1': { completed: true, bestMoves: 2 },
        '5-1': { completed: true, bestMoves: 2 },
        '6-3': { completed: true, bestMoves: 5 },
      },
      lastLevelId: '6-3',
      soundEnabled: false,
      showLetterLabels: true,
      freePlayUnlocked: true,
      freePlaySpoilersUnlocked: true,
      seenTimelineHint: true,
      savedPrograms: {
        '5-1': {
          program: {
            drops: [{ id: 1, ink: 'K', x: 2, y: 4, turn: 0 }],
            washes: [{ id: 2, solvent: 'water', dir: 'E' }],
            nextId: 3,
          },
          playheadTurn: 1,
        },
      },
      celebratedSignatures: { '1-1': ['sig-old'], '5-1': ['sig-old-51'] },
    });

    const mem = createMemoryStorage({ solvent_save_v2: previousCampaignSave });
    const migrated = loadSaveFromStorage(mem);

    // Sound & letter settings carried over
    expect(migrated.soundEnabled).toBe(false);
    expect(migrated.showLetterLabels).toBe(true);

    // Everything from the previous campaign is wiped clean!
    expect(migrated.levels).toEqual({});
    expect(migrated.lastLevelId).toBe('1-1');
    expect(migrated.freePlayUnlocked).toBe(false);
    expect(migrated.freePlaySpoilersUnlocked).toBe(false);
    expect(migrated.seenTimelineHint).toBe(false);
    expect(migrated.savedPrograms).toEqual({});
    expect(migrated.celebratedSignatures).toEqual({});
    expect(getTotalSolvedCount(migrated)).toBe(0);
    expect(getHighestUnlockedChapter(migrated)).toBe(1);
    expect(hasCelebratedSignature(migrated, '1-1', 'sig-old')).toBe(false);

    // Persisted cleanly under STORAGE_KEY (solvent_save_v3)
    expect(STORAGE_KEY).toBe('solvent_save_v3');
    expect(mem.getItem(STORAGE_KEY)).not.toBeNull();
  });

  it('persists and validates restored merged-duplicate programmes (rejecting exact duplicates on load)', () => {
    const save = emptySave();
    const lvl24 = CAMPAIGN_LEVELS.find((l) => l.id === '2-4')!;
    let prog = createInitialProgram();
    prog = addDrop(prog, 'G', 1, 4, 0, lvl24).next;
    prog = addDrop(prog, 'V', 1, 4, 0, lvl24).next; // Different bottles same cell same turn -> legal!
    prog = addWash(prog, 'water', 'E', undefined, lvl24).next;
    saveLevelProgram(save, lvl24.id, prog, 1);

    const restored = loadLevelProgram(save, lvl24);
    expect(restored.playheadTurn).toBe(1);
    expect(restored.program.drops.length).toBe(2);
    expect(restored.program.washes.length).toBe(1);

    // Corrupted exact duplicate saved programme is safely discarded on load
    save.savedPrograms[lvl24.id] = {
      program: {
        drops: [
          { id: 1, ink: 'G', x: 1, y: 4, turn: 0 },
          { id: 2, ink: 'G', x: 1, y: 4, turn: 0 },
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
