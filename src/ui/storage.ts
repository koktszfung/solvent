import { ALL_DIRECTIONS, ALL_INKS, ALL_SOLVENTS, LevelDef } from '../engine/types';
import {
  ProgramDrop,
  ProgramState,
  ProgramWash,
  createInitialProgram,
  validateProgram,
} from '../engine/timeline';

export const STORAGE_KEY = 'solvent_save_v4';
export const LEGACY_STORAGE_KEYS = ['solvent_save_v3', 'solvent_save_v2', 'solvent_save_v1'] as const;

export interface LevelProgress {
  completed: boolean;
  bestMoves: number;
}

export interface SavedLevelProgram {
  program: ProgramState;
  playheadTurn: number;
}

export interface SaveState {
  levels: Record<string, LevelProgress>;
  lastLevelId: string;
  soundEnabled: boolean;
  showLetterLabels: boolean;
  freePlayUnlocked: boolean;
  freePlaySpoilersUnlocked: boolean;
  seenTimelineHint: boolean;
  savedPrograms: Record<string, SavedLevelProgram>;
  celebratedSignatures: Record<string, string[]>;
}

function sanitizeRawProgramEntry(raw: unknown): SavedLevelProgram | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Partial<SavedLevelProgram>;
  const rawProg = obj.program as Partial<ProgramState> | undefined;
  if (!rawProg || typeof rawProg !== 'object') return null;

  const washes: ProgramWash[] = [];
  if (Array.isArray(rawProg.washes)) {
    for (const w of rawProg.washes) {
      if (
        w &&
        typeof w === 'object' &&
        typeof (w as ProgramWash).id === 'number' &&
        ALL_SOLVENTS.includes((w as ProgramWash).solvent) &&
        ALL_DIRECTIONS.includes((w as ProgramWash).dir)
      ) {
        washes.push({
          id: Math.floor((w as ProgramWash).id),
          solvent: (w as ProgramWash).solvent,
          dir: (w as ProgramWash).dir,
        });
      }
    }
  }

  const drops: ProgramDrop[] = [];
  const seenIds = new Set<number>();
  if (Array.isArray(rawProg.drops)) {
    for (const d of rawProg.drops) {
      if (
        d &&
        typeof d === 'object' &&
        typeof (d as ProgramDrop).id === 'number' &&
        ALL_INKS.includes((d as ProgramDrop).ink) &&
        typeof (d as ProgramDrop).x === 'number' &&
        typeof (d as ProgramDrop).y === 'number' &&
        typeof (d as ProgramDrop).turn === 'number'
      ) {
        const id = Math.floor((d as ProgramDrop).id);
        if (seenIds.has(id)) continue;
        seenIds.add(id);
        drops.push({
          id,
          ink: (d as ProgramDrop).ink,
          x: Math.floor((d as ProgramDrop).x),
          y: Math.floor((d as ProgramDrop).y),
          turn: Math.max(0, Math.min(washes.length, Math.floor((d as ProgramDrop).turn))),
        });
      }
    }
  }

  if (drops.length === 0 && washes.length === 0) return null;

  let maxId = 0;
  for (const d of drops) if (d.id > maxId) maxId = d.id;
  for (const w of washes) if (w.id > maxId) maxId = w.id;
  const nextId =
    typeof rawProg.nextId === 'number' && rawProg.nextId > maxId
      ? Math.floor(rawProg.nextId)
      : maxId + 1;

  const playheadTurn =
    typeof obj.playheadTurn === 'number'
      ? Math.max(0, Math.min(washes.length, Math.floor(obj.playheadTurn)))
      : washes.length;

  return {
    program: { drops, washes, nextId },
    playheadTurn,
  };
}

function sanitizeSavedPrograms(raw: unknown): Record<string, SavedLevelProgram> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, SavedLevelProgram> = {};
  for (const [levelId, entry] of Object.entries(raw as Record<string, unknown>)) {
    const clean = sanitizeRawProgramEntry(entry);
    if (clean) out[levelId] = clean;
  }
  return out;
}

function sanitizeCelebratedSignatures(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== 'object') return {};
  const out: Record<string, string[]> = {};
  for (const [levelId, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const clean = list.filter((s): s is string => typeof s === 'string' && s.length > 0).slice(-24);
    if (clean.length > 0) out[levelId] = clean;
  }
  return out;
}

export function createDefaultSave(): SaveState {
  return {
    levels: {},
    lastLevelId: '1-1',
    soundEnabled: true,
    showLetterLabels: false,
    freePlayUnlocked: false,
    freePlaySpoilersUnlocked: false,
    seenTimelineHint: false,
    savedPrograms: {},
    celebratedSignatures: {},
  };
}

export function parseSaveJson(raw: string | null): SaveState {
  if (!raw) return createDefaultSave();
  try {
    const parsed = JSON.parse(raw) as Partial<SaveState> & { notebook?: unknown };
    if (!parsed || typeof parsed !== 'object') return createDefaultSave();
    return {
      levels: parsed.levels && typeof parsed.levels === 'object' ? parsed.levels : {},
      lastLevelId: typeof parsed.lastLevelId === 'string' ? parsed.lastLevelId : '1-1',
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      showLetterLabels:
        typeof parsed.showLetterLabels === 'boolean' ? parsed.showLetterLabels : false,
      freePlayUnlocked:
        typeof parsed.freePlayUnlocked === 'boolean' ? parsed.freePlayUnlocked : false,
      freePlaySpoilersUnlocked:
        typeof parsed.freePlaySpoilersUnlocked === 'boolean'
          ? parsed.freePlaySpoilersUnlocked
          : false,
      seenTimelineHint:
        typeof parsed.seenTimelineHint === 'boolean' ? parsed.seenTimelineHint : false,
      savedPrograms: sanitizeSavedPrograms(parsed.savedPrograms),
      celebratedSignatures: sanitizeCelebratedSignatures(parsed.celebratedSignatures),
    };
  } catch {
    return createDefaultSave();
  }
}

/**
 * Migrate ONLY sound and letter-label preferences from a previous campaign save.
 * Completions, best moves, saved programmes, chapter/free-play unlocks, celebrated signatures,
 * and last level NEVER carry over across campaign versions.
 */
export function migrateLegacySaveSettings(legacyRaw: string | null): SaveState {
  const fresh = createDefaultSave();
  if (!legacyRaw) return fresh;
  try {
    const parsed = JSON.parse(legacyRaw) as Partial<SaveState>;
    if (!parsed || typeof parsed !== 'object') return fresh;
    if (typeof parsed.soundEnabled === 'boolean') {
      fresh.soundEnabled = parsed.soundEnabled;
    }
    if (typeof parsed.showLetterLabels === 'boolean') {
      fresh.showLetterLabels = parsed.showLetterLabels;
    }
  } catch {
    // Ignore malformed legacy save
  }
  return fresh;
}

export function loadSaveFromStorage(storage: Pick<Storage, 'getItem' | 'setItem'>): SaveState {
  try {
    const currentRaw = storage.getItem(STORAGE_KEY);
    if (currentRaw !== null) {
      return parseSaveJson(currentRaw);
    }

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = storage.getItem(legacyKey);
      if (legacyRaw !== null) {
        const migrated = migrateLegacySaveSettings(legacyRaw);
        try {
          storage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        } catch {
          // Ignore write failures
        }
        return migrated;
      }
    }

    return createDefaultSave();
  } catch {
    return createDefaultSave();
  }
}

export function loadSave(): SaveState {
  try {
    return loadSaveFromStorage(localStorage);
  } catch {
    return createDefaultSave();
  }
}

export function writeSave(state: SaveState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / private mode failures gracefully
  }
}

/**
 * Reset all campaign progress (completions, best moves, saved sheets, chapter/Free Play
 * unlocks, celebrated signatures, and last level -> 1-1) while keeping user preferences
 * (soundEnabled and showLetterLabels).
 */
export function resetCampaignProgress(state: SaveState): void {
  state.levels = {};
  state.lastLevelId = '1-1';
  state.freePlayUnlocked = false;
  state.freePlaySpoilersUnlocked = false;
  state.seenTimelineHint = false;
  state.savedPrograms = {};
  state.celebratedSignatures = {};
  writeSave(state);
}

export function recordCompletion(
  state: SaveState,
  levelId: string,
  moves: number
): { isFirstClear: boolean; isNewBest: boolean } {
  const prev = state.levels[levelId];
  const isFirstClear = !prev?.completed;
  const isNewBest = !prev || moves < prev.bestMoves;
  state.levels[levelId] = {
    completed: true,
    bestMoves: prev ? Math.min(prev.bestMoves, moves) : moves,
  };
  writeSave(state);
  return { isFirstClear, isNewBest };
}

export function saveLevelProgram(
  state: SaveState,
  levelId: string,
  program: ProgramState,
  playheadTurn: number
): void {
  if (program.drops.length === 0 && program.washes.length === 0) {
    if (levelId in state.savedPrograms) {
      delete state.savedPrograms[levelId];
      writeSave(state);
    }
    return;
  }

  state.savedPrograms[levelId] = {
    program: {
      drops: program.drops.map((d) => ({ ...d })),
      washes: program.washes.map((w) => ({ ...w })),
      nextId: program.nextId,
    },
    playheadTurn: Math.max(0, Math.min(program.washes.length, Math.round(playheadTurn))),
  };
  writeSave(state);
}

/**
 * Restore a previously persisted programme for `level`, validating bounds, unlocked tools,
 * and merged-duplicate legality (no wax, no exact duplicate in the same turn).
 */
export function loadLevelProgram(state: SaveState, level: LevelDef): SavedLevelProgram {
  const raw = state.savedPrograms[level.id];
  if (!raw) {
    return { program: createInitialProgram(), playheadTurn: 0 };
  }

  const waxSet = new Set(level.wax.map(([wx, wy]) => `${wx},${wy}`));
  const validWashes: ProgramWash[] = [];
  const oldToNewTurn = new Map<number, number>();
  let newWashIdx = 0;
  for (let i = 0; i < raw.program.washes.length; i++) {
    oldToNewTurn.set(i, newWashIdx);
    const w = raw.program.washes[i];
    if (level.solvents.includes(w.solvent) && level.directions.includes(w.dir)) {
      validWashes.push({ ...w });
      newWashIdx++;
    }
  }
  oldToNewTurn.set(raw.program.washes.length, newWashIdx);

  const validDrops: ProgramDrop[] = [];
  for (const d of raw.program.drops) {
    if (!level.inks.includes(d.ink)) continue;
    if (d.x < 0 || d.x >= level.width || d.y < 0 || d.y >= level.height) continue;
    if (waxSet.has(`${d.x},${d.y}`)) continue;
    const mappedTurn = oldToNewTurn.get(d.turn) ?? validWashes.length;
    validDrops.push({
      ...d,
      turn: Math.max(0, Math.min(validWashes.length, mappedTurn)),
    });
  }

  let maxId = 0;
  for (const d of validDrops) if (d.id > maxId) maxId = d.id;
  for (const w of validWashes) if (w.id > maxId) maxId = w.id;
  const nextId = Math.max(raw.program.nextId, maxId + 1);
  const candidate: ProgramState = { drops: validDrops, washes: validWashes, nextId };

  if (!validateProgram(level, candidate).valid) {
    return { program: createInitialProgram(), playheadTurn: 0 };
  }

  const mappedPlayhead = oldToNewTurn.get(raw.playheadTurn) ?? validWashes.length;
  return {
    program: candidate,
    playheadTurn: Math.max(0, Math.min(validWashes.length, mappedPlayhead)),
  };
}

export function hasCelebratedSignature(
  state: SaveState,
  levelId: string,
  signature: string
): boolean {
  const list = state.celebratedSignatures[levelId];
  return Array.isArray(list) && list.includes(signature);
}

export function markSignatureCelebrated(
  state: SaveState,
  levelId: string,
  signature: string
): void {
  const list = (state.celebratedSignatures[levelId] ??= []);
  if (!list.includes(signature)) {
    list.push(signature);
    if (list.length > 24) list.shift();
    writeSave(state);
  }
}
