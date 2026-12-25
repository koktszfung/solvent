import { CAMPAIGN_LEVELS } from '../levels/campaign';
import { LevelDef } from '../engine/types';
import { SaveState } from './storage';

export interface GuideMechanism {
  id: string;
  unlockChapter: number;
  title: string;
  bodyHtml: string;
}

export const TOTAL_CHAPTERS = 7;

const ROMAN_CHAPTERS = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

export function getChapterLevels(chapter: number): LevelDef[] {
  return CAMPAIGN_LEVELS.filter((l) => l.chapter === chapter);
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
 * Progress-gated Field Guide entries (Chapters 1–7) for cap-at-3 stacking chromatography.
 */
export const GUIDE_MECHANISMS: readonly GuideMechanism[] = [
  {
    id: 'first-wash',
    unlockChapter: 1,
    title: 'First Wash — Inks, Color Tiles & Pips',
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
        Every stained cell fills completely with the exact mixture colour of its pigments, with
        shaped pips inside (<strong>Blue ●</strong>, <strong>Pink ◆</strong>,
        <strong>Yellow ▲</strong> — or <code>B</code>, <code>P</code>, <code>Y</code> in Letters
        mode). Dashed outlines show missing target pips; a thin cream <code>×</code> marks an
        extra or wrong pigment on a target. Fixed corner markers identify each bottle's origin
        (Green TL, Purple TR, Orange BL, Black BR).
      </p>
      <p>
        <strong>2. Wash</strong> — tap an unlocked direction (<code>← ↑ ↓ →</code>) to sweep Water
        across the sheet: Blue ● moves <code>1</code> cell, Pink ◆ moves <code>2</code>, Yellow ▲
        moves <code>3</code>. Pigments travel independently and pass freely through other cells.
        Preview trails appear on the first two sheets only.
      </p>
      <p>
        <strong>3. Inspect &amp; Rewind</strong> — with no bottle armed, tap any pigment or drop to
        select its timeline row, or long-press a cell to inspect its composition. Use
        <code>⏪</code> Prev, <code>⏯</code> Play/Pause, <code>⏩</code> Next, or tap any turn
        header to step forward or rewind in exact reverse.
      </p>
    `,
  },
  {
    id: 'confluence',
    unlockChapter: 2,
    title: 'Confluence — Stacking & Two Axes',
    bodyHtml: `
      <p>
        Dropping onto existing pigment or stacking different bottles on the same cell is legal
        (only repeating the exact same bottle in the same cell on the same turn is disallowed).
        When matching pigments share a cell, their pips stack side-by-side and the cell colour
        shifts proportionally toward their weighted mixture.
      </p>
      <p>
        Perpendicular washes separate pigments along both axes independently — read horizontal and
        vertical travel one wash at a time.
      </p>
    `,
  },
  {
    id: 'timing',
    unlockChapter: 3,
    title: 'Timing — Late Drops & Programme Timeline',
    bodyHtml: `
      <p>
        A drop placed <em>after</em> a wash misses that separation completely, letting early and
        late pigments rendezvous on the same cell — and a sheet may even end with a trailing drop
        after the final wash.
      </p>
      <p>
        In the timeline, drag any drop pill across a wash bar to retime it, drag a wash bar across
        an adjacent turn to regroup drops, or drag a wash bar past a neighbour to swap wash order.
      </p>
    `,
  },
  {
    id: 'second-solvent',
    unlockChapter: 4,
    title: 'Second Solvent — Ethanol',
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
    id: 'wax',
    unlockChapter: 5,
    title: 'Wax — Hydrophobic Barriers',
    bodyHtml: `
      <p>
        Matte gold wax tiles are sealed barriers on the paper — ink cannot be dropped on wax, and
        moving pigments cannot enter or cross it. Any pigment that meets wax or the paper edge
        stops dead on the last open cell immediately before it.
      </p>
    `,
  },
  {
    id: 'overflow',
    unlockChapter: 6,
    title: 'Overflow — Three-Layer Limit',
    bodyHtml: `
      <p>
        Paper holds at most <strong>three layers</strong> of each primary pigment per cell
        (<code>0–3</code> Blue, <code>0–3</code> Pink, <code>0–3</code> Yellow).
      </p>
      <p>
        Whenever a fourth layer of the <strong>same colour</strong> arrives on a cell — piled up
        against wax, stacked by a late drop, or caught at the edge — the excess merges cleanly into
        <strong>three</strong>. Use deliberate overflow to shed a surplus fourth pigment while
        keeping its companion pigment elsewhere.
      </p>
    `,
  },
  {
    id: 'synthesis',
    unlockChapter: 7,
    title: 'Synthesis — Full Mastery',
    bodyHtml: `
      <p>
        The closing sheets combine every technique in SOLVENT: compound inks, two-axis geometry,
        stacking, late timing, Water and Ethanol, wax barriers, and the three-layer overflow limit.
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
  if (highestChapter >= 4) {
    parts.push('<kbd>W</kbd>/<kbd>E</kbd> Solvent');
  }
  parts.push('<kbd>Del</kbd> Remove selected drop');
  parts.push('<kbd>Z</kbd> Undo');
  parts.push('<kbd>R</kbd> Reset');
  parts.push('<kbd>H</kbd> Hint');
  return parts.join(' · ');
}
