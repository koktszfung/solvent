import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { LevelDef } from '../engine/types';
import { SaveState } from './storage';

export interface GuideMechanism {
  id: string;
  unlockChapter: number;
  title: string;
  bodyHtml: string;
}

export const TOTAL_CHAPTERS = 6;

const ROMAN_CHAPTERS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI'];

export function getChapterLevels(chapter: number): LevelDef[] {
  return CAMPAIGN_LEVELS.filter((l) => l.chapter === chapter && !l.isInterlude);
}

export function getInterludeAfterChapter(chapter: number): LevelDef | undefined {
  return CAMPAIGN_LEVELS.find((l) => l.isInterlude && l.chapter === chapter);
}

/**
 * Number of levels required in `chapter` to unlock `chapter + 1`.
 * Uses a two-thirds substantial-mastery threshold (3/4, 4/5, 4/6)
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

/**
 * True only if the player has earned access to `chapter` through normal campaign clears
 * (ignores Free Play bypass).
 */
export function isChapterNaturallyUnlocked(save: SaveState, chapter: number): boolean {
  if (chapter <= 1) return true;
  for (let ch = 1; ch < chapter; ch++) {
    if (getChapterSolvedCount(save, ch) < requiredClearsForChapter(ch)) {
      return false;
    }
  }
  return true;
}

export function getNaturalHighestUnlockedChapter(save: SaveState): number {
  let highest = 1;
  for (let ch = 2; ch <= TOTAL_CHAPTERS; ch++) {
    if (isChapterNaturallyUnlocked(save, ch)) highest = ch;
    else break;
  }
  return highest;
}

export function isChapterUnlocked(save: SaveState, chapter: number): boolean {
  if (chapter <= 1) return true;
  if (save.freePlayUnlocked) return true;
  return isChapterNaturallyUnlocked(save, chapter);
}

export function getHighestUnlockedChapter(save: SaveState): number {
  if (save.freePlayUnlocked) return TOTAL_CHAPTERS;
  return getNaturalHighestUnlockedChapter(save);
}

/**
 * Determines whether a chapter's spoiler-bearing mechanism title and Field Guide entry
 * should be revealed. Enabling Free Play alone does NOT reveal later mechanics unless
 * the chapter was naturally reached OR the player explicitly opted into spoilers.
 */
export function isChapterNameRevealed(save: SaveState, chapter: number): boolean {
  if (chapter <= 1) return true;
  if (save.freePlaySpoilersUnlocked) return true;
  return isChapterNaturallyUnlocked(save, chapter);
}

/**
 * Determines whether an individual level's title should be revealed in the Campaign Map.
 * Stays hidden in Free Play until its chapter is naturally unlocked, the sheet is completed,
 * or spoilers are explicitly revealed.
 */
export function isLevelNameRevealed(save: SaveState, level: LevelDef): boolean {
  const gateChapter = level.isInterlude ? level.chapter + 1 : level.chapter;
  if (isChapterNameRevealed(save, gateChapter)) return true;
  return Boolean(save.levels[level.id]?.completed);
}

export function getGuideUnlockedChapter(save: SaveState): number {
  if (save.freePlaySpoilersUnlocked) return TOTAL_CHAPTERS;
  return getNaturalHighestUnlockedChapter(save);
}

/**
 * Spoiler-safe chapter display name for Map / headings before a chapter is naturally reached.
 */
export function getNeutralChapterName(chapter: number): string {
  const roman = ROMAN_CHAPTERS[chapter] ?? String(chapter);
  return `Part ${roman}`;
}

export function isLevelUnlocked(save: SaveState, level: LevelDef): boolean {
  if (level.isInterlude) {
    return isChapterUnlocked(save, level.chapter + 1);
  }
  return isChapterUnlocked(save, level.chapter);
}

export function isCampaignComplete(save: SaveState): boolean {
  return CAMPAIGN_LEVELS.every((l) => Boolean(save.levels[l.id]?.completed));
}

export function getTotalSolvedCount(save: SaveState): number {
  return CAMPAIGN_LEVELS.filter((l) => Boolean(save.levels[l.id]?.completed)).length;
}

/**
 * Chapter 6 ("Synthesis") is the campaign mastery exam:
 * landing previews are locked off so players rely on true chromatographic intuition.
 */
export function isPreviewLockedOff(level: LevelDef): boolean {
  return level.chapter === 6;
}

/**
 * Progress-gated Field Guide entries (Chapters 1–6).
 * Each mechanism unlocks only when its teaching chapter is naturally reached
 * (or when the player explicitly confirms revealing guide spoilers).
 * Speeds are presented strictly as integer cells per wash (no fractions).
 */
export const GUIDE_MECHANISMS: readonly GuideMechanism[] = [
  {
    id: 'first-wash',
    unlockChapter: 1,
    title: 'First Wash — Inks, Bearings & Programme Timeline',
    bodyHtml: `
      <p>
        <strong>1. Dot</strong> — tap any open cell on the paper to place ink. Each bottle hides a
        fixed mixture of primary pigments (<strong>Blue ●</strong>, <strong>Pink ◆</strong>,
        <strong>Yellow ▲</strong>) and keeps a permanent corner marker on its origin cell:
      </p>
      <ul class="guide-list">
        <li><strong>Black</strong> = Blue ● + Pink ◆ + Yellow ▲ <em>(Bottom-Right corner)</em></li>
        <li><strong>Green</strong> = Blue ● + Yellow ▲ <em>(Top-Left corner)</em></li>
        <li><strong>Purple</strong> = Blue ● + Pink ◆ <em>(Top-Right corner)</em></li>
        <li><strong>Orange</strong> = Pink ◆ + Yellow ▲ <em>(Bottom-Left corner)</em></li>
      </ul>
      <p>
        <strong>2. Run</strong> — let <strong>Water (H₂O)</strong> soak from any unlocked edge
        (<code>→ ← ↓ ↑</code>). Each wash moves every pigment by its exact speed:
        Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲ <code>3</code> cells.
      </p>
      <p>
        <strong>3. One-Moment Board &amp; Timeline</strong> — the sheet always renders the
        playhead's moment: present spots are <strong>solid</strong>, while drops from other turns
        appear as <strong>ghosts</strong> (selectable and movable, with no future paths). With
        Preview on, only the single next wash for currently-present spots is shown. Advance the
        playhead (<code>▶</code> or tap a turn header) to animate each wash across the sheet.
      </p>
    `,
  },
  {
    id: 'confluence',
    unlockChapter: 2,
    title: 'Confluence — Deep Dye (×2), Stacking & Crosswinds',
    bodyHtml: `
      <p>
        When two pigments of the <strong>same colour</strong> land on the same cell, they reinforce
        into a concentrated <strong>Deep (×2)</strong> spot marked with a bold double ring and a
        pigment-coloured <code>×2</code> badge. You can stack <strong>different inks</strong> on the
        same cell (never the same ink twice).
      </p>
      <p>
        <strong>Selecting stacked cells:</strong> each ink keeps its fixed corner
        (<strong>Green</strong> TL · <strong>Purple</strong> TR · <strong>Orange</strong> BL ·
        <strong>Black</strong> BR). <strong>Tap</strong> a stacked cell to cycle through its drops,
        or <strong>press and hold</strong> to expand the corners into quadrants — slide to a colour
        and release to select it directly (release in an empty corner or centre to cancel).
      </p>
      <p>
        Perpendicular washes separate spots along both axes independently — read horizontal and
        vertical travel one wash at a time.
      </p>
    `,
  },
  {
    id: 'timing',
    unlockChapter: 3,
    title: 'Timing — Late Drops & Draggable Solvent Bars',
    bodyHtml: `
      <p>
        A drop placed <em>after</em> a wash misses that separation completely. In the timeline,
        washes slice time into turns — drops in the same turn column share a turn (order within a
        turn does not matter).
      </p>
      <p>
        <strong>Retime drops or washes:</strong> drag any drop pill horizontally across a wash gate
        to move that single drop, or <strong>drag the wash bar itself</strong> left or right across
        adjacent turn columns to regroup drops relative to that wash in one gesture (bars keep their
        order; tap a wash pill to edit, swap, or delete it).
      </p>
      <p>
        <strong>Intuition mode:</strong> from Chapter 3 onward, one-step landing preview starts off
        by default so you predict outcomes by eye (toggle <code>Preview</code> / <kbd>P</kbd>
        anytime in Chapters 3–5).
      </p>
    `,
  },
  {
    id: 'second-solvent',
    unlockChapter: 4,
    title: 'Second Solvent — Ethanol (EtOH)',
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
    unlockChapter: 5,
    title: 'Wax Barriers',
    bodyHtml: `
      <p>
        Hydrophobic wax cells block ink completely — you cannot dot on wax, and moving pigments
        cannot enter or cross it. Any pigment blocked by wax <strong>stops dead</strong> on the last
        open cell immediately before the barrier.
      </p>
    `,
  },
  {
    id: 'synthesis',
    unlockChapter: 6,
    title: 'Synthesis (Mastery)',
    bodyHtml: `
      <p>
        The final chapter combines every technique on one sheet — compound recipes, all four
        directions, Deep (×2) reinforcement, late-drop timing, both solvents, and wax barriers.
      </p>
      <p>
        <strong>Mastery lock:</strong> landing preview is locked off across all Chapter 6 sheets.
        Rely on your intuition, the solvent speed bar, the Ghost Pin spatial marker, Lab Notes, and
        the programme timeline.
      </p>
    `,
  },
];

export function buildUnlockedShortcutsHtml(highestChapter: number): string {
  const parts: string[] = [];
  parts.push('<kbd>1</kbd>–<kbd>4</kbd> Ink');
  parts.push('<kbd>S</kbd> Select mode');
  parts.push('<kbd>Arrows</kbd> Aim wash');
  parts.push('<kbd>Space</kbd> Run wash');
  parts.push('<kbd>[</kbd>/<kbd>]</kbd> Step playhead');
  if (highestChapter >= 4) {
    parts.push('<kbd>W</kbd>/<kbd>E</kbd> Solvent');
  }
  parts.push('<kbd>Del</kbd> Remove selected drop');
  parts.push('<kbd>N</kbd> Ghost pin');
  parts.push('<kbd>L</kbd> Notes');
  parts.push('<kbd>P</kbd> Preview');
  parts.push('<kbd>Z</kbd> Undo');
  parts.push('<kbd>R</kbd> Reset');
  parts.push('<kbd>H</kbd> Hint');
  return parts.join(' · ');
}
