const STORAGE_KEY = 'solvent_save_v1';

export interface LevelProgress {
  completed: boolean;
  bestMoves: number;
}

export interface SaveState {
  levels: Record<string, LevelProgress>;
  lastLevelId: string;
  soundEnabled: boolean;
  showLetterLabels: boolean;
  freePlayUnlocked: boolean;
}

const DEFAULT_SAVE: SaveState = {
  levels: {},
  lastLevelId: '1-1',
  soundEnabled: true,
  showLetterLabels: false,
  freePlayUnlocked: false,
};

export function loadSave(): SaveState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SAVE, levels: {} };
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return {
      levels: parsed.levels ?? {},
      lastLevelId: parsed.lastLevelId ?? '1-1',
      soundEnabled: parsed.soundEnabled ?? true,
      showLetterLabels: parsed.showLetterLabels ?? false,
      freePlayUnlocked: parsed.freePlayUnlocked ?? false,
    };
  } catch {
    return { ...DEFAULT_SAVE, levels: {} };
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
