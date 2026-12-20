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

export interface SaveState {
  levels: Record<string, LevelProgress>;
  lastLevelId: string;
  soundEnabled: boolean;
  showLetterLabels: boolean;
  freePlayUnlocked: boolean;
  freePlaySpoilersUnlocked: boolean;
  notebook: LabNotebook;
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

export function createDefaultSave(): SaveState {
  return {
    levels: {},
    lastLevelId: '1-1',
    soundEnabled: true,
    showLetterLabels: false,
    freePlayUnlocked: false,
    freePlaySpoilersUnlocked: false,
    notebook: createEmptyNotebook(),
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
