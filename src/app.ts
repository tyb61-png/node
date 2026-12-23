import {
  ALL_IDS,
  CATEGORIES,
  CATEGORY_MAP,
  PACK_SIZE,
  QMAP,
  QUESTIONS,
  QUESTIONS_BY_CAT,
  REVIEW_SIZE,
  TIME_LIMIT,
  dailyQuestionIds,
  monthlyIssueQuestion,
} from './questions';
import {
  ensureMonthly,
  loadSavedState,
  saveBadges,
  saveCredited,
  saveIssueSolved,
  saveMonthly,
  saveMuted,
  savePiggyBank,
  saveReactions,
  saveStreak,
  saveStreakBest,
  saveThemeState,
  saveTimeAttackBest,
  saveTotalCorrect,
  saveTotalPlayed,
  saveUnlockedTips,
  saveWrongIds,
  unlockedSize,
} from './storage';
import { createRewardAdController } from './reward-ad';
import { haptic, playSound, setSoundMuted } from './sound';
import type {
  CategoryDef,
  CategoryId,
  Choice,
  FeedbackKind,
  Grade,
  MonthlyState,
  Question,
  Reaction,
  SavedState,
  Session,
  SessionMode,
  TabId,
  ThemeId,
  TipsSubTab,
} from './types';

interface RenderOptions {
  animate?: boolean;
}

type AdPurpose = 'revive' | 'streak';

interface MockAdState {
  total: number;
  start: number;
  timerId: number | null;
  purpose: AdPurpose;
}

interface AppState {
  tab: TabId;
  todayMode: 'daily' | 'issue';
  sessions: {
    today: Session | null;
    issue: Session | null;
    packs: Session | null;
    infinite: Session | null;
  };
  tipsSub: TipsSubTab;
  tipFilter: CategoryId | 'all';
  ad: MockAdState | null;
  toastTimer: number | null;
}

interface StreakTier {
  days: number;
  mult: number;
  label: string;
}

interface SeasonMission {
  id: string;
  title: string;
  badgeName: string;
  desc: string;
  target: number;
  current: (m: MonthlyState) => number;
}

interface BadgeDef {
  id: string;
  emoji: string;
  name: string;
  desc: string;
  check: (s: SavedState) => boolean;
}

interface BadgeView {
  emoji: string;
  name: string;
  desc: string;
}

interface ThemeDef {
  id: ThemeId;
  name: string;
  desc: string;
  condText: string;
  check: (s: SavedState, seasonDone: number) => boolean;
}

const MOCK_AD_TOTAL_MS = 3000;
const INFINITE_GRADE_SCALE = 12;

/** 연속 출석 일수별 저금통 적립 배율 */
const STREAK_TIERS: StreakTier[] = [
  { days: 1, mult: 1.0, label: '1일' },
  { days: 3, mult: 1.2, label: '3일' },
  { days: 7, mult: 1.5, label: '7일' },
  { days: 14, mult: 2.0, label: '14일+' },
];

/** KST 월간 시즌 미션 3종 (매달 자동 리셋) */
const SEASON_MISSIONS: SeasonMission[] = [
  { id: 'att3', title: '이번 달 3일 출석', badgeName: '3일 출석', desc: '오늘의 퀴즈로 이번 달 3일 출석하기', target: 3, current: (m) => m.attendDates.length },
  { id: 'att10', title: '이번 달 10일 출석', badgeName: '10일 출석', desc: '오늘의 퀴즈로 이번 달 10일 출석하기', target: 10, current: (m) => m.attendDates.length },
  { id: 'correct20', title: '이번 달 20문제 정답', badgeName: '20문제 정답', desc: '이번 달에 20문제 맞히기', target: 20, current: (m) => m.correctCount },
];

/** 평생 배지 */
const LIFETIME_BADGES: BadgeDef[] = [
  { id: 'first-day', emoji: '🎉', name: '첫 출석 도장', desc: '오늘의 퀴즈를 처음 끝까지 풀었어요', check: (s) => s.lastActiveDate !== '' },
  { id: 'streak-3', emoji: '🔥', name: '작심삼일 돌파', desc: '3일 연속 출석했어요', check: (s) => (s.pendingBrokenStreak > 0 ? 0 : s.streakDays) >= 3 },
  { id: 'streak-7', emoji: '⚡', name: '일주일 개근', desc: '7일 연속 출석했어요', check: (s) => (s.pendingBrokenStreak > 0 ? 0 : s.streakDays) >= 7 },
  { id: 'piggy-100k', emoji: '🐷', name: '저금통 10만원', desc: '저금통에 10만원을 모았어요', check: (s) => s.piggyBank >= 100000 },
  { id: 'piggy-500k', emoji: '💰', name: '저금통 50만원', desc: '저금통에 50만원을 모았어요', check: (s) => s.piggyBank >= 500000 },
  { id: 'review-clear', emoji: '📕', name: '오답 정복', desc: '오답 노트에서 문제를 맞혀 지웠어요', check: (s) => s.clearedWrong >= 1 },
  { id: 'collector-30', emoji: '📚', name: '절약 팁 30개 수집', desc: '절약 팁 도감을 30개 채웠어요', check: (s) => Object.keys(s.unlocked).length >= 30 },
  { id: 'collector-all', emoji: '🏆', name: '절약 도감 완성', desc: '모든 절약 팁을 모았어요', check: (s) => Object.keys(s.unlocked).length >= QUESTIONS.length },
];

/** 해금형 컬러 테마 3종 */
const THEME_DEFS: ThemeDef[] = [
  { id: 'blue', name: '기본 블루', desc: '토스 감성 기본 컬러', condText: '기본 제공', check: () => true },
  {
    id: 'mint',
    name: '민트 절약러',
    desc: '시원한 민트 컬러로 절약 감각 UP',
    condText: '문제 3개 맞히기 또는 3일 연속 출석',
    check: (s) => s.totalCorrect >= 3 || (s.pendingBrokenStreak > 0 ? 0 : s.streakDays) >= 3,
  },
  {
    id: 'gold',
    name: '골드 절약왕',
    desc: '저금통을 빛내는 골드 컬러',
    condText: '7일 연속 출석 또는 이번 달 시즌 미션 2개 달성',
    check: (s, seasonDone) => (s.pendingBrokenStreak > 0 ? 0 : s.streakDays) >= 7 || seasonDone >= 2,
  },
];

/* ───────────── 작은 유틸 ───────────── */
function byId<T extends Element>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} 요소를 찾을 수 없어요.`);
  return el as unknown as T;
}

function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = arr[i];
    arr[i] = arr[j];
    arr[j] = t;
  }
  return arr;
}

function pad2(n: number): string {
  return ('0' + n).slice(-2);
}

/** KST 기준 현재 시각(UTC 메서드로 읽어요) */
function kstNow(): Date {
  return new Date(Date.now() + 9 * 3600 * 1000);
}

function kstDateString(): string {
  const d = kstNow();
  return '' + d.getUTCFullYear() + pad2(d.getUTCMonth() + 1) + pad2(d.getUTCDate());
}

/** KST 날짜를 YYYY-MM-DD로 (offsetDays: 어제=-1 등) */
function kstDashDate(offsetDays = 0): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000 + offsetDays * 86400000);
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
}

function kstMonthKey(): string {
  const d = kstNow();
  return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1);
}

function kstMonthNumber(): number {
  return kstNow().getUTCMonth() + 1;
}

function daysLeftInMonth(): number {
  const d = kstNow();
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.max(0, last - d.getUTCDate());
}

function streakMultiplier(days: number): number {
  let m = 1.0;
  STREAK_TIERS.forEach((t) => {
    if (days >= t.days) m = t.mult;
  });
  return m;
}

function comboText(streak: number): string {
  if (streak === 3) return '3연속! 🔥';
  if (streak === 5) return '5연속! ⚡';
  if (streak === 7) return '7연속! 👑';
  if (streak >= 10 && streak % 5 === 0) return streak + '연속! 🚀';
  return '';
}

function rateFlavor(rate: number): string {
  if (rate < 35) return '의외의 함정!';
  if (rate < 55) return '은근히 헷갈려요';
  if (rate < 75) return '알아 두면 든든!';
  return '다들 아는 기본기';
}

function won(n: number): string {
  return '₩' + Math.round(n).toLocaleString('ko-KR');
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function scenarioKind(label: string): 'chat' | 'receipt' | 'bill' | 'doc' {
  if (label.indexOf('카톡') !== -1) return 'chat';
  if (label.indexOf('영수증') !== -1) return 'receipt';
  if (label.indexOf('고지서') !== -1 || label.indexOf('청구서') !== -1) return 'bill';
  return 'doc';
}

function isCategoryId(v: string): v is CategoryId {
  return v === 'tax' || v === 'telecom' || v === 'finance' || v === 'welfare' || v === 'housing' || v === 'frugal';
}

function estimatedTopPercent(ratio: number): number {
  const pct = Math.max(0, Math.min(1, ratio));
  return Math.max(5, Math.min(95, Math.round(100 - 92 * Math.pow(pct, 0.9))));
}

function badgeView(id: string): BadgeView | null {
  const life = LIFETIME_BADGES.find((b) => b.id === id);
  if (life) return { emoji: life.emoji, name: life.name, desc: life.desc };
  const parts = id.split(':');
  if (parts.length === 2) {
    const m = SEASON_MISSIONS.find((x) => x.id === parts[1]);
    if (m) {
      const monthNo = Number(parts[0].split('-')[1]);
      return { emoji: '🗓️', name: monthNo + '월 ' + m.badgeName + ' 배지', desc: m.desc + ' (한정 배지)' };
    }
  }
  return null;
}

export function startApp(): void {
  /* ───────────── DOM 참조 ───────────── */
  const ui = {
    streakBadge: byId<HTMLDivElement>('streakBadge'),
    streakNum: byId<HTMLElement>('streakNum'),
    btnMute: byId<HTMLButtonElement>('btnMute'),
    muteIcon: byId<SVGUseElement>('muteIcon'),
    tabToday: byId<HTMLButtonElement>('tab-today'),
    tabPacks: byId<HTMLButtonElement>('tab-packs'),
    tabInfinite: byId<HTMLButtonElement>('tab-infinite'),
    tabTips: byId<HTMLButtonElement>('tab-tips'),

    todayHome: byId<HTMLElement>('todayHome'),
    issueCard: byId<HTMLElement>('issueCard'),
    issueMeta: byId<HTMLElement>('issueMeta'),
    issueTitle: byId<HTMLElement>('issueTitle'),
    issueDesc: byId<HTMLElement>('issueDesc'),
    issueDone: byId<HTMLElement>('issueDone'),
    btnIssue: byId<HTMLButtonElement>('btnIssue'),
    piggyAmount: byId<HTMLElement>('piggyAmount'),
    streakLine: byId<HTMLElement>('streakLine'),
    multChip: byId<HTMLElement>('multChip'),
    tierRow: byId<HTMLDivElement>('tierRow'),
    checkinNote: byId<HTMLElement>('checkinNote'),
    streakRepair: byId<HTMLElement>('streakRepair'),
    streakRepairText: byId<HTMLElement>('streakRepairText'),
    btnStreakRepair: byId<HTMLButtonElement>('btnStreakRepair'),
    btnWrongNote: byId<HTMLButtonElement>('btnWrongNote'),
    wrongNoteCount: byId<HTMLElement>('wrongNoteCount'),

    packsView: byId<HTMLElement>('packsView'),
    packGrid: byId<HTMLDivElement>('packGrid'),
    reviewCount: byId<HTMLElement>('reviewCount'),
    btnReviewStart: byId<HTMLButtonElement>('btnReviewStart'),

    quizView: byId<HTMLElement>('quizView'),
    modeLabel: byId<HTMLElement>('modeLabel'),
    qCounter: byId<HTMLElement>('qCounter'),
    progressDots: byId<HTMLDivElement>('progressDots'),
    btnPackExit: byId<HTMLButtonElement>('btnPackExit'),
    timerWrap: byId<HTMLDivElement>('timerWrap'),
    timerNum: byId<HTMLElement>('timerNum'),
    timerFill: byId<HTMLDivElement>('timerFill'),
    qCat: byId<HTMLElement>('qCat'),
    qNum: byId<HTMLElement>('qNum'),
    scenarioCard: byId<HTMLDivElement>('scenarioCard'),
    scenarioLabel: byId<HTMLElement>('scenarioLabel'),
    scenarioMeta: byId<HTMLElement>('scenarioMeta'),
    scenarioText: byId<HTMLElement>('scenarioText'),
    qText: byId<HTMLHeadingElement>('qText'),
    oxBtnO: byId<HTMLButtonElement>('oxBtnO'),
    oxBtnX: byId<HTMLButtonElement>('oxBtnX'),
    feedback: byId<HTMLElement>('feedback'),

    resultView: byId<HTMLElement>('resultView'),
    resultKicker: byId<HTMLElement>('resultKicker'),
    heroScore: byId<HTMLElement>('heroScore'),
    heroSub: byId<HTMLElement>('heroSub'),
    heroGrade: byId<HTMLElement>('heroGrade'),
    gradeDesc: byId<HTMLElement>('gradeDesc'),
    shareGrade: byId<HTMLElement>('shareGrade'),
    shareHook: byId<HTMLElement>('shareHook'),
    shareDesc: byId<HTMLElement>('shareDesc'),
    shareScore: byId<HTMLElement>('shareScore'),
    shareSaved: byId<HTMLElement>('shareSaved'),
    shareTop: byId<HTMLElement>('shareTop'),
    btnShare: byId<HTMLButtonElement>('btnShare'),
    resultNote: byId<HTMLElement>('resultNote'),
    statBest: byId<HTMLElement>('statBest'),
    statRunBest: byId<HTMLElement>('statRunBest'),
    statTips: byId<HTMLElement>('statTips'),
    statPiggy: byId<HTMLElement>('statPiggy'),
    learnedCount: byId<HTMLElement>('learnedCount'),
    learnedList: byId<HTMLDivElement>('learnedList'),
    btnRetry: byId<HTMLButtonElement>('btnRetry'),
    btnAlt: byId<HTMLButtonElement>('btnAlt'),
    btnInfinite: byId<HTMLButtonElement>('btnInfinite'),

    tipsView: byId<HTMLElement>('tipsView'),
    tipsSubTabs: byId<HTMLElement>('tipsSubTabs'),
    tipsPanelTips: byId<HTMLElement>('tipsPanelTips'),
    tipsPanelSeason: byId<HTMLElement>('tipsPanelSeason'),
    tipsPanelTheme: byId<HTMLElement>('tipsPanelTheme'),
    tipsCount: byId<HTMLElement>('tipsCount'),
    tipsPlayed: byId<HTMLElement>('tipsPlayed'),
    tipsBest: byId<HTMLElement>('tipsBest'),
    catFilter: byId<HTMLDivElement>('catFilter'),
    tipsGrid: byId<HTMLDivElement>('tipsGrid'),
    seasonTitle: byId<HTMLElement>('seasonTitle'),
    seasonSub: byId<HTMLElement>('seasonSub'),
    seasonMissions: byId<HTMLDivElement>('seasonMissions'),
    badgeGrid: byId<HTMLDivElement>('badgeGrid'),
    themeGrid: byId<HTMLDivElement>('themeGrid'),

    adOverlay: byId<HTMLDivElement>('adOverlay'),
    adCancel: byId<HTMLButtonElement>('adCancel'),
    adCountText: byId<HTMLElement>('adCountText'),
    adBar: byId<HTMLDivElement>('adBar'),
    adBarFill: byId<HTMLDivElement>('adBarFill'),
    adNote: byId<HTMLElement>('adNote'),
    toast: byId<HTMLDivElement>('toast'),
  };

  /* ───────────── 저장된 기록 ───────────── */
  const saved = loadSavedState();
  setSoundMuted(saved.muted);
  document.documentElement.setAttribute('data-theme', saved.theme);

  /* ───────────── 상태 ───────────── */
  const state: AppState = {
    tab: 'today',
    todayMode: 'daily',
    sessions: { today: null, issue: null, packs: null, infinite: null },
    tipsSub: 'tips',
    tipFilter: 'all',
    ad: null,
    toastTimer: null,
  };

  let adPurpose: AdPurpose = 'revive';

  /* ───────────── 리워드 광고 컨트롤러 (오답 부활 + 스트릭 복구 공용) ───────────── */
  const rewardAd = createRewardAdController({
    onReward: () => {
      if (adPurpose === 'streak') completeStreakRepair();
      else completeRevive('부활 완료! 이어서 풀어 보세요.');
    },
    onDismissed: () => {
      showToast(
        adPurpose === 'streak'
          ? '광고를 그만 봤어요. 스트릭은 아직 복구할 수 있어요.'
          : '광고를 그만 봤어요. 다시 부활하거나 결과를 볼 수 있어요.',
      );
    },
    onUnavailable: () => {
      showToast('지금은 광고를 볼 수 없어요. 잠시 후 다시 시도해 주세요.');
    },
  });

  /* ───────────── 세션 만들기 ───────────── */
  function makeSession(mode: SessionMode, ids: string[], label: string, cat: CategoryId | null): Session {
    return {
      mode,
      label,
      cat,
      ids,
      idx: 0,
      step: 1,
      correct: 0,
      streak: 0,
      maxStreak: 0,
      streakBeforeWrong: 0,
      selected: null,
      phase: 'answering',
      feedbackKind: null,
      qCounted: false,
      learned: [],
      savedWon: 0,
      lastGain: 0,
      lastGainNew: false,
      finished: false,
      timeLeft: TIME_LIMIT,
      timerEndsAt: 0,
      timerId: null,
      timerRunning: false,
    };
  }

  function createDailySession(): Session {
    return makeSession('daily', dailyQuestionIds(kstDateString()), '오늘의 5문제', null);
  }

  function createIssueSession(): Session {
    const q = monthlyIssueQuestion(kstMonthNumber(), kstDateString());
    return makeSession('issue', [q.id], '이번 달 놓치면 손해', null);
  }

  function createInfiniteSession(): Session {
    return makeSession('infinite', shuffle(ALL_IDS.slice()), '무한 타임어택', null);
  }

  function createPackSession(cat: CategoryId): Session {
    const pool = shuffle(QUESTIONS_BY_CAT[cat].map((q) => q.id));
    return makeSession('pack', pool.slice(0, PACK_SIZE), CATEGORY_MAP[cat].label + ' 팩', cat);
  }

  function createReviewSession(): Session | null {
    const ids = shuffle(saved.wrongIds.filter((id) => !!QMAP[id])).slice(0, REVIEW_SIZE);
    if (ids.length === 0) return null;
    return makeSession('review', ids, '오답 노트', null);
  }

  function activeSession(): Session | null {
    switch (state.tab) {
      case 'today':
        return state.todayMode === 'issue' ? state.sessions.issue : state.sessions.today;
      case 'packs':
        return state.sessions.packs;
      case 'infinite':
        return state.sessions.infinite;
      default:
        return null;
    }
  }

  function currentQuestion(s: Session): Question {
    return QMAP[s.ids[s.idx]];
  }

  /* ───────────── 연속 출석 · 배율 ───────────── */
  function effectiveStreak(): number {
    return saved.pendingBrokenStreak > 0 ? 0 : saved.streakDays;
  }

  /** 앱을 열었을 때, 어제 출석을 놓쳤다면 '끊긴 스트릭'으로 표시해 둬요. */
  function refreshStreakStatus(): void {
    const today = kstDashDate(0);
    const yesterday = kstDashDate(-1);
    if (saved.lastActiveDate && saved.lastActiveDate !== today && saved.lastActiveDate !== yesterday) {
      if (saved.streakDays > 0 && saved.pendingBrokenStreak === 0) {
        saved.pendingBrokenStreak = saved.streakDays;
        saveStreak(saved);
      }
    }
  }

  function registerAttendance(): boolean {
    ensureMonthly(saved, kstMonthKey());
    const today = kstDashDate(0);
    if (saved.lastActiveDate === today) return false;
    if (saved.lastActiveDate === kstDashDate(-1)) saved.streakDays += 1;
    else saved.streakDays = 1;
    saved.lastActiveDate = today;
    saved.pendingBrokenStreak = 0;
    saveStreak(saved);
    if (saved.monthly.attendDates.indexOf(today) === -1) {
      saved.monthly.attendDates.push(today);
      saveMonthly(saved);
    }
    return true;
  }

  function seasonMissionsDone(): number {
    return SEASON_MISSIONS.filter((m) => m.current(saved.monthly) >= m.target).length;
  }

  /** 배지·테마 해금을 확인하고 새로 얻은 것들의 안내 문구를 돌려줘요. */
  function evaluateRewards(): string[] {
    const msgs: string[] = [];
    ensureMonthly(saved, kstMonthKey());
    SEASON_MISSIONS.forEach((m) => {
      if (m.current(saved.monthly) >= m.target) {
        const id = saved.monthly.month + ':' + m.id;
        if (saved.badges.indexOf(id) === -1) {
          saved.badges.push(id);
          const bv = badgeView(id);
          if (bv) msgs.push('🏅 ' + bv.name + ' 획득');
        }
      }
    });
    LIFETIME_BADGES.forEach((b) => {
      if (saved.badges.indexOf(b.id) === -1 && b.check(saved)) {
        saved.badges.push(b.id);
        msgs.push('🏅 ' + b.name + ' 획득');
      }
    });
    saveBadges(saved);
    const done = seasonMissionsDone();
    THEME_DEFS.forEach((t) => {
      if (saved.unlockedThemes.indexOf(t.id) === -1 && t.check(saved, done)) {
        saved.unlockedThemes.push(t.id);
        msgs.push('🎨 ' + t.name + ' 테마 해금');
      }
    });
    saveThemeState(saved);
    return msgs;
  }

  /* ───────────── 타이머 (무한 타임어택) ───────────── */
  function updateTimerUI(s: Session): void {
    const ratio = Math.max(0, Math.min(1, s.timeLeft / TIME_LIMIT));
    ui.timerFill.style.width = (ratio * 100).toFixed(1) + '%';
    ui.timerNum.textContent = String(Math.ceil(s.timeLeft / 1000));
    ui.timerFill.classList.toggle('warn', s.timeLeft <= 5000 && s.timeLeft > 2500);
    ui.timerFill.classList.toggle('danger', s.timeLeft <= 2500);
  }

  function startTimer(s: Session | null): void {
    if (!s || s.mode !== 'infinite' || s.finished || s.phase !== 'answering') return;
    if (state.tab !== 'infinite' || document.hidden) return;
    if (s.timerRunning) return;
    if (s.timeLeft <= 0) s.timeLeft = TIME_LIMIT;
    s.timerRunning = true;
    s.timerEndsAt = performance.now() + s.timeLeft;
    if (s.timerId !== null) clearInterval(s.timerId);
    s.timerId = window.setInterval(() => {
      if (!s.timerRunning) return;
      s.timeLeft = Math.max(0, s.timerEndsAt - performance.now());
      updateTimerUI(s);
      if (s.timeLeft <= 0) {
        stopTimer(s);
        onTimeout(s);
      }
    }, 80);
  }

  function stopTimer(s: Session | null): void {
    if (!s) return;
    if (s.timerRunning && s.timerEndsAt) {
      s.timeLeft = Math.max(0, s.timerEndsAt - performance.now());
    }
    if (s.timerId !== null) {
      clearInterval(s.timerId);
      s.timerId = null;
    }
    s.timerRunning = false;
  }

  /* ───────────── 상단 헤더 ───────────── */
  function renderHeader(): void {
    const eff = effectiveStreak();
    ui.streakNum.textContent = String(eff);
    const prev = Number(ui.streakBadge.getAttribute('data-streak') || '0');
    ui.streakBadge.setAttribute('data-streak', String(eff));
    ui.streakBadge.classList.toggle('broken', saved.pendingBrokenStreak > 0);
    if (eff > prev) {
      ui.streakBadge.classList.remove('bump');
      void ui.streakBadge.offsetWidth;
      ui.streakBadge.classList.add('bump');
    }
    ui.muteIcon.setAttribute('href', saved.muted ? '#glyph-mute' : '#glyph-volume');
    ui.btnMute.setAttribute('aria-pressed', saved.muted ? 'true' : 'false');
    ui.btnMute.setAttribute('aria-label', saved.muted ? '효과음 켜기' : '효과음 끄기');
  }

  /* ───────────── 화면 렌더 ───────────── */
  function renderActive(opts: RenderOptions = {}): void {
    const tabs: Array<[TabId, HTMLButtonElement]> = [
      ['today', ui.tabToday],
      ['packs', ui.tabPacks],
      ['infinite', ui.tabInfinite],
      ['tips', ui.tabTips],
    ];
    tabs.forEach(([t, btn]) => {
      btn.setAttribute('aria-selected', state.tab === t ? 'true' : 'false');
    });
    renderHeader();

    const tab = state.tab;
    const showTips = tab === 'tips';
    const showPacksList = tab === 'packs' && !state.sessions.packs;
    const session = activeSession();
    const showResult = !showTips && !showPacksList && !!session && session.finished;
    const showQuiz = !showTips && !showPacksList && !!session && !session.finished;

    ui.todayHome.hidden = !(tab === 'today' && showQuiz);
    ui.quizView.hidden = !showQuiz;
    ui.resultView.hidden = !showResult;
    ui.packsView.hidden = !showPacksList;
    ui.tipsView.hidden = !showTips;

    if (showTips) {
      renderTips();
      return;
    }
    if (showPacksList) {
      renderPacks();
      return;
    }
    if (showResult && session) {
      renderResult(session);
      return;
    }
    if (tab === 'today' && showQuiz) renderTodayHome();
    if (session) renderQuiz(session, opts);
  }

  /* ───────────── 오늘 탭: 이번 달 이슈 + 내 저금통 ───────────── */
  function renderTodayHome(): void {
    ui.issueCard.hidden = state.todayMode === 'issue';

    const month = kstMonthNumber();
    const today = kstDashDate(0);
    const issueQ = monthlyIssueQuestion(month, kstDateString());
    const metaParts: string[] = [month + '월', CATEGORY_MAP[issueQ.cat].label];
    if (issueQ.scenarioLabel) metaParts.push(issueQ.scenarioLabel);
    ui.issueMeta.textContent = metaParts.join(' · ');
    ui.issueTitle.textContent = issueQ.title;
    ui.issueDesc.textContent = issueQ.q;
    const solved = saved.issueSolvedDate === today;
    ui.issueDone.hidden = !solved;
    ui.btnIssue.textContent = solved ? '한 번 더 풀기' : '1탭으로 바로 풀기';

    const eff = effectiveStreak();
    ui.piggyAmount.textContent = won(saved.piggyBank);
    if (eff > 0) ui.streakLine.textContent = eff + '일 연속 출석 중';
    else if (saved.pendingBrokenStreak > 0) ui.streakLine.textContent = '스트릭이 끊겼어요';
    else ui.streakLine.textContent = '오늘 첫 출석 도장을 찍어 보세요';
    ui.multChip.textContent = '×' + streakMultiplier(eff).toFixed(1);

    let tierHtml = '';
    STREAK_TIERS.forEach((t) => {
      const on = eff >= t.days ? ' on' : '';
      tierHtml += '<span class="tier-chip' + on + '">' + esc(t.label) + ' ×' + t.mult.toFixed(1) + '</span>';
    });
    ui.tierRow.innerHTML = tierHtml;

    ui.checkinNote.textContent =
      saved.lastActiveDate === today
        ? '오늘 출석 완료! 내일도 이어서 도장을 모아 보세요.'
        : '오늘의 퀴즈(5문제·이슈·주제팩)를 끝까지 풀면 출석 도장!';

    const broken = saved.pendingBrokenStreak;
    ui.streakRepair.hidden = broken <= 0;
    if (broken > 0) {
      ui.streakRepairText.textContent =
        '어제 출석을 놓쳐 ' + broken + '일 스트릭이 끊겼어요. 광고를 보면 바로 되살릴 수 있어요.';
      // 스트릭 복구 버튼을 누르기 전에 리워드 광고를 미리 불러와 둬요.
      rewardAd.preload();
    }

    ui.wrongNoteCount.textContent = saved.wrongIds.length + '문제';
    ui.btnWrongNote.disabled = saved.wrongIds.length === 0;
  }

  /* ───────────── 퀴즈 화면 ───────────── */
  function renderQuiz(s: Session, opts: RenderOptions): void {
    const q = currentQuestion(s);
    const isInfinite = s.mode === 'infinite';
    const total = s.ids.length;

    let modeLabel = '오늘의 짠테크 OX 퀴즈';
    if (s.mode === 'infinite') modeLabel = '무한 타임어택';
    else if (s.mode === 'issue') modeLabel = '이번 달 놓치면 손해';
    else if (s.mode === 'pack') modeLabel = '주제팩 · ' + s.label;
    else if (s.mode === 'review') modeLabel = '오답 노트 복습';
    ui.modeLabel.textContent = modeLabel;

    ui.qCounter.textContent = isInfinite ? s.step + '번째 문제' : s.idx + 1 + '/' + total;
    ui.timerWrap.hidden = !isInfinite;
    ui.btnPackExit.hidden = !(state.tab === 'packs');

    if (isInfinite || total <= 1) {
      ui.progressDots.hidden = true;
      ui.progressDots.innerHTML = '';
    } else {
      ui.progressDots.hidden = false;
      let html = '';
      for (let i = 0; i < total; i++) {
        const cls = i < s.idx ? 'dot done' : i === s.idx ? 'dot current' : 'dot';
        html += '<span class="' + cls + '"></span>';
      }
      ui.progressDots.innerHTML = html;
    }

    ui.qCat.textContent = CATEGORY_MAP[q.cat].label;
    ui.qNum.textContent = isInfinite ? 'Q' + s.step : 'Q' + (s.idx + 1);

    /* 상황극 카드(영수증·카톡 알림·고지서·서류) vs 일반 텍스트 */
    const scenario = q.isScenario && !!q.scenarioLabel;
    ui.scenarioCard.hidden = !scenario;
    ui.qText.hidden = scenario;
    if (scenario && q.scenarioLabel) {
      ui.scenarioCard.setAttribute('data-kind', scenarioKind(q.scenarioLabel));
      ui.scenarioLabel.textContent = q.scenarioLabel;
      ui.scenarioMeta.textContent = q.scenarioMeta || '';
      ui.scenarioText.textContent = q.q;
      ui.qText.textContent = '';
    } else {
      ui.qText.textContent = q.q;
    }

    const btnO = ui.oxBtnO;
    const btnX = ui.oxBtnX;
    btnO.className = 'ox-btn ox-o';
    btnX.className = 'ox-btn ox-x';
    btnO.disabled = false;
    btnX.disabled = false;
    btnO.setAttribute('aria-pressed', 'false');
    btnX.setAttribute('aria-pressed', 'false');

    if (s.phase === 'feedback') {
      btnO.disabled = true;
      btnX.disabled = true;
      const correctBtn = q.answer === 'O' ? btnO : btnX;
      const otherBtn = q.answer === 'O' ? btnX : btnO;
      correctBtn.classList.add('is-correct');
      if (s.selected === q.answer) {
        if (opts.animate) correctBtn.classList.add('pop');
        otherBtn.classList.add('is-dim');
      } else if (s.selected && s.selected !== q.answer) {
        const picked = s.selected === 'O' ? btnO : btnX;
        picked.classList.add('is-wrong');
        if (opts.animate) picked.classList.add('shake');
      } else {
        otherBtn.classList.add('is-dim');
      }
      if (s.selected) {
        (s.selected === 'O' ? btnO : btnX).setAttribute('aria-pressed', 'true');
      }
    }

    renderFeedback(s, q, opts);

    if (isInfinite) {
      updateTimerUI(s);
      if (s.phase === 'answering' && !s.timerRunning && !document.hidden) startTimer(s);
    } else {
      stopTimer(s);
    }
  }

  function renderFeedback(s: Session, q: Question, opts: RenderOptions): void {
    const fb = ui.feedback;
    if (s.phase !== 'feedback') {
      fb.hidden = true;
      fb.innerHTML = '';
      return;
    }
    fb.hidden = false;

    const kind = s.feedbackKind as FeedbackKind;
    const isCorrect = kind === 'correct';
    let title: string;
    let sub: string;
    let icon: string;
    let note = '';
    if (isCorrect) {
      title = '정답이에요!';
      sub = '정답은 ' + q.answer + '예요 · 절약 팁이 도감에 저장됐어요';
      icon = 'check-circle';
    } else if (kind === 'timeout') {
      title = '시간 초과!';
      sub = '정답은 ' + q.answer + '예요';
      icon = 'alert-circle';
      note = '광고를 보고 부활하면 이 문제부터 다시 이어서 풀 수 있어요. 이 문제는 오답 노트에 담아 뒀어요.';
    } else {
      title = '아쉬워요!';
      sub = '정답은 ' + q.answer + '예요';
      icon = 'alert-circle';
      note = '광고를 보고 부활하면 이 문제부터 다시 이어서 풀 수 있어요. 이 문제는 오답 노트에 담아 뒀어요.';
    }

    if (!isCorrect) {
      // 부활 버튼을 누르기 전에 리워드 광고를 미리 불러와 둬요. (SDK 미지원 환경에서는 동작하지 않아요.)
      rewardAd.preload();
    }

    const isLast = s.mode !== 'infinite' && s.idx === s.ids.length - 1;
    const nextLabel = isLast ? '결과 보기' : '다음 문제';
    let actions: string;
    if (isCorrect) {
      actions =
        '<button type="button" class="btn btn-primary" id="btnNext"><span>' +
        nextLabel +
        '</span>' +
        '<svg class="glyph" aria-hidden="true"><use href="#glyph-arrow-right"></use></svg></button>';
    } else {
      actions =
        '<button type="button" class="btn btn-primary btn-revive" id="btnRevive">📺 광고 보고 부활하기</button>' +
        '<button type="button" class="btn btn-soft" id="btnStop">그만하고 결과 보기</button>';
    }

    const tipsHtml = q.tips.map((t) => '<li>' + esc(t) + '</li>').join('');
    const combo = isCorrect ? comboText(s.streak) : '';
    const comboHtml = combo ? '<div class="combo-banner" aria-live="polite">' + esc(combo) + '</div>' : '';

    const gainHtml = isCorrect
      ? '<div class="gain-box">' +
        '<p class="gain-main">💰 이 팁 실천 시 연 약 ' + esc(won(q.savedAmount)) + ' 절약!</p>' +
        '<p class="gain-sub">내 저금통 +' +
        esc(won(s.lastGain)) +
        (s.lastGainNew ? ' 적립' : ' (복습 보너스 10%)') +
        ' · 출석 배율 ×' +
        streakMultiplier(effectiveStreak()).toFixed(1) +
        '</p>' +
        '</div>'
      : '';

    const rateHtml =
      '<div class="rate-box">' +
      '<div class="rate-head"><span>참고 정답률 <strong>' +
      q.correctRate +
      '%</strong></span><span class="rate-tag">' +
      esc(rateFlavor(q.correctRate)) +
      '</span></div>' +
      '<div class="rate-track" role="img" aria-label="참고 정답률 ' +
      q.correctRate +
      '퍼센트"><div class="rate-fill" style="width: ' +
      q.correctRate +
      '%"></div></div>' +
      '</div>';

    const reaction = saved.reactions[q.id];
    const reactHtml =
      '<div class="react-row">' +
      '<button type="button" class="react-btn' +
      (reaction === 'shy' ? ' on' : '') +
      '" data-react="shy" aria-pressed="' +
      (reaction === 'shy' ? 'true' : 'false') +
      '">나도 몰랐다 😅</button>' +
      '<button type="button" class="react-btn' +
      (reaction === 'know' ? ' on' : '') +
      '" data-react="know" aria-pressed="' +
      (reaction === 'know' ? 'true' : 'false') +
      '">이미 알았다 😎</button>' +
      '</div>';

    fb.innerHTML =
      comboHtml +
      '<div class="fb-head ' +
      kind +
      '">' +
      '<svg class="glyph fb-icon" aria-hidden="true"><use href="#glyph-' +
      icon +
      '"></use></svg>' +
      '<div>' +
      '<p class="fb-title">' +
      title +
      '</p>' +
      '<p class="fb-sub">' +
      esc(sub) +
      '</p>' +
      '</div>' +
      '</div>' +
      gainHtml +
      '<div class="tip-box">' +
      '<p class="tip-label">짠테크 TIP · ' +
      esc(CATEGORY_MAP[q.cat].label) +
      '</p>' +
      '<p class="tip-title">' +
      esc(q.title) +
      '</p>' +
      '<ol class="tip-lines">' +
      tipsHtml +
      '</ol>' +
      '</div>' +
      rateHtml +
      reactHtml +
      (note ? '<p class="fb-note">' + esc(note) + '</p>' : '') +
      '<div class="fb-actions">' +
      actions +
      '</div>';

    const nextBtn = document.getElementById('btnNext');
    if (nextBtn) nextBtn.addEventListener('click', onNext);
    const revBtn = document.getElementById('btnRevive');
    if (revBtn) revBtn.addEventListener('click', openReviveAd);
    const stopBtn = document.getElementById('btnStop');
    if (stopBtn) stopBtn.addEventListener('click', onStop);
    fb.querySelectorAll<HTMLButtonElement>('[data-react]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const value: Reaction = btn.getAttribute('data-react') === 'know' ? 'know' : 'shy';
        setReaction(q.id, value);
      });
    });

    if (opts.animate) {
      fb.classList.remove('fade');
      void fb.offsetWidth;
      fb.classList.add('fade');
    }
  }

  function setReaction(id: string, reaction: Reaction): void {
    saved.reactions[id] = reaction;
    saveReactions(saved);
    playSound('tap');
    haptic(10);
    renderActive();
  }

  /* ───────────── 주제팩 목록 ───────────── */
  function renderPacks(): void {
    ui.reviewCount.textContent = saved.wrongIds.length + '문제';
    ui.btnReviewStart.disabled = saved.wrongIds.length === 0;
    ui.btnReviewStart.textContent = saved.wrongIds.length === 0 ? '아직 오답이 없어요' : '오답 노트 복습하기';

    ui.packGrid.innerHTML = CATEGORIES.map((c: CategoryDef) => {
      const qs = QUESTIONS_BY_CAT[c.id];
      const done = qs.filter((q) => saved.unlocked[q.id]).length;
      const pct = Math.round((done / qs.length) * 100);
      return (
        '<button type="button" class="pack-card" data-pack="' +
        c.id +
        '">' +
        '<span class="pack-icon" aria-hidden="true">' +
        c.icon +
        '</span>' +
        '<span class="pack-body">' +
        '<span class="pack-name">' +
        esc(c.label) +
        '</span>' +
        '<span class="pack-tag">' +
        esc(c.tagline) +
        '</span>' +
        '<span class="pack-prog"><span class="pack-bar"><span style="width:' +
        pct +
        '%"></span></span><span class="pack-num">' +
        done +
        '/' +
        qs.length +
        ' 정답</span></span>' +
        '</span>' +
        '<span class="pack-cta" aria-hidden="true">풀기 ›</span>' +
        '</button>'
      );
    }).join('');
  }

  /* ───────────── 결과 화면 ───────────── */
  function gradeFor(s: Session): Grade {
    const total = s.ids.length;
    const ratio =
      s.mode === 'infinite'
        ? Math.min(1, s.correct / INFINITE_GRADE_SCALE)
        : total > 0
          ? s.correct / total
          : 0;
    if (ratio >= 0.95) return { name: '재테크 고수', desc: '거의 다 맞혔어요! 생활경제 달인 수준이에요.' };
    if (ratio >= 0.75) return { name: '절약 마스터', desc: '절약 감각이 최고예요. 한 문제만 더 맞히면 재테크 고수!' };
    if (ratio >= 0.5) return { name: '가계부 장인', desc: '제법 잘 알고 있어요. 틀린 팁만 챙기면 마스터!' };
    if (ratio >= 0.25) return { name: '영수증 사냥꾼', desc: '기본은 갖췄어요. 도감으로 팁을 더 모아 보세요.' };
    return { name: '짠테크 병아리', desc: '오늘 읽은 팁부터 하나씩 써먹어 보세요.' };
  }

  function resultRatio(s: Session): number {
    const total = s.ids.length;
    if (s.mode === 'infinite') return Math.min(1, s.correct / INFINITE_GRADE_SCALE);
    return total > 0 ? s.correct / total : 0;
  }

  function renderResult(s: Session): void {
    const grade = gradeFor(s);
    const total = s.ids.length;

    let kicker = '오늘의 5문제 · 결과';
    if (s.mode === 'infinite') kicker = '무한 타임어택 · 결과';
    else if (s.mode === 'issue') kicker = '이번 달 놓치면 손해 · 결과';
    else if (s.mode === 'pack') kicker = '주제팩 · ' + s.label + ' 결과';
    else if (s.mode === 'review') kicker = '오답 노트 · 결과';
    ui.resultKicker.textContent = kicker;

    if (s.mode === 'infinite') {
      ui.heroScore.innerHTML = s.correct + '<span class="hero-unit">문제 정답</span>';
      ui.heroSub.textContent = '이번 판 최고 연속 ' + s.maxStreak + '문제 · 역대 최고 ' + saved.taBest + '문제';
    } else {
      ui.heroScore.innerHTML = s.correct + '<span class="hero-unit">/' + total + '</span>';
      ui.heroSub.textContent =
        total + '문제 중 ' + s.correct + '문제를 맞혔어요 · 정답률 ' + Math.round((s.correct / total) * 100) + '%';
    }
    ui.heroGrade.textContent = grade.name;
    ui.gradeDesc.textContent = grade.desc;

    /* 공유용 한 장 결과 카드 */
    const top = estimatedTopPercent(resultRatio(s));
    ui.shareGrade.textContent = grade.name;
    ui.shareHook.textContent = '이 퀴즈 몰라서 연 ' + won(s.savedWon) + ' 날릴 뻔… 😱';
    ui.shareDesc.textContent = grade.desc;
    ui.shareScore.textContent = s.mode === 'infinite' ? s.correct + '문제 정답' : total + '문제 중 ' + s.correct + '문제 정답';
    ui.shareSaved.textContent = won(s.savedWon);
    ui.shareTop.textContent = '예상 상위 ' + top + '%';

    /* 기록 */
    ui.statBest.textContent = String(saved.best);
    ui.statRunBest.textContent = String(s.maxStreak);
    ui.statTips.textContent = unlockedSize(saved) + '/' + QUESTIONS.length;
    ui.statPiggy.textContent = won(saved.piggyBank);

    /* 오답 노트 안내 */
    let note = '';
    if (s.mode !== 'infinite') {
      const wrongN = total - s.correct;
      note =
        wrongN > 0
          ? '틀린 ' + wrongN + '문제는 오답 노트에 담아 뒀어요. 오답 노트에서 다시 풀어 보세요.'
          : '이번 판에는 틀린 문제가 없어요. 완벽해요! 🎉';
    } else if (saved.wrongIds.length > 0) {
      note = '오답 노트에 ' + saved.wrongIds.length + '문제가 쌓여 있어요. 마저 복습해 보세요.';
    }
    ui.resultNote.textContent = note;
    ui.resultNote.hidden = note === '';

    /* 배운 팁 목록 */
    const list = ui.learnedList;
    ui.learnedCount.textContent = s.learned.length + '개';
    if (!s.learned.length) {
      list.innerHTML =
        '<p class="empty-note">이번 판에서 맞힌 문제가 없어요. 위에 정리된 팁을 읽고 다시 도전해 보세요.</p>';
    } else {
      list.innerHTML = s.learned
        .map((id) => {
          const q = QMAP[id];
          const tips = q.tips.map((t) => '<li>' + esc(t) + '</li>').join('');
          return (
            '<div class="learned-item">' +
            '<div class="learned-head"><span class="cat">' +
            esc(CATEGORY_MAP[q.cat].label) +
            '</span><span class="learned-title">' +
            esc(q.title) +
            '</span></div>' +
            '<ol class="tip-lines">' +
            tips +
            '</ol>' +
            '</div>'
          );
        })
        .join('');
    }

    configureResultActions(s);
  }

  function configureResultActions(s: Session): void {
    let retryText = '다시 풀기';
    let altText = '';
    if (s.mode === 'infinite') {
      retryText = '다시 도전';
    } else if (s.mode === 'issue') {
      retryText = '한 번 더 풀기';
      altText = '오늘의 5문제로 돌아가기';
    } else if (s.mode === 'daily') {
      altText = '주제팩 골라 풀기';
    } else if (s.mode === 'pack') {
      retryText = '같은 팩 다시 풀기';
      altText = '다른 팩 보기';
    } else {
      retryText = '오답 노트 다시 풀기';
      altText = '주제팩 보기';
    }
    ui.btnRetry.textContent = retryText;
    ui.btnRetry.hidden = false;
    ui.btnAlt.textContent = altText;
    ui.btnAlt.hidden = altText === '';
    ui.btnInfinite.hidden = s.mode === 'infinite' || state.tab === 'infinite';
  }

  /* ───────────── 도감·시즌·테마 ───────────── */
  function renderTips(): void {
    ui.tipsSubTabs.querySelectorAll<HTMLButtonElement>('[data-sub]').forEach((btn) => {
      btn.setAttribute('aria-selected', btn.getAttribute('data-sub') === state.tipsSub ? 'true' : 'false');
    });
    ui.tipsPanelTips.hidden = state.tipsSub !== 'tips';
    ui.tipsPanelSeason.hidden = state.tipsSub !== 'season';
    ui.tipsPanelTheme.hidden = state.tipsSub !== 'theme';
    if (state.tipsSub === 'tips') renderTipsList();
    else if (state.tipsSub === 'season') renderSeason();
    else renderThemePicker();
  }

  function renderTipsList(): void {
    ui.tipsCount.textContent = unlockedSize(saved) + '/' + QUESTIONS.length;
    ui.tipsPlayed.textContent = saved.played + '문제';
    ui.tipsBest.textContent = String(saved.best);

    const filters: Array<{ id: CategoryId | 'all'; label: string }> = [{ id: 'all', label: '전체' }];
    CATEGORIES.forEach((c) => filters.push({ id: c.id, label: c.label }));
    ui.catFilter.innerHTML = filters
      .map(
        (f) =>
          '<button type="button" class="filter-chip' +
          (state.tipFilter === f.id ? ' on' : '') +
          '" data-cat="' +
          f.id +
          '" aria-pressed="' +
          (state.tipFilter === f.id ? 'true' : 'false') +
          '">' +
          esc(f.label) +
          '</button>',
      )
      .join('');

    const list = QUESTIONS.filter((q) => state.tipFilter === 'all' || q.cat === state.tipFilter);
    ui.tipsGrid.innerHTML = list
      .map((q) => {
        const catLabel = CATEGORY_MAP[q.cat].label;
        if (saved.unlocked[q.id]) {
          const tips = q.tips.map((t) => '<li>' + esc(t) + '</li>').join('');
          return (
            '<article class="tip-card">' +
            '<div class="tip-head"><span class="cat">' +
            esc(catLabel) +
            '</span><span class="tip-save">연 약 ' +
            esc(won(q.savedAmount)) +
            ' 절약</span></div>' +
            '<h3 class="tip-title">' +
            esc(q.title) +
            '</h3>' +
            '<ol class="tip-lines">' +
            tips +
            '</ol>' +
            '</article>'
          );
        }
        return (
          '<article class="tip-card locked">' +
          '<div class="lock-row">' +
          '<svg class="glyph" aria-hidden="true"><use href="#glyph-lock"></use></svg>' +
          '<div class="lock-text">' +
          '<p class="lock-title">아직 잠긴 팁이에요</p>' +
          '<p class="lock-sub">' +
          esc(catLabel) +
          ' · 문제를 맞히면 열려요</p>' +
          '</div>' +
          '</div>' +
          '</article>'
        );
      })
      .join('');
  }

  function renderSeason(): void {
    ensureMonthly(saved, kstMonthKey());
    const mk = saved.monthly.month || kstMonthKey();
    const parts = mk.split('-');
    const yearNo = parts[0] || '';
    const monthNo = Number(parts[1] || '1');
    ui.seasonTitle.textContent = yearNo + '년 ' + monthNo + '월 시즌';
    ui.seasonSub.textContent = '매달 1일 자동 리셋 · 이번 달 마지막 날까지 D-' + daysLeftInMonth();

    ui.seasonMissions.innerHTML = SEASON_MISSIONS.map((m) => {
      const cur = Math.min(m.target, m.current(saved.monthly));
      const pct = Math.round((cur / m.target) * 100);
      const done = cur >= m.target;
      return (
        '<div class="mission' +
        (done ? ' done' : '') +
        '">' +
        '<div class="mission-head"><span class="mission-title">' +
        (done ? '✅ ' : '') +
        esc(m.title) +
        '</span><span class="mission-num">' +
        cur +
        '/' +
        m.target +
        '</span></div>' +
        '<div class="mission-track"><div class="mission-fill" style="width:' +
        pct +
        '%"></div></div>' +
        '<p class="mission-desc">' +
        esc(m.desc) +
        '</p>' +
        '</div>'
      );
    }).join('');

    const items: string[] = [];
    SEASON_MISSIONS.forEach((m) => {
      const id = mk + ':' + m.id;
      const got = saved.badges.indexOf(id) !== -1;
      const bv = badgeView(id);
      if (!bv) return;
      items.push(
        '<div class="badge-item' +
          (got ? '' : ' locked') +
          '"><span class="badge-emoji">' +
          bv.emoji +
          '</span><span class="badge-name">' +
          esc(bv.name) +
          '</span><span class="badge-desc">' +
          (got ? '획득 완료' : '진행 중') +
          '</span></div>',
      );
    });
    LIFETIME_BADGES.forEach((b) => {
      const got = saved.badges.indexOf(b.id) !== -1;
      items.push(
        '<div class="badge-item' +
          (got ? '' : ' locked') +
          '"><span class="badge-emoji">' +
          b.emoji +
          '</span><span class="badge-name">' +
          esc(b.name) +
          '</span><span class="badge-desc">' +
          esc(got ? b.desc : '아직 미획득') +
          '</span></div>',
      );
    });
    ui.badgeGrid.innerHTML = items.join('');
  }

  function renderThemePicker(): void {
    ui.themeGrid.innerHTML = THEME_DEFS.map((t) => {
      const unlocked = saved.unlockedThemes.indexOf(t.id) !== -1;
      const applied = saved.theme === t.id;
      return (
        '<div class="theme-card' +
        (applied ? ' applied' : '') +
        (unlocked ? '' : ' locked') +
        '">' +
        '<div class="theme-swatch" data-swatch="' +
        t.id +
        '" aria-hidden="true"><span></span><span></span><span></span></div>' +
        '<div class="theme-body">' +
        '<p class="theme-name">' +
        esc(t.name) +
        '</p>' +
        '<p class="theme-desc">' +
        esc(t.desc) +
        '</p>' +
        '<p class="theme-cond">' +
        (unlocked ? '🔓 해금 완료' : '🔒 ' + esc(t.condText)) +
        '</p>' +
        '</div>' +
        '<button type="button" class="btn btn-sm' +
        (applied ? ' btn-soft' : ' btn-primary') +
        '" data-theme-pick="' +
        t.id +
        '">' +
        (applied ? '사용 중' : unlocked ? '적용' : '잠김') +
        '</button>' +
        '</div>'
      );
    }).join('');
  }

  /* ───────────── 퀴즈 진행 ───────────── */
  function answer(choice: Choice): void {
    const s = activeSession();
    if (!s || s.finished || s.phase !== 'answering') return;
    stopTimer(s);
    const q = currentQuestion(s);
    s.selected = choice;
    ensureMonthly(saved, kstMonthKey());

    if (!s.qCounted) {
      s.qCounted = true;
      saved.played += 1;
      saveTotalPlayed(saved);
    }

    if (choice === q.answer) {
      s.correct += 1;
      s.streak += 1;
      if (s.streak > s.maxStreak) s.maxStreak = s.streak;
      if (s.streak > saved.best) {
        saved.best = s.streak;
        saveStreakBest(saved);
      }
      saved.totalCorrect += 1;
      saveTotalCorrect(saved);
      saved.monthly.correctCount += 1;
      saveMonthly(saved);

      /* 오답 노트에서 정답을 맞히면 제거 */
      const wi = saved.wrongIds.indexOf(q.id);
      if (wi !== -1) {
        saved.wrongIds.splice(wi, 1);
        saved.clearedWrong += 1;
        saveWrongIds(saved);
      }

      /* 저금통 적립: 처음 배우는 팁은 전액, 복습은 10% + 출석 배율 */
      const isNew = !saved.credited[q.id];
      if (isNew) {
        saved.credited[q.id] = true;
        saveCredited(saved);
      }
      const base = isNew ? q.savedAmount : Math.round(q.savedAmount * 0.1);
      const gain = Math.round(base * streakMultiplier(effectiveStreak()));
      saved.piggyBank += gain;
      savePiggyBank(saved);
      s.lastGain = gain;
      s.lastGainNew = isNew;
      s.savedWon += q.savedAmount;

      if (s.learned.indexOf(q.id) === -1) s.learned.push(q.id);
      const tipNew = !saved.unlocked[q.id];
      if (tipNew) {
        saved.unlocked[q.id] = true;
        saveUnlockedTips(saved);
      }

      const combo = comboText(s.streak);
      s.phase = 'feedback';
      s.feedbackKind = 'correct';
      playSound('correct');
      if (gain > 0) playSound('coin');
      if (combo) playSound('combo');
      haptic(combo ? [15, 30, 15] : 20);
      renderActive({ animate: true });
      if (tipNew) showToast('새 절약 팁이 도감에 저장됐어요');
    } else {
      s.streakBeforeWrong = s.streak;
      s.streak = 0;
      addWrongNote(q.id);
      s.phase = 'feedback';
      s.feedbackKind = 'wrong';
      playSound('wrong');
      haptic([30, 40, 30]);
      renderActive({ animate: true });
    }
  }

  function addWrongNote(id: string): void {
    if (saved.wrongIds.indexOf(id) === -1) {
      saved.wrongIds.push(id);
      saveWrongIds(saved);
    }
  }

  function onTimeout(s: Session): void {
    if (!s || s.finished || s.phase !== 'answering') return;
    stopTimer(s);
    s.selected = null;
    if (!s.qCounted) {
      s.qCounted = true;
      saved.played += 1;
      saveTotalPlayed(saved);
    }
    const q = currentQuestion(s);
    addWrongNote(q.id);
    s.streakBeforeWrong = s.streak;
    s.streak = 0;
    s.phase = 'feedback';
    s.feedbackKind = 'timeout';
    playSound('wrong');
    haptic([30, 40, 30]);
    renderActive({ animate: true });
  }

  function onNext(): void {
    const s = activeSession();
    if (!s) return;
    advance(s);
  }

  function advance(s: Session): void {
    stopTimer(s);
    if (s.mode === 'infinite') {
      s.idx += 1;
      s.step += 1;
      if (s.idx >= s.ids.length) {
        const lastId = s.ids[s.ids.length - 1];
        const nextIds = shuffle(ALL_IDS.slice());
        if (nextIds.length > 1 && nextIds[0] === lastId) {
          const k = 1 + Math.floor(Math.random() * (nextIds.length - 1));
          const tmp = nextIds[0];
          nextIds[0] = nextIds[k];
          nextIds[k] = tmp;
        }
        s.ids = nextIds;
        s.idx = 0;
      }
    } else {
      if (s.idx >= s.ids.length - 1) {
        finishSession(s);
        return;
      }
      s.idx += 1;
    }
    s.phase = 'answering';
    s.feedbackKind = null;
    s.selected = null;
    s.qCounted = false;
    s.timeLeft = TIME_LIMIT;
    renderActive();
    scrollTopSmooth();
    if (s.mode === 'infinite') startTimer(s);
  }

  function finishSession(s: Session | null): void {
    if (!s) return;
    stopTimer(s);
    if (s.mode === 'infinite' && s.correct > saved.taBest) {
      saved.taBest = s.correct;
      saveTimeAttackBest(saved);
    }
    s.finished = true;

    const msgs: string[] = [];
    if (s.mode !== 'infinite') {
      const checked = registerAttendance();
      if (checked) msgs.push('출석 도장! ' + effectiveStreak() + '일 연속 🔥');
      if (s.mode === 'issue' && s.correct > 0) {
        const today = kstDashDate(0);
        if (saved.issueSolvedDate !== today) {
          saved.issueSolvedDate = today;
          saveIssueSolved(saved);
        }
      }
      evaluateRewards().forEach((m) => msgs.push(m));
    }

    playSound('finish');
    haptic([15, 30, 40]);
    renderActive();
    scrollTopSmooth();
    if (msgs.length > 0) showToast(msgs.join(' · '));
  }

  function onStop(): void {
    const s = activeSession();
    if (s) finishSession(s);
  }

  /* ───────────── 탭·모드 이동 ───────────── */
  function switchTab(tab: TabId): void {
    if (tab === state.tab) return;
    const prev = activeSession();
    if (prev) stopTimer(prev);
    state.tab = tab;
    if (tab === 'infinite' && !state.sessions.infinite) state.sessions.infinite = createInfiniteSession();
    if (tab === 'today') {
      if (state.todayMode === 'issue' && !state.sessions.issue) state.sessions.issue = createIssueSession();
      if (state.todayMode === 'daily' && !state.sessions.today) state.sessions.today = createDailySession();
    }
    playSound('tap');
    haptic(8);
    renderActive();
    scrollTopSmooth();
  }

  function startIssue(): void {
    const prev = activeSession();
    if (prev) stopTimer(prev);
    state.tab = 'today';
    state.todayMode = 'issue';
    state.sessions.issue = createIssueSession();
    playSound('tap');
    haptic(10);
    renderActive();
    scrollTopSmooth();
  }

  function backToDaily(): void {
    state.tab = 'today';
    state.todayMode = 'daily';
    if (!state.sessions.today) state.sessions.today = createDailySession();
    renderActive();
    scrollTopSmooth();
  }

  function startPack(cat: CategoryId): void {
    const prev = state.sessions.packs;
    if (prev) stopTimer(prev);
    state.tab = 'packs';
    state.sessions.packs = createPackSession(cat);
    playSound('tap');
    haptic(10);
    renderActive();
    scrollTopSmooth();
  }

  function startReview(): void {
    const s = createReviewSession();
    if (!s) {
      showToast('아직 오답이 없어요! 문제를 틀리면 오답 노트에 자동으로 담겨요.');
      return;
    }
    const prev = state.sessions.packs;
    if (prev) stopTimer(prev);
    state.tab = 'packs';
    state.sessions.packs = s;
    playSound('tap');
    haptic(10);
    renderActive();
    scrollTopSmooth();
  }

  function exitPackToList(): void {
    const prev = state.sessions.packs;
    if (prev) stopTimer(prev);
    state.sessions.packs = null;
    renderActive();
    scrollTopSmooth();
  }

  function retryCurrent(): void {
    playSound('tap');
    if (state.tab === 'today') {
      if (state.todayMode === 'issue') state.sessions.issue = createIssueSession();
      else state.sessions.today = createDailySession();
    } else if (state.tab === 'packs') {
      const old = state.sessions.packs;
      if (old && old.mode === 'pack' && old.cat) {
        state.sessions.packs = createPackSession(old.cat);
      } else {
        state.sessions.packs = createReviewSession();
        if (!state.sessions.packs) showToast('오답 노트가 비었어요. 오답이 생기면 다시 복습해요!');
      }
    } else if (state.tab === 'infinite') {
      state.sessions.infinite = createInfiniteSession();
    }
    renderActive();
    scrollTopSmooth();
  }

  function startInfinite(): void {
    const old = state.sessions.infinite;
    if (old) stopTimer(old);
    state.sessions.infinite = createInfiniteSession();
    state.tab = 'infinite';
    playSound('tap');
    haptic(10);
    renderActive();
    scrollTopSmooth();
  }

  function altAction(): void {
    const s = activeSession();
    if (!s) return;
    if (s.mode === 'issue') {
      backToDaily();
      return;
    }
    if (state.tab === 'packs') {
      exitPackToList();
      return;
    }
    if (s.mode === 'daily') switchTab('packs');
  }

  /* ───────────── 오답 부활 · 스트릭 복구 (리워드 광고 / 모의 광고 체험) ───────────── */
  function openReviveAd(): void {
    const s = activeSession();
    if (!s || s.phase !== 'feedback' || s.feedbackKind === 'correct') return;
    if (state.ad) return;
    adPurpose = 'revive';
    // [리워드 광고 훅 연결 지점]
    // 토스 앱처럼 앱인토스 SDK 광고를 지원하는 환경에서는 실제 리워드 광고를 보여주고,
    // 지원하지 않는 환경(로컬 브라우저 등)에서는 3초 모의 광고 체험으로 대체해요.
    if (rewardAd.isSupported()) {
      rewardAd.show();
      return;
    }
    openMockAd('revive');
  }

  function openStreakRepairAd(): void {
    if (saved.pendingBrokenStreak <= 0) return;
    if (state.ad) return;
    adPurpose = 'streak';
    if (rewardAd.isSupported()) {
      rewardAd.show();
      return;
    }
    openMockAd('streak');
  }

  function openMockAd(purpose: AdPurpose): void {
    const ad: MockAdState = { total: MOCK_AD_TOTAL_MS, start: performance.now(), timerId: null, purpose };
    state.ad = ad;
    ui.adOverlay.hidden = false;
    ui.adNote.textContent =
      purpose === 'streak'
        ? '끝나면 끊긴 스트릭을 바로 되살릴 수 있어요.'
        : '끝나면 방금 틀린 문제부터 다시 이어서 풀 수 있어요.';
    updateMockAdUI(0);
    ad.timerId = window.setInterval(mockAdTick, 80);
    try {
      ui.adCancel.focus({ preventScroll: true });
    } catch {
      /* 포커스 이동은 부가 기능이라 실패해도 무시해요. */
    }
  }

  function updateMockAdUI(progress: number): void {
    const p = Math.max(0, Math.min(1, progress));
    ui.adBarFill.style.width = (p * 100).toFixed(1) + '%';
    const remainMs = Math.max(0, MOCK_AD_TOTAL_MS - p * MOCK_AD_TOTAL_MS);
    ui.adBar.setAttribute('aria-valuenow', String(Math.min(3, Math.ceil(remainMs / 1000))));
    if (p >= 1) {
      ui.adCountText.textContent = '보상 지급! 바로 이동합니다…';
    } else {
      ui.adCountText.innerHTML =
        '광고를 보고 있어요… <strong>' + Math.ceil(remainMs / 1000) + '</strong>초 남음';
    }
  }

  function mockAdTick(): void {
    const ad = state.ad;
    if (!ad) return;
    const p = (performance.now() - ad.start) / ad.total;
    updateMockAdUI(p);
    if (p >= 1) {
      const purpose = ad.purpose;
      closeMockAd();
      if (purpose === 'streak') completeStreakRepair();
      else completeRevive('부활 완료! 이어서 풀어 보세요.');
    }
  }

  function closeMockAd(): void {
    if (state.ad && state.ad.timerId !== null) clearInterval(state.ad.timerId);
    state.ad = null;
    ui.adOverlay.hidden = true;
  }

  function cancelMockAd(): void {
    if (!state.ad) return;
    const purpose = state.ad.purpose;
    closeMockAd();
    showToast(
      purpose === 'streak'
        ? '광고를 그만 봤어요. 스트릭은 아직 복구할 수 있어요.'
        : '광고를 그만 봤어요. 다시 부활하거나 결과를 볼 수 있어요.',
    );
  }

  function completeRevive(message: string): void {
    const s = activeSession();
    if (!s) return;
    s.phase = 'answering';
    s.feedbackKind = null;
    s.selected = null;
    s.streak = s.streakBeforeWrong;
    s.timeLeft = TIME_LIMIT;
    renderActive();
    if (s.mode === 'infinite') startTimer(s);
    showToast(message);
  }

  function completeStreakRepair(): void {
    if (saved.pendingBrokenStreak <= 0) return;
    const restored = saved.pendingBrokenStreak;
    saved.streakDays = restored;
    saved.lastActiveDate = kstDashDate(-1); // 어제 출석한 것으로 이어 줘요.
    saved.pendingBrokenStreak = 0;
    saveStreak(saved);
    const msgs = evaluateRewards();
    playSound('badge');
    haptic([20, 40, 20]);
    renderActive();
    const tail = '🔥 ' + restored + '일 스트릭을 되살렸어요! 오늘 퀴즈를 풀면 ' + (restored + 1) + '일';
    showToast(msgs.length > 0 ? tail + ' · ' + msgs.join(' · ') : tail);
  }

  /* ───────────── 공유하기 ───────────── */
  async function shareResult(): Promise<void> {
    const s = activeSession();
    if (!s || !s.finished) return;
    const grade = gradeFor(s);
    const total = s.ids.length;
    const top = estimatedTopPercent(resultRatio(s));
    const scoreText =
      s.mode === 'infinite' ? s.correct + '문제 정답' : total + '문제 중 ' + s.correct + '문제 정답';
    const text =
      '이 퀴즈 몰라서 연 ' +
      Math.round(s.savedWon).toLocaleString('ko-KR') +
      '원 날릴 뻔… 😱\n' +
      '[생활경제 OX 퀴즈] ' +
      grade.name +
      ' 등급 달성! ' +
      scoreText +
      ' · 예상 상위 ' +
      top +
      '% (재미로 보는 추정)\n' +
      '하루 1분, 너도 풀어 봐 💸';

    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: '생활경제 OX 퀴즈 결과', text });
        return;
      }
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
      if (name === 'AbortError') return;
      // 공유 시트를 못 열면 클립보드 복사로 이어서 시도해요.
    }

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast('결과를 복사했어요. 붙여넣기로 공유해 보세요!');
        return;
      }
    } catch {
      /* 클립보드 권한이 없으면 아래 레거시 방법으로 시도해요. */
    }

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      if (ok) {
        showToast('결과를 복사했어요. 붙여넣기로 공유해 보세요!');
        return;
      }
    } catch {
      /* 무시 */
    }
    showToast('공유를 열 수 없어요: ' + text);
  }

  /* ───────────── 공용 UI ───────────── */
  function showToast(msg: string): void {
    ui.toast.textContent = msg;
    ui.toast.classList.add('show');
    if (state.toastTimer !== null) clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      ui.toast.classList.remove('show');
    }, 2400);
  }

  function scrollTopSmooth(): void {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  }

  function toggleMute(): void {
    saved.muted = !saved.muted;
    setSoundMuted(saved.muted);
    saveMuted(saved);
    renderHeader();
    if (!saved.muted) playSound('tap');
    showToast(saved.muted ? '효과음을 껐어요' : '효과음을 켰어요');
  }

  function applyTheme(id: ThemeId): void {
    const def = THEME_DEFS.find((t) => t.id === id);
    if (!def) return;
    if (saved.unlockedThemes.indexOf(id) === -1) {
      showToast('아직 잠긴 테마예요. 조건: ' + def.condText);
      return;
    }
    if (saved.theme === id) return;
    saved.theme = id;
    saveThemeState(saved);
    document.documentElement.setAttribute('data-theme', id);
    playSound('tap');
    haptic(10);
    renderActive();
    showToast(def.name + ' 테마를 적용했어요');
  }

  /* ───────────── 초기화 ───────────── */
  function init(): void {
    ensureMonthly(saved, kstMonthKey());
    refreshStreakStatus();
    evaluateRewards();

    ui.tabToday.addEventListener('click', () => switchTab('today'));
    ui.tabPacks.addEventListener('click', () => switchTab('packs'));
    ui.tabInfinite.addEventListener('click', () => switchTab('infinite'));
    ui.tabTips.addEventListener('click', () => switchTab('tips'));
    ui.btnMute.addEventListener('click', toggleMute);
    ui.oxBtnO.addEventListener('click', () => answer('O'));
    ui.oxBtnX.addEventListener('click', () => answer('X'));
    ui.adCancel.addEventListener('click', cancelMockAd);
    ui.btnRetry.addEventListener('click', retryCurrent);
    ui.btnAlt.addEventListener('click', altAction);
    ui.btnInfinite.addEventListener('click', startInfinite);
    ui.btnShare.addEventListener('click', () => {
      void shareResult();
    });
    ui.btnIssue.addEventListener('click', startIssue);
    ui.btnStreakRepair.addEventListener('click', openStreakRepairAd);
    ui.btnWrongNote.addEventListener('click', startReview);
    ui.btnReviewStart.addEventListener('click', startReview);
    ui.btnPackExit.addEventListener('click', exitPackToList);

    ui.packGrid.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const card = target ? target.closest<HTMLElement>('[data-pack]') : null;
      if (!card) return;
      const cat = card.getAttribute('data-pack') || '';
      if (isCategoryId(cat)) startPack(cat);
    });

    ui.tipsSubTabs.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target ? target.closest<HTMLElement>('[data-sub]') : null;
      if (!btn) return;
      const sub = btn.getAttribute('data-sub');
      if (sub === 'tips' || sub === 'season' || sub === 'theme') {
        state.tipsSub = sub;
        playSound('tap');
        haptic(8);
        renderTips();
      }
    });

    ui.catFilter.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const chip = target ? target.closest<HTMLElement>('[data-cat]') : null;
      if (!chip) return;
      const cat = chip.getAttribute('data-cat') || '';
      state.tipFilter = cat === 'all' ? 'all' : isCategoryId(cat) ? cat : 'all';
      playSound('tap');
      renderTipsList();
    });

    ui.themeGrid.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target ? target.closest<HTMLElement>('[data-theme-pick]') : null;
      if (!btn) return;
      const pick = btn.getAttribute('data-theme-pick');
      if (pick === 'blue' || pick === 'mint' || pick === 'gold') applyTheme(pick);
    });

    document.addEventListener('keydown', (e) => {
      if (state.ad) {
        if (e.key === 'Escape') cancelMockAd();
        return;
      }
      if (state.tab === 'tips') return;
      const s = activeSession();
      if (!s || s.finished) return;
      const k = (e.key || '').toLowerCase();
      if (s.phase === 'answering') {
        if (k === 'o' || k === '1' || e.key === 'ArrowLeft') {
          e.preventDefault();
          answer('O');
        } else if (k === 'x' || k === '0' || e.key === 'ArrowRight') {
          e.preventDefault();
          answer('X');
        }
      } else if (s.phase === 'feedback' && e.key === 'Enter') {
        const nextBtn = document.getElementById('btnNext');
        if (nextBtn) {
          e.preventDefault();
          nextBtn.click();
        }
      }
    });

    document.addEventListener('visibilitychange', () => {
      const s = activeSession();
      if (!s || s.mode !== 'infinite') return;
      if (document.hidden) {
        stopTimer(s);
      } else if (state.tab === 'infinite' && s.phase === 'answering' && !s.finished) {
        updateTimerUI(s);
        startTimer(s);
      }
    });

    window.addEventListener(
      'pagehide',
      () => {
        rewardAd.dispose();
      },
      { once: true },
    );

    state.sessions.today = createDailySession();
    rewardAd.preload();
    renderActive();
  }

  init();
}
