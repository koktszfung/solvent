import { ALL_DIRECTIONS, ALL_INKS, ALL_SOLVENTS, LevelDef } from '../engine/types';
import { ProgramDrop, ProgramState, ProgramWash, createInitialProgram } from '../engine/timeline';

const STORAGE_KEY = 'solvent_save_v1';

export interface LevelProgress {
  completed: boolean;
  bestMoves: number;
}

export interface SavedNote {
  id: string;
  text: string;
  createdAt: number;
}

export interface LabNotebook {
  global: SavedNote[];
  byLevel: Record<string, SavedNote[]>;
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
  notebook: LabNotebook;
  /** Persisted player programmes per level ID so navigating away and back restores work */
  savedPrograms: Record<string, SavedLevelProgram>;
  /** Already-celebrated solved programme signatures per level ID so Finish Playback never retriggers */
  celebratedSignatures: Record<string, string[]>;
}

function createEmptyNotebook(): LabNotebook {
  return { global: [], byLevel: {} };
}

function sanitizeNotes(list: unknown): SavedNote[] {
  if (!Array.isArray(list)) return [];
  const out: SavedNote[] = [];
  for (const item of list) {
    if (
      item &&
      typeof item === 'object' &&
      typeof (item as SavedNote).text === 'string' &&
      (item as SavedNote).text.trim().length > 0
    ) {
      const raw = item as Partial<SavedNote>;
      out.push({
        id: typeof raw.id === 'string' && raw.id ? raw.id : `n-${out.length + 1}`,
        text: raw.text!.trim().slice(0, 80),
        createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      });
    }
  }
  return out;
}

function sanitizeNotebook(raw: unknown): LabNotebook {
  if (!raw || typeof raw !== 'object') return createEmptyNotebook();
  const obj = raw as Partial<LabNotebook>;
  const byLevel: Record<string, SavedNote[]> = {};
  if (obj.byLevel && typeof obj.byLevel === 'object') {
    for (const [levelId, list] of Object.entries(obj.byLevel)) {
      const clean = sanitizeNotes(list);
      if (clean.length > 0) {
        byLevel[levelId] = clean;
      }
    }
  }
  return {
    global: sanitizeNotes(obj.global),
    byLevel,
  };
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
  const seenInkCell = new Set<string>();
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
        const x = Math.floor((d as ProgramDrop).x);
        const y = Math.floor((d as ProgramDrop).y);
        const key = `${(d as ProgramDrop).ink}:${x},${y}`;
        if (seenInkCell.has(key)) continue;
        seenInkCell.add(key);
        drops.push({
          id: Math.floor((d as ProgramDrop).id),
          ink: (d as ProgramDrop).ink,
          x,
          y,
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
    notebook: createEmptyNotebook(),
    savedPrograms: {},
    celebratedSignatures: {},
  };
}

export function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultSave();
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return {
      levels: parsed.levels ?? {},
      lastLevelId: parsed.lastLevelId ?? '1-1',
      soundEnabled: parsed.soundEnabled ?? true,
      showLetterLabels: parsed.showLetterLabels ?? false,
      freePlayUnlocked: parsed.freePlayUnlocked ?? false,
      freePlaySpoilersUnlocked: parsed.freePlaySpoilersUnlocked ?? false,
      notebook: sanitizeNotebook(parsed.notebook),
      savedPrograms: sanitizeSavedPrograms(parsed.savedPrograms),
      celebratedSignatures: sanitizeCelebratedSignatures(parsed.celebratedSignatures),
    };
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

/**
 * Persist a level's current programme & playhead turn so navigating away and back preserves work.
 */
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
 * Restore a previously persisted programme for `level`, validating every drop and wash against
 * the level's bounds, wax cells, and unlocked inks/solvents/directions.
 */
export function loadLevelProgram(
  state: SaveState,
  level: LevelDef
): SavedLevelProgram {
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
  const seenInkCell = new Set<string>();
  for (const d of raw.program.drops) {
    if (!level.inks.includes(d.ink)) continue;
    if (d.x < 0 || d.x >= level.width || d.y < 0 || d.y >= level.height) continue;
    if (waxSet.has(`${d.x},${d.y}`)) continue;
    const key = `${d.ink}:${d.x},${d.y}`;
    if (seenInkCell.has(key)) continue;
    seenInkCell.add(key);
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
  const mappedPlayhead = oldToNewTurn.get(raw.playheadTurn) ?? validWashes.length;

  return {
    program: { drops: validDrops, washes: validWashes, nextId },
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

export function addSavedNote(
  state: SaveState,
  text: string,
  scope: 'global' | 'level',
  levelId: string
): { added: boolean; note?: SavedNote } {
  const clean = text.trim().slice(0, 80);
  if (!clean) return { added: false };

  const targetList =
    scope === 'global'
      ? state.notebook.global
      : (state.notebook.byLevel[levelId] ??= []);

  if (targetList.some((n) => n.text === clean)) {
    return { added: false };
  }

  const note: SavedNote = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    text: clean,
    createdAt: Date.now(),
  };
  targetList.push(note);
  writeSave(state);
  return { added: true, note };
}

export function removeSavedNote(
  state: SaveState,
  noteId: string,
  scope: 'global' | 'level',
  levelId: string
): boolean {
  if (scope === 'global') {
    const before = state.notebook.global.length;
    state.notebook.global = state.notebook.global.filter((n) => n.id !== noteId);
    if (state.notebook.global.length !== before) {
      writeSave(state);
      return true;
    }
    return false;
  }

  const list = state.notebook.byLevel[levelId];
  if (!list) return false;
  const next = list.filter((n) => n.id !== noteId);
  if (next.length === list.length) return false;
  if (next.length === 0) {
    delete state.notebook.byLevel[levelId];
  } else {
    state.notebook.byLevel[levelId] = next;
  }
  writeSave(state);
  return true;
}

export function getVisibleNotesForLevel(
  state: SaveState,
  levelId: string
): Array<{ note: SavedNote; scope: 'global' | 'level' }> {
  const levelNotes = (state.notebook.byLevel[levelId] ?? []).map((note) => ({
    note,
    scope: 'level' as const,
  }));
  const globalNotes = state.notebook.global.map((note) => ({
    note,
    scope: 'global' as const,
  }));
  return [...levelNotes, ...globalNotes];
}
