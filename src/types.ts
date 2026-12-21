export type Choice = 'O' | 'X';

export type TabId = 'daily' | 'infinite' | 'tips';

export type SessionMode = 'daily' | 'infinite';

export type FeedbackKind = 'correct' | 'wrong' | 'timeout';

export type SessionPhase = 'answering' | 'feedback';

export interface Question {
  id: string;
  cat: string;
  title: string;
  answer: Choice;
  q: string;
  tips: [string, string, string];
}

export interface Session {
  mode: SessionMode;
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

export interface SavedState {
  best: number;
  played: number;
  totalCorrect: number;
  taBest: number;
  unlocked: Record<string, boolean>;
}
