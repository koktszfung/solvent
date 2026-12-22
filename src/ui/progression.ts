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
 * Progress-gated Field Guide entries (Chapters 1–6).
 * Each mechanism unlocks only when its teaching chapter is naturally reached
 * (or when the player explicitly confirms revealing guide spoilers).
 * Speeds are presented strictly as integer cells per wash (no fractions).
 */
export const GUIDE_MECHANISMS: readonly GuideMechanism[] = [
  {
    id: 'first-wash',
    unlockChapter: 1,
    title: 'First Wash — Inks, Directions & Programme Timeline',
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
        <strong>2. Immediate Wash</strong> — arm a solvent and tap any unlocked direction
        (<code>← ↑ ↓ →</code>) to insert that wash at the current playhead turn and watch it sweep
        immediately. Every wash moves pigments by exact integer speeds:
        Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲ <code>3</code> cells in Water.
        Single-direction opening sheets show dotted landing previews to build intuition for the
        <code>1 · 2 · 3</code> ladder; once multiple directions unlock, there is no preview.
      </p>
      <p>
        <strong>3. One-Moment Board &amp; Rewind</strong> — the sheet renders one moment only:
        present spots are <strong>solid</strong>, while past and future drops appear as
        <strong>ghosts</strong> (selectable and draggable). Long-press any cell to inspect its
        pigment composition. Use <code>⏪</code> Prev, <code>⏯</code> Play/Pause, and
        <code>⏩</code> Next (or tap any turn header) to step forward or rewind in exact reverse.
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
        into a concentrated <strong>Deep (×2)</strong> spot marked with a bold double ring and an
        explicit pigment-coloured <code>×2</code> badge. You can stack <strong>different inks</strong>
        on the same cell (never the same ink twice).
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
        <strong>Retime drops or swap washes:</strong> drag any drop pill horizontally across a wash
        gate to move that single drop, drag a wash bar across an adjacent turn column to regroup
        drops relative to that wash, or <strong>drag a wash bar past a neighbour bar</strong> to
        swap their wash order while every drop keeps its turn (tap a wash pill to edit or delete).
      </p>
    `,
  },
  {
    id: 'second-solvent',
    unlockChapter: 4,
    title: 'Second Solvent — Ethanol',
    bodyHtml: `
      <p>
        <strong>Ethanol</strong> rotates the pigment speed order relative to water:
      </p>
      <ul class="guide-list">
        <li>
          <strong>Water:</strong> Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲
          <code>3</code>
        </li>
        <li>
          <strong>Ethanol:</strong> Yellow ▲ <code>1</code> · Blue ● <code>2</code> ·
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
        Rely on your chromatographic intuition, the solvent speed bar, time-reversed rewinding, and
        the programme timeline.
      </p>
    `,
  },
];

export function buildUnlockedShortcutsHtml(highestChapter: number): string {
  const parts: string[] = [];
  parts.push('<kbd>1</kbd>–<kbd>4</kbd> Ink');
  parts.push('<kbd>S</kbd> Select mode');
  parts.push('<kbd>Arrows</kbd> Wash immediately');
  parts.push('<kbd>Space</kbd> Play / Pause');
  parts.push('<kbd>[</kbd>/<kbd>]</kbd> Prev / Next moment');
  if (highestChapter >= 4) {
    parts.push('<kbd>W</kbd>/<kbd>E</kbd> Solvent');
  }
  parts.push('<kbd>Del</kbd> Remove selected drop');
  parts.push('<kbd>Z</kbd> Undo');
  parts.push('<kbd>R</kbd> Reset');
  parts.push('<kbd>H</kbd> Hint');
  return parts.join(' · ');
}
