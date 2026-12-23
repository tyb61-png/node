import { QMAP } from './questions';
import type { MonthlyState, Reaction, SavedState, ThemeId } from './types';

/* ───────────── 저장소 (항목별 키 · 로드 시 덮어쓰지 않음) ─────────────
 * · v1 키(streak_best, total_played, total_correct, timeattack_best, unlocked_tips)는
 *   이름과 형식을 그대로 유지해서 기존 기록이 그대로 이어져요.
 * · v2에서 추가한 값은 모두 'v2_' 접두어 키로 따로 저장해요.
 */
export const STORAGE_KEYS = {
  /* v1 그대로 유지 */
  streakBest: 'streak_best',
  totalPlayed: 'total_played',
  totalCorrect: 'total_correct',
  timeAttackBest: 'timeattack_best',
  unlockedTips: 'unlocked_tips',

  /* v2 신규 */
  piggyBank: 'v2_piggy_bank',
  streakDays: 'v2_streak_days',
  lastActiveDate: 'v2_last_active_date',
  brokenStreak: 'v2_broken_streak',
  credited: 'v2_credited',
  reactions: 'v2_reactions',
  wrongIds: 'v2_wrong_ids',
  clearedWrong: 'v2_cleared_wrong',
  monthly: 'v2_monthly',
  badges: 'v2_badges',
  unlockedThemes: 'v2_unlocked_themes',
  theme: 'v2_theme',
  muted: 'v2_muted',
  issueSolvedDate: 'v2_issue_solved_date',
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

function getStr(key: string, fallback: string): string {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw;
  } catch {
    return fallback;
  }
}

function setStr(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* 저장소를 쓸 수 없는 환경에서도 게임은 계속 동작해요. */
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

function isThemeId(value: unknown): value is ThemeId {
  return value === 'blue' || value === 'mint' || value === 'gold';
}

function isReaction(value: unknown): value is Reaction {
  return value === 'shy' || value === 'know';
}

function readStringArray(key: string): string[] {
  const raw = getJSON(key, []);
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  raw.forEach((v) => {
    if (typeof v === 'string' && out.indexOf(v) === -1) out.push(v);
  });
  return out;
}

function readMonthly(): MonthlyState {
  const raw = getJSON(STORAGE_KEYS.monthly, null);
  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    const month = typeof obj.month === 'string' ? obj.month : '';
    const dates = Array.isArray(obj.attendDates)
      ? obj.attendDates.filter((d): d is string => typeof d === 'string')
      : [];
    const correctCount = typeof obj.correctCount === 'number' && Number.isFinite(obj.correctCount)
      ? Math.max(0, Math.floor(obj.correctCount))
      : 0;
    if (month) return { month, attendDates: dates, correctCount };
  }
  return { month: '', attendDates: [], correctCount: 0 };
}

export function loadSavedState(): SavedState {
  const storedTips = getJSON(STORAGE_KEYS.unlockedTips, []);
  const unlocked: Record<string, boolean> = {};
  if (Array.isArray(storedTips)) {
    storedTips.forEach((id) => {
      if (typeof id === 'string' && QMAP[id]) unlocked[id] = true;
    });
  }

  const credited: Record<string, boolean> = {};
  const creditedRaw = getJSON(STORAGE_KEYS.credited, []);
  if (Array.isArray(creditedRaw)) {
    creditedRaw.forEach((id) => {
      if (typeof id === 'string' && QMAP[id]) credited[id] = true;
    });
  }

  const reactions: Record<string, Reaction> = {};
  const reactionsRaw = getJSON(STORAGE_KEYS.reactions, null);
  if (reactionsRaw && typeof reactionsRaw === 'object') {
    Object.keys(reactionsRaw as Record<string, unknown>).forEach((id) => {
      const v = (reactionsRaw as Record<string, unknown>)[id];
      if (QMAP[id] && isReaction(v)) reactions[id] = v;
    });
  }

  const wrongIds = readStringArray(STORAGE_KEYS.wrongIds).filter((id) => !!QMAP[id]);

  const badges = readStringArray(STORAGE_KEYS.badges);

  const unlockedThemesRaw = readStringArray(STORAGE_KEYS.unlockedThemes);
  const unlockedThemes: ThemeId[] = ['blue'];
  unlockedThemesRaw.forEach((t) => {
    if (isThemeId(t) && unlockedThemes.indexOf(t) === -1) unlockedThemes.push(t);
  });

  const themeRaw = getStr(STORAGE_KEYS.theme, 'blue');
  const theme: ThemeId = isThemeId(themeRaw) && unlockedThemes.indexOf(themeRaw) !== -1 ? themeRaw : 'blue';

  const monthly = readMonthly();
  if (!monthly.month) monthly.month = '';

  return {
    best: Math.max(0, getNum(STORAGE_KEYS.streakBest, 0)),
    played: Math.max(0, getNum(STORAGE_KEYS.totalPlayed, 0)),
    totalCorrect: Math.max(0, getNum(STORAGE_KEYS.totalCorrect, 0)),
    taBest: Math.max(0, getNum(STORAGE_KEYS.timeAttackBest, 0)),
    unlocked,

    piggyBank: Math.max(0, Math.floor(getNum(STORAGE_KEYS.piggyBank, 0))),
    streakDays: Math.max(0, Math.floor(getNum(STORAGE_KEYS.streakDays, 0))),
    lastActiveDate: getStr(STORAGE_KEYS.lastActiveDate, ''),
    pendingBrokenStreak: Math.max(0, Math.floor(getNum(STORAGE_KEYS.brokenStreak, 0))),
    credited,
    reactions,
    wrongIds,
    clearedWrong: Math.max(0, Math.floor(getNum(STORAGE_KEYS.clearedWrong, 0))),
    monthly,
    badges,
    unlockedThemes,
    theme,
    muted: getStr(STORAGE_KEYS.muted, '0') === '1',
    issueSolvedDate: getStr(STORAGE_KEYS.issueSolvedDate, ''),
  };
}

export function unlockedSize(saved: SavedState): number {
  return Object.keys(saved.unlocked).length;
}

/* ───────────── v1 저장 함수 ───────────── */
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

/* ───────────── v2 저장 함수 ───────────── */
export function savePiggyBank(saved: SavedState): void {
  setNum(STORAGE_KEYS.piggyBank, saved.piggyBank);
}

export function saveStreak(saved: SavedState): void {
  setNum(STORAGE_KEYS.streakDays, saved.streakDays);
  setStr(STORAGE_KEYS.lastActiveDate, saved.lastActiveDate);
  setNum(STORAGE_KEYS.brokenStreak, saved.pendingBrokenStreak);
}

export function saveCredited(saved: SavedState): void {
  setJSON(STORAGE_KEYS.credited, Object.keys(saved.credited));
}

export function saveReactions(saved: SavedState): void {
  setJSON(STORAGE_KEYS.reactions, saved.reactions);
}

export function saveWrongIds(saved: SavedState): void {
  setJSON(STORAGE_KEYS.wrongIds, saved.wrongIds);
  setNum(STORAGE_KEYS.clearedWrong, saved.clearedWrong);
}

export function saveMonthly(saved: SavedState): void {
  setJSON(STORAGE_KEYS.monthly, saved.monthly);
}

export function saveBadges(saved: SavedState): void {
  setJSON(STORAGE_KEYS.badges, saved.badges);
}

export function saveThemeState(saved: SavedState): void {
  setJSON(STORAGE_KEYS.unlockedThemes, saved.unlockedThemes);
  setStr(STORAGE_KEYS.theme, saved.theme);
}

export function saveMuted(saved: SavedState): void {
  setStr(STORAGE_KEYS.muted, saved.muted ? '1' : '0');
}

export function saveIssueSolved(saved: SavedState): void {
  setStr(STORAGE_KEYS.issueSolvedDate, saved.issueSolvedDate);
}

/** KST 월이 바뀌었으면 월간 시즌 기록을 새로 시작해요. */
export function ensureMonthly(saved: SavedState, monthKey: string): boolean {
  if (!saved.monthly || saved.monthly.month !== monthKey) {
    saved.monthly = { month: monthKey, attendDates: [], correctCount: 0 };
    saveMonthly(saved);
    return true;
  }
  return false;
}
