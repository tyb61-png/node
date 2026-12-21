import { QMAP } from './questions';
import type { SavedState } from './types';

/* ───────────── 저장소 (항목별 키 · 로드 시 덮어쓰지 않음) ───────────── */
export const STORAGE_KEYS = {
  streakBest: 'streak_best',
  totalPlayed: 'total_played',
  totalCorrect: 'total_correct',
  timeAttackBest: 'timeattack_best',
  unlockedTips: 'unlocked_tips',
} as const;

function getNum(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const n = Number(raw);
    return Number.isFinite(n) ? n : fallback;
  } catch {
    return fallback;
  }
}

function setNum(key: string, value: number): void {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* 저장소를 쓸 수 없는 환경(시크릿 모드 등)에서도 게임은 계속 동작해요. */
  }
}

function getJSON(key: string, fallback: unknown): unknown {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as unknown;
  } catch {
    return fallback;
  }
}

function setJSON(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* 저장소를 쓸 수 없는 환경에서도 게임은 계속 동작해요. */
  }
}

export function loadSavedState(): SavedState {
  const storedTips = getJSON(STORAGE_KEYS.unlockedTips, []);
  const unlocked: Record<string, boolean> = {};
  if (Array.isArray(storedTips)) {
    storedTips.forEach((id) => {
      if (typeof id === 'string' && QMAP[id]) unlocked[id] = true;
    });
  }

  return {
    best: Math.max(0, getNum(STORAGE_KEYS.streakBest, 0)),
    played: Math.max(0, getNum(STORAGE_KEYS.totalPlayed, 0)),
    totalCorrect: Math.max(0, getNum(STORAGE_KEYS.totalCorrect, 0)),
    taBest: Math.max(0, getNum(STORAGE_KEYS.timeAttackBest, 0)),
    unlocked,
  };
}

export function unlockedSize(saved: SavedState): number {
  return Object.keys(saved.unlocked).length;
}

export function saveStreakBest(saved: SavedState): void {
  setNum(STORAGE_KEYS.streakBest, saved.best);
}

export function saveTotalPlayed(saved: SavedState): void {
  setNum(STORAGE_KEYS.totalPlayed, saved.played);
}

export function saveTotalCorrect(saved: SavedState): void {
  setNum(STORAGE_KEYS.totalCorrect, saved.totalCorrect);
}

export function saveTimeAttackBest(saved: SavedState): void {
  setNum(STORAGE_KEYS.timeAttackBest, saved.taBest);
}

export function saveUnlockedTips(saved: SavedState): void {
  setJSON(STORAGE_KEYS.unlockedTips, Object.keys(saved.unlocked));
}
