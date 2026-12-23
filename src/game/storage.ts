import type { BiomeId, SerializedRunState } from './types.ts';

const ACTIVE_RUN_KEY = 'spellkeep:active_run:v1';
const HIGH_SCORES_KEY = 'spellkeep:high_scores:v1';
const SETTINGS_KEY = 'spellkeep:settings:v1';

export interface BiomeHighScore {
  bestWave: number;
  bestScore: number;
  victories: number;
  bestSeed: string;
  updatedAt: number;
}

export type HighScoresMap = Record<BiomeId, BiomeHighScore>;

export interface GameSettings {
  soundMuted: boolean;
  speed: 1 | 2 | 3;
}

const DEFAULT_SETTINGS: GameSettings = {
  soundMuted: false,
  speed: 1,
};

function defaultBiomeScore(): BiomeHighScore {
  return {
    bestWave: 0,
    bestScore: 0,
    victories: 0,
    bestSeed: '',
    updatedAt: 0,
  };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      const testKey = '__spellkeep_test__';
      globalThis.localStorage.setItem(testKey, '1');
      globalThis.localStorage.removeItem(testKey);
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function saveActiveRun(state: SerializedRunState): boolean {
  const storage = getSafeStorage();
  if (!storage) return false;
  try {
    storage.setItem(ACTIVE_RUN_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadActiveRun(): SerializedRunState | null {
  const storage = getSafeStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(ACTIVE_RUN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SerializedRunState;
    if (!parsed || typeof parsed.seed !== 'string' || typeof parsed.biome !== 'string') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearActiveRun(): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.removeItem(ACTIVE_RUN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function loadHighScores(): HighScoresMap {
  const base: HighScoresMap = {
    emerald: defaultBiomeScore(),
    ashen: defaultBiomeScore(),
    frostpeak: defaultBiomeScore(),
  };
  const storage = getSafeStorage();
  if (!storage) return base;
  try {
    const raw = storage.getItem(HIGH_SCORES_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<HighScoresMap>;
    for (const biome of ['emerald', 'ashen', 'frostpeak'] as BiomeId[]) {
      if (parsed[biome]) {
        base[biome] = { ...base[biome], ...parsed[biome] };
      }
    }
    return base;
  } catch {
    return base;
  }
}

export function recordRunScore(
  biome: BiomeId,
  wave: number,
  score: number,
  seed: string,
  wonCampaign: boolean,
): HighScoresMap {
  const scores = loadHighScores();
  const cur = scores[biome];
  const updated: BiomeHighScore = {
    bestWave: Math.max(cur.bestWave, wave),
    bestScore: Math.max(cur.bestScore, score),
    victories: cur.victories + (wonCampaign ? 1 : 0),
    bestSeed: score >= cur.bestScore ? seed : cur.bestSeed,
    updatedAt: Date.now(),
  };
  scores[biome] = updated;

  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(HIGH_SCORES_KEY, JSON.stringify(scores));
    } catch {
      // ignore
    }
  }
  return scores;
}

export function loadSettings(): GameSettings {
  const storage = getSafeStorage();
  if (!storage) return { ...DEFAULT_SETTINGS };
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const speed = parsed.speed === 2 || parsed.speed === 3 ? parsed.speed : 1;
    return {
      soundMuted: Boolean(parsed.soundMuted),
      speed,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Partial<GameSettings>): GameSettings {
  const merged: GameSettings = {
    ...loadSettings(),
    ...settings,
  };
  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(SETTINGS_KEY, JSON.stringify(merged));
    } catch {
      // ignore
    }
  }
  return merged;
}
