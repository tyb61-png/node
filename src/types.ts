export type Choice = 'O' | 'X';

export type CategoryId = 'tax' | 'telecom' | 'finance' | 'welfare' | 'housing' | 'frugal';

export type TabId = 'today' | 'packs' | 'infinite' | 'tips';

export type SessionMode = 'daily' | 'issue' | 'infinite' | 'pack' | 'review';

export type FeedbackKind = 'correct' | 'wrong' | 'timeout';

export type SessionPhase = 'answering' | 'feedback';

/** 정답 직후 1탭 공감 반응 */
export type Reaction = 'shy' | 'know';

export type ThemeId = 'blue' | 'mint' | 'gold';

export type TipsSubTab = 'tips' | 'season' | 'theme';

export interface CategoryDef {
  id: CategoryId;
  label: string;
  icon: string;
  tagline: string;
}

export interface Question {
  id: string;
  cat: CategoryId;
  title: string;
  answer: Choice;
  q: string;
  tips: [string, string, string];
  /** 이 팁을 실천했을 때 기대되는 예상 연간 절약 금액(원, 참고용 추정치) */
  savedAmount: number;
  /** 참고 정답률(25~88 사이 정수) — 실제 서버 통계가 아닌 참고용 추정치 */
  correctRate: number;
  /** 상황극 카드(영수증·카톡 알림·고지서 등)로 보여줄 문항인지 */
  isScenario: boolean;
  scenarioLabel?: string;
  scenarioMeta?: string;
  /** 특정 월(1~12)에 특히 챙겨야 하는 이슈 문항 */
  seasonMonths?: number[];
}

export interface Session {
  mode: SessionMode;
  /** 화면 표시용 라벨(팩 이름·오답 노트 등) */
  label: string;
  /** 주제팩 세션일 때 주제 ID */
  cat: CategoryId | null;
  ids: string[];
  idx: number;
  /** 무한 타임어택: 이번 판에서 몇 번째 문제인지 */
  step: number;
  correct: number;
  streak: number;
  maxStreak: number;
  streakBeforeWrong: number;
  selected: Choice | null;
  phase: SessionPhase;
  feedbackKind: FeedbackKind | null;
  qCounted: boolean;
  learned: string[];
  /** 이번 판에서 맞힌 문항들의 savedAmount 합(원) */
  savedWon: number;
  /** 마지막 정답에서 저금통에 넣은 금액(원) */
  lastGain: number;
  /** 마지막 정답이 처음 배우는 팁이었는지(신규 적립 여부) */
  lastGainNew: boolean;
  finished: boolean;
  timeLeft: number;
  timerEndsAt: number;
  timerId: number | null;
  timerRunning: boolean;
}

export interface Grade {
  name: string;
  desc: string;
}

export interface MonthlyState {
  /** KST YYYY-MM */
  month: string;
  /** 출석한 날짜(YYYY-MM-DD) 목록 */
  attendDates: string[];
  /** 이번 달 맞힌 문제 수 */
  correctCount: number;
}

export interface SavedState {
  /* v1 그대로 유지 */
  best: number;
  played: number;
  totalCorrect: number;
  taBest: number;
  unlocked: Record<string, boolean>;

  /* v2 신규 */
  piggyBank: number;
  streakDays: number;
  /** 마지막 출석일(KST YYYY-MM-DD), 없으면 '' */
  lastActiveDate: string;
  /** 어제 출석을 놓쳐 끊긴 스트릭 일수(광고 복구 대기). 0이면 정상 */
  pendingBrokenStreak: number;
  /** savedAmount를 처음으로 온전히 적립한 문항 */
  credited: Record<string, boolean>;
  reactions: Record<string, Reaction>;
  /** 오답 노트(틀린 문제 ID 목록) */
  wrongIds: string[];
  /** 오답 노트에서 맞혀서 지운 누적 문제 수 */
  clearedWrong: number;
  monthly: MonthlyState;
  badges: string[];
  unlockedThemes: ThemeId[];
  theme: ThemeId;
  muted: boolean;
  /** 오늘의 이슈 1문제를 맞힌 날짜(YYYY-MM-DD) */
  issueSolvedDate: string;
}
