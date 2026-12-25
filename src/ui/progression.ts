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
  return CAMPAIGN_LEVELS.filter((l) => l.chapter === chapter);
}

/**
 * Number of levels required in `chapter` to unlock `chapter + 1`.
 * Uses a two-thirds substantial-mastery threshold (3/4, 4/5, 2/3)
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

export function isChapterNameRevealed(save: SaveState, chapter: number): boolean {
  if (chapter <= 1) return true;
  if (save.freePlaySpoilersUnlocked) return true;
  return isChapterNaturallyUnlocked(save, chapter);
}

export function isLevelNameRevealed(save: SaveState, level: LevelDef): boolean {
  if (isChapterNameRevealed(save, level.chapter)) return true;
  return Boolean(save.levels[level.id]?.completed);
}

export function getGuideUnlockedChapter(save: SaveState): number {
  if (save.freePlaySpoilersUnlocked) return TOTAL_CHAPTERS;
  return getNaturalHighestUnlockedChapter(save);
}

export function getNeutralChapterName(chapter: number): string {
  const roman = ROMAN_CHAPTERS[chapter] ?? String(chapter);
  return `Part ${roman}`;
}

export function isLevelUnlocked(save: SaveState, level: LevelDef): boolean {
  return isChapterUnlocked(save, level.chapter);
}

export function isCampaignComplete(save: SaveState): boolean {
  return CAMPAIGN_LEVELS.every((l) => Boolean(save.levels[l.id]?.completed));
}

export function getTotalSolvedCount(save: SaveState): number {
  return CAMPAIGN_LEVELS.filter((l) => Boolean(save.levels[l.id]?.completed)).length;
}

/**
 * Progress-gated Field Guide entries (Chapters 1–6) for merged-duplicate chromatography.
 * - Ch.1 teaches fixed triangle vertices and that dropping onto existing pigment is legal
 *   (without explaining duplicate destruction).
 * - Ch.5 (Tidepool) teaches merging duplicates.
 * - Ch.6 (Final Proof) introduces printed pigment where it first appears.
 */
export const GUIDE_MECHANISMS: readonly GuideMechanism[] = [
  {
    id: 'first-wash',
    unlockChapter: 1,
    title: 'First Wash — Inks, Triangle Vertices & Wash',
    bodyHtml: `
      <p>
        <strong>1. Dot Ink</strong> — tap a bottle to arm it (one-shot), then tap a cell — or
        drag any bottle directly onto the paper. Each bottle holds a fixed mixture of primary
        pigments:
      </p>
      <ul class="guide-list">
        <li><strong>Black</strong> = Blue ● + Pink ◆ + Yellow ▲</li>
        <li><strong>Green</strong> = Blue ● + Yellow ▲</li>
        <li><strong>Purple</strong> = Blue ● + Pink ◆</li>
        <li><strong>Orange</strong> = Pink ◆ + Yellow ▲</li>
      </ul>
      <p>
        Every cell arranges pigments on three fixed triangle vertices: <strong>Blue ●</strong> at
        top centre, <strong>Pink ◆</strong> at bottom left, and <strong>Yellow ▲</strong> at bottom
        right (or <code>B</code>, <code>P</code>, <code>Y</code> at the same three vertices in
        Letters mode). A fresh drop this turn appears as a single ink disc with cream glyphs;
        washed pigments rest directly on the paper at their vertices. Dropping onto existing pigment
        is legal, and different bottles may share a cell on the same turn — only repeating the
        exact same bottle in the same cell on the same turn is disallowed.
      </p>
      <p>
        <strong>2. Wash</strong> — tap an unlocked direction (<code>← ↑ ↓ →</code>) to sweep Water
        across the sheet: Blue ● moves <code>1</code> cell, Pink ◆ moves <code>2</code>, Yellow ▲
        moves <code>3</code>. Pigments travel independently and pass freely through other cells.
        Preview trails appear on the first two sheets only.
      </p>
      <p>
        <strong>3. Inspect &amp; Rewind</strong> — with no bottle armed, tap any pigment or drop to
        select its timeline row, or long-press a cell to inspect its contents. Use
        <code>⏪</code> Prev, <code>⏯</code> Play/Pause, <code>⏩</code> Next, or tap any turn
        header to step forward or rewind in exact reverse.
      </p>
    `,
  },
  {
    id: 'crosswind',
    unlockChapter: 2,
    title: 'Crosswind — Two Axes & Timing',
    bodyHtml: `
      <p>
        Perpendicular washes separate pigments along both axes independently — read horizontal and
        vertical travel one wash at a time.
      </p>
      <p>
        A drop placed <em>after</em> a wash misses that separation completely, and a programme may
        even end with a trailing drop after the final wash. In the timeline, drag any drop pill
        across a wash bar to retime it, drag a wash bar across an adjacent turn to regroup drops,
        or drag a wash bar past a neighbour to swap wash order.
      </p>
    `,
  },
  {
    id: 'tincture',
    unlockChapter: 3,
    title: 'Tincture — Ethanol',
    bodyHtml: `
      <p>
        <strong>Ethanol</strong> rotates pigment travel speeds relative to Water:
      </p>
      <ul class="guide-list">
        <li>
          <strong>Water:</strong> Blue ● <code>1</code> · Pink ◆ <code>2</code> · Yellow ▲
          <code>3</code>
        </li>
        <li>
          <strong>Ethanol:</strong> Yellow ▲ <code>1</code> · Blue ● <code>2</code> · Pink ◆
          <code>3</code>
        </li>
      </ul>
    `,
  },
  {
    id: 'breakwater',
    unlockChapter: 4,
    title: 'Breakwater — Wax Barriers',
    bodyHtml: `
      <p>
        Matte gold wax tiles are sealed barriers on the paper — ink cannot be dropped on wax, and
        moving pigments cannot enter or cross it. Any pigment that meets wax or the paper edge
        stops on the last open cell immediately before it.
      </p>
    `,
  },
  {
    id: 'tidepool',
    unlockChapter: 5,
    title: 'Tidepool — Merging Duplicates',
    bodyHtml: `
      <p>
        Each cell holds a set of at most one Blue, one Pink, and one Yellow — never counts or
        stacks. During a wash, pigments pass cleanly through occupied cells and through one another.
      </p>
      <p>
        Whenever two pigments of the <strong>same colour</strong> coincide — landing on the same
        cell against wax, at the paper edge, or in open paper, or when a bottle is dropped onto
        colour already there — they <strong>merge into one</strong>. Use deliberate merges to
        eliminate surplus duplicates.
      </p>
    `,
  },
  {
    id: 'final-proof',
    unlockChapter: 6,
    title: 'Final Proof — Printed Pigment & Synthesis',
    bodyHtml: `
      <p>
        Some sheets open with <strong>printed pigments</strong> already resting on the paper. They
        wash just like any other pigment — you can even run a wash before placing your first drop,
        or drop a bottle straight onto printed colour so matching pigments merge.
      </p>
      <p>
        The closing sheets bring everything together: compound inks, multi-axis timing, Water and
        Ethanol, wax barriers, duplicate merging, and printed traces.
      </p>
    `,
  },
];

export function buildUnlockedShortcutsHtml(highestChapter: number): string {
  const parts: string[] = [];
  parts.push('<kbd>1</kbd>–<kbd>4</kbd> Arm bottle (one-shot)');
  parts.push('<kbd>S</kbd> / <kbd>Esc</kbd> Disarm');
  parts.push('<kbd>Arrows</kbd> Wash immediately');
  parts.push('<kbd>Space</kbd> Play / Pause');
  parts.push('<kbd>[</kbd>/<kbd>]</kbd> Prev / Next moment');
  if (highestChapter >= 3) {
    parts.push('<kbd>W</kbd>/<kbd>E</kbd> Solvent');
  }
  parts.push('<kbd>Del</kbd> Remove selected drop');
  parts.push('<kbd>Z</kbd> Undo');
  parts.push('<kbd>R</kbd> Reset');
  parts.push('<kbd>H</kbd> Hint');
  return parts.join(' · ');
}
