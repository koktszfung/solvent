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

  it('keeps teachingNote strictly on 1-1 only and keeps 2-1 subtitle concise ("Heavy hand.")', () => {
    const lvl11 = CAMPAIGN_LEVELS.find((l) => l.id === '1-1')!;
    const lvl21 = CAMPAIGN_LEVELS.find((l) => l.id === '2-1')!;
    expect(lvl11.teachingNote).toBeDefined();
    expect(lvl21.subtitle).toBe('Heavy hand.');
    expect(lvl21.teachingNote).toBeUndefined();

    for (const lvl of CAMPAIGN_LEVELS) {
      if (lvl.id !== '1-1') {
        expect(lvl.teachingNote).toBeUndefined();
      }
      expect((lvl.subtitle + ' ' + (lvl.teachingNote ?? '')).toLowerCase()).not.toContain('preview');
      expect((lvl.subtitle + ' ' + (lvl.teachingNote ?? '')).toLowerCase()).not.toContain('ghost pin');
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

describe('Campaign gating, spoiler-safe Free Play, and Field Guide (Ch.1–6, scoped preview, no Lab Notes)', () => {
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
    expect(isChapterNameRevealed(save, 4)).toBe(false);
    expect(getNaturalHighestUnlockedChapter(save)).toBe(2);
    expect(getGuideUnlockedChapter(save)).toBe(2);

    const lvl41 = CAMPAIGN_LEVELS.find((l) => l.id === '4-1')!;
    const lvl51 = CAMPAIGN_LEVELS.find((l) => l.id === '5-1')!;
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

    save.levels['4-1'] = { completed: true, bestMoves: 2 };
    expect(isLevelNameRevealed(save, lvl41)).toBe(true);
    expect(isLevelNameRevealed(save, lvl51)).toBe(false);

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

  it('covers all 6 chapters in Field Guide with scoped Ch.1 single-direction preview, swappable wash bars, zero Lab Notes, zero Ghost Pin', () => {
    expect(GUIDE_MECHANISMS.length).toBe(6);
    expect(GUIDE_MECHANISMS.some((m) => m.unlockChapter === 6)).toBe(true);

    const ch1Guide = GUIDE_MECHANISMS.filter((m) => m.unlockChapter <= 1);
    expect(ch1Guide.length).toBe(1);
    const ch1Text = (ch1Guide[0].title + ' ' + ch1Guide[0].bodyHtml).toLowerCase();
    for (const spoiler of ['ethanol', 'etoh', 'wax', 'deep dye', 'late', 'timing', '8-cell']) {
      expect(ch1Text).not.toContain(spoiler);
    }

    expect(ch1Guide[0].bodyHtml).toContain('Top-Left');
    expect(ch1Guide[0].bodyHtml).toContain('Top-Right');
    expect(ch1Guide[0].bodyHtml).toContain('Bottom-Left');
    expect(ch1Guide[0].bodyHtml).toContain('Bottom-Right');
    expect(ch1Text).toContain('ghost');
    expect(ch1Text).toContain('single-direction');
    expect(ch1Text).toContain('no preview');

    const ch3Text = GUIDE_MECHANISMS.find((m) => m.unlockChapter === 3)!.bodyHtml.toLowerCase();
    expect(ch3Text).toContain('past a neighbour bar');
    expect(ch3Text).toContain('swap');

    for (const entry of GUIDE_MECHANISMS) {
      const full = (entry.title + ' ' + entry.bodyHtml).toLowerCase();
      expect(full).not.toMatch(/1\/4|1\/2|3\/4|quarter-fraction|8-cell|short · 4|long · 8/);
      expect(full).not.toContain('ghost pin');
      expect(full).not.toContain('lab notes');
      if (entry.unlockChapter >= 2) {
        expect(full).not.toContain('preview');
      }
    }

    const ch1Shortcuts = buildUnlockedShortcutsHtml(1).toLowerCase();
    expect(ch1Shortcuts).not.toContain('solvent');
    expect(ch1Shortcuts).not.toContain('preview');
    expect(ch1Shortcuts).not.toContain('ghost pin');
    expect(ch1Shortcuts).not.toContain('notes');
    expect(ch1Shortcuts).toContain('wash immediately');
    expect(ch1Shortcuts).toContain('play / pause');
    expect(ch1Shortcuts).toContain('prev / next');

    const ch4Shortcuts = buildUnlockedShortcutsHtml(4).toLowerCase();
    expect(ch4Shortcuts).toContain('solvent');
    expect(ch4Shortcuts).not.toContain('notes');
  });
});

describe('Save Migration (Legacy Lab Notes Dropped), Per-Level Programmes & Celebrated Solve Tracking', () => {
  it('cleanly ignores and drops legacy notebook data from old saves without crashing', () => {
    const legacyJson = JSON.stringify({
      levels: { '1-1': { completed: true, bestMoves: 2 } },
      lastLevelId: '2-1',
      soundEnabled: false,
      showLetterLabels: true,
      freePlayUnlocked: true,
      freePlaySpoilersUnlocked: false,
      notebook: {
        global: [{ id: 'n1', text: 'Black: ●1 ◆2 ▲3', createdAt: 1700000000000 }],
        byLevel: { '1-1': [{ id: 'n2', text: 'Drop C5', createdAt: 1700000000001 }] },
      },
      savedPrograms: {},
      celebratedSignatures: { '1-1': ['sig-1'] },
    });

    const parsed = parseSaveJson(legacyJson);
    expect(parsed.levels['1-1']).toEqual({ completed: true, bestMoves: 2 });
    expect(parsed.lastLevelId).toBe('2-1');
    expect(parsed.soundEnabled).toBe(false);
    expect(parsed.showLetterLabels).toBe(true);
    expect(parsed.freePlayUnlocked).toBe(true);
    expect(parsed.seenTimelineHint).toBe(false);
    expect(hasCelebratedSignature(parsed, '1-1', 'sig-1')).toBe(true);
    expect('notebook' in (parsed as unknown as Record<string, unknown>)).toBe(false);
    expect(JSON.stringify(parsed)).not.toContain('notebook');
  });

  it('persists programmes and playhead turns when navigating away and back, and remembers celebrated solves', () => {
    const save = emptySave();
    const lvl31 = CAMPAIGN_LEVELS.find((l) => l.id === '3-1')!;
    let prog = createInitialProgram();
    prog = addDrop(prog, 'K', 1, 2, 0).next;
    prog = addWash(prog, 'water', 'E').next;
    prog = addDrop(prog, 'K', 6, 2, 1).next;

    saveLevelProgram(save, lvl31.id, prog, 1);

    const restored = loadLevelProgram(save, lvl31);
    expect(restored.playheadTurn).toBe(1);
    expect(restored.program.drops.length).toBe(2);
    expect(restored.program.washes.length).toBe(1);

    // Clearing restores empty
    saveLevelProgram(save, lvl31.id, createInitialProgram(), 0);
    const emptyRestored = loadLevelProgram(save, lvl31);
    expect(emptyRestored.program.drops.length).toBe(0);
    expect(emptyRestored.program.washes.length).toBe(0);

    // Celebrated signatures prevent retriggering Finish Playback
    expect(hasCelebratedSignature(save, '1-1', 'sig-A')).toBe(false);
    markSignatureCelebrated(save, '1-1', 'sig-A');
    expect(hasCelebratedSignature(save, '1-1', 'sig-A')).toBe(true);
    expect(hasCelebratedSignature(save, '1-1', 'sig-B')).toBe(false);
  });
});
