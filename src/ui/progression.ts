import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { LevelDef } from '../engine/types';
import { SaveState } from './storage';

export interface GuideMechanism {
  id: string;
  unlockChapter: number;
  title: string;
  bodyHtml: string;
}

export const TOTAL_CHAPTERS = 9;

export function getChapterLevels(chapter: number): LevelDef[] {
  return CAMPAIGN_LEVELS.filter((l) => l.chapter === chapter && !l.isInterlude);
}

export function getInterludeAfterChapter(chapter: number): LevelDef | undefined {
  return CAMPAIGN_LEVELS.find((l) => l.isInterlude && l.chapter === chapter);
}

/**
 * Number of levels required in `chapter` to unlock `chapter + 1`.
 * Uses a two-thirds substantial-mastery threshold (2/3, 3/4, 4/5, 4/6)
 * so players master each mechanic without being permanently wall-blocked by one sheet.
 */
export function requiredClearsForChapter(chapter: number): number {
  const levels = getChapterLevels(chapter);
  if (levels.length === 0) return 0;
  return Math.max(1, Math.ceil((levels.length * 2) / 3));
}

export function getChapterSolvedCount(save: SaveState, chapter: number): number {
  return getChapterLevels(chapter).filter((l) => save.levels[l.id]?.completed).length;
}

export function isChapterUnlocked(save: SaveState, chapter: number): boolean {
  if (chapter <= 1) return true;
  if (save.freePlayUnlocked) return true;
  for (let ch = 1; ch < chapter; ch++) {
    if (getChapterSolvedCount(save, ch) < requiredClearsForChapter(ch)) {
      return false;
    }
  }
  return true;
}

export function getHighestUnlockedChapter(save: SaveState): number {
  if (save.freePlayUnlocked) return TOTAL_CHAPTERS;
  let highest = 1;
  for (let ch = 2; ch <= TOTAL_CHAPTERS; ch++) {
    if (isChapterUnlocked(save, ch)) highest = ch;
    else break;
  }
  return highest;
}

export function isLevelUnlocked(save: SaveState, level: LevelDef): boolean {
  if (level.isInterlude) {
    // Post-Timing interlude unlocks once Chapter 6 Timing mastery is achieved (same gate as Ch.7)
    return isChapterUnlocked(save, level.chapter + 1);
  }
  return isChapterUnlocked(save, level.chapter);
}

/**
 * Chapter 9 ("Synthesis") is the campaign mastery exam:
 * landing previews are locked off so players rely on true chromatographic intuition.
 */
export function isPreviewLockedOff(level: LevelDef): boolean {
  return level.chapter === 9;
}

/**
 * Progress-gated Field Guide entries.
 * Each mechanism unlocks only when its teaching chapter is reached.
 * Earlier entries deliberately avoid naming or hinting at later mechanics.
 * Speeds are presented strictly as integer cells per wash (no fractions).
 */
export const GUIDE_MECHANISMS: readonly GuideMechanism[] = [
  {
    id: 'separation',
    unlockChapter: 1,
    title: 'Separation & Water (H₂O)',
    bodyHtml: `
      <p>
        <strong>1. Dot</strong> — tap or click any open cell on the paper to drop ink. Black ink looks
        like one colour, but hides three primary pigments: <strong>Blue ●</strong>, <strong>Pink ◆</strong>,
        and <strong>Yellow ▲</strong>.
      </p>
      <p>
        <strong>2. Run</strong> — let <strong>Water (H₂O)</strong> soak across the sheet. Each wash
        moves every pigment by its exact speed:
        Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲ <code>3</code> cells.
      </p>
    `,
  },
  {
    id: 'recipes',
    unlockChapter: 2,
    title: 'Compound Ink Recipes',
    bodyHtml: `
      <p>
        Each bottle hides a fixed subset of primary pigments. Read which pigments are missing from a
        target group to identify the bottle:
      </p>
      <ul class="guide-list">
        <li><strong>Black</strong> = Blue ● + Pink ◆ + Yellow ▲</li>
        <li><strong>Green</strong> = Blue ● + Yellow ▲</li>
        <li><strong>Purple</strong> = Blue ● + Pink ◆</li>
        <li><strong>Orange</strong> = Pink ◆ + Yellow ▲</li>
      </ul>
    `,
  },
  {
    id: 'bearings',
    unlockChapter: 3,
    title: 'Bearings (Four Directions)',
    bodyHtml: `
      <p>
        Solvent can soak from any edge (<code>→</code> <code>←</code> <code>↓</code> <code>↑</code>).
        Pigment speeds stay identical (<code>●1 ◆2 ▲3</code>) in every direction — Yellow ▲ always
        leads farthest from the drop, while Blue ● trails 1 cell away.
      </p>
    `,
  },
  {
    id: 'deep-dye',
    unlockChapter: 4,
    title: 'Deep Dye (×2) & Collisions',
    bodyHtml: `
      <p>
        When two pigments of the <strong>same colour</strong> land on the same cell, they reinforce
        into a concentrated <strong>Deep (×2)</strong> spot marked with a double ring and
        <code>×2</code> badge. Different pigments landing together combine cleanly on that cell.
      </p>
    `,
  },
  {
    id: 'crosswinds',
    unlockChapter: 5,
    title: 'Crosswinds (Two-Axis Geometry)',
    bodyHtml: `
      <p>
        Perpendicular washes separate one dot along two axes at once. Read horizontal and vertical
        offsets independently — two pushes across and one down trace a 2:1 slant.
      </p>
    `,
  },
  {
    id: 'timing',
    unlockChapter: 6,
    title: 'Timing & Late Drops',
    bodyHtml: `
      <p>
        A drop placed <em>after</em> a wash misses that separation completely. The same ink produces
        a different pattern depending on <strong>when</strong> it hits the paper.
      </p>
      <p>
        From here on, landing previews start tucked away (<strong>Intuition mode</strong>) so you
        can predict outcomes by eye before running a wash.
      </p>
    `,
  },
  {
    id: 'ethanol',
    unlockChapter: 7,
    title: 'Ethanol (EtOH)',
    bodyHtml: `
      <p>
        <strong>Ethanol</strong> rotates the pigment speed order relative to water:
      </p>
      <ul class="guide-list">
        <li>
          <strong>Water (H₂O):</strong> Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲
          <code>3</code>
        </li>
        <li>
          <strong>Ethanol (EtOH):</strong> Yellow ▲ <code>1</code> · Blue ● <code>2</code> ·
          Pink ◆ <code>3</code>
        </li>
      </ul>
    `,
  },
  {
    id: 'wax',
    unlockChapter: 8,
    title: 'Wax Barriers',
    bodyHtml: `
      <p>
        Hydrophobic wax cells block ink completely — you cannot dot on wax, and moving pigments
        cannot enter or cross it. Any pigment blocked by wax <strong>stops dead</strong> on the last
        open cell immediately before the barrier.
      </p>
    `,
  },
];

export function buildUnlockedShortcutsHtml(highestChapter: number): string {
  const parts: string[] = [];
  if (highestChapter >= 2) {
    parts.push('<kbd>1</kbd>–<kbd>4</kbd> Ink');
  }
  if (highestChapter >= 3) {
    parts.push('<kbd>Arrows</kbd> Aim wash');
  }
  parts.push('<kbd>Space</kbd> Run wash');
  if (highestChapter >= 7) {
    parts.push('<kbd>W</kbd>/<kbd>E</kbd> Solvent');
  }
  parts.push('<kbd>N</kbd> Ghost pin');
  parts.push('<kbd>P</kbd> Preview');
  parts.push('<kbd>Z</kbd> Undo');
  parts.push('<kbd>R</kbd> Reset');
  parts.push('<kbd>H</kbd> Hint');
  return parts.join(' · ');
}
