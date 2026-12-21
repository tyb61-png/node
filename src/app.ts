import { ALL_IDS, DAILY_SETS, QMAP, QUESTIONS, TIME_LIMIT } from './questions';
import {
  loadSavedState,
  saveStreakBest,
  saveTimeAttackBest,
  saveTotalCorrect,
  saveTotalPlayed,
  saveUnlockedTips,
  unlockedSize,
} from './storage';
import { createRewardAdController } from './reward-ad';
import type {
  Choice,
  FeedbackKind,
  Grade,
  Question,
  Session,
  SessionMode,
  TabId,
} from './types';

interface RenderOptions {
  animate?: boolean;
}

interface MockAdState {
  total: number;
  start: number;
  timerId: number | null;
}

interface AppState {
  tab: TabId;
  sessions: { daily: Session | null; infinite: Session | null };
  lastStreak: number;
  ad: MockAdState | null;
  toastTimer: number | null;
}

const MOCK_AD_TOTAL_MS = 3000;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} 요소를 찾을 수 없어요.`);
  return el as T;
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

function kstDateString(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return (
    '' +
    d.getUTCFullYear() +
    ('0' + (d.getUTCMonth() + 1)).slice(-2) +
    ('0' + d.getUTCDate()).slice(-2)
  );
}

function dailySetIndex(): number {
  const s = kstDateString();
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += Number(s.charAt(i)) || 0;
  return sum % DAILY_SETS.length;
}

function createSession(mode: SessionMode): Session {
  let ids: string[];
  if (mode === 'daily') {
    ids = DAILY_SETS[dailySetIndex()].map((i) => QUESTIONS[i].id);
  } else {
    ids = shuffle(ALL_IDS.slice());
  }
  return {
    mode,
    ids,
    idx: 0,
    step: 1, // 무한 타임어택: 이번 판에서 몇 번째 문제인지
    correct: 0,
    streak: 0,
    maxStreak: 0,
    streakBeforeWrong: 0,
    selected: null,
    phase: 'answering', // answering | feedback
    feedbackKind: null, // correct | wrong | timeout
    qCounted: false,
    learned: [],
    finished: false,
    timeLeft: TIME_LIMIT,
    timerEndsAt: 0,
    timerId: null,
    timerRunning: false,
  };
}

export function startApp(): void {
  /* ───────────── DOM 참조 ───────────── */
  const ui = {
    streakBadge: byId<HTMLDivElement>('streakBadge'),
    streakNum: byId<HTMLElement>('streakNum'),
    tabDaily: byId<HTMLButtonElement>('tab-daily'),
    tabInfinite: byId<HTMLButtonElement>('tab-infinite'),
    tabTips: byId<HTMLButtonElement>('tab-tips'),

    quizView: byId<HTMLElement>('quizView'),
    modeLabel: byId<HTMLElement>('modeLabel'),
    qCounter: byId<HTMLElement>('qCounter'),
    progressDots: byId<HTMLDivElement>('progressDots'),
    timerWrap: byId<HTMLDivElement>('timerWrap'),
    timerNum: byId<HTMLElement>('timerNum'),
    timerFill: byId<HTMLDivElement>('timerFill'),
    qCat: byId<HTMLElement>('qCat'),
    qNum: byId<HTMLElement>('qNum'),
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
    statBest: byId<HTMLElement>('statBest'),
    statRunBest: byId<HTMLElement>('statRunBest'),
    statTips: byId<HTMLElement>('statTips'),
    learnedCount: byId<HTMLElement>('learnedCount'),
    learnedList: byId<HTMLDivElement>('learnedList'),
    btnRetry: byId<HTMLButtonElement>('btnRetry'),
    btnInfinite: byId<HTMLButtonElement>('btnInfinite'),

    tipsView: byId<HTMLElement>('tipsView'),
    tipsCount: byId<HTMLElement>('tipsCount'),
    tipsPlayed: byId<HTMLElement>('tipsPlayed'),
    tipsBest: byId<HTMLElement>('tipsBest'),
    tipsGrid: byId<HTMLDivElement>('tipsGrid'),

    adOverlay: byId<HTMLDivElement>('adOverlay'),
    adCancel: byId<HTMLButtonElement>('adCancel'),
    adCountText: byId<HTMLElement>('adCountText'),
    adBar: byId<HTMLDivElement>('adBar'),
    adBarFill: byId<HTMLDivElement>('adBarFill'),
    toast: byId<HTMLDivElement>('toast'),
  };

  /* ───────────── 저장된 기록 ───────────── */
  const saved = loadSavedState();

  /* ───────────── 상태 ───────────── */
  const state: AppState = {
    tab: 'daily', // daily | infinite | tips
    sessions: { daily: null, infinite: null },
    lastStreak: 0,
    ad: null,
    toastTimer: null,
  };

  /* ───────────── 리워드 광고 컨트롤러 ───────────── */
  const rewardAd = createRewardAdController({
    onReward: () => {
      completeRevive('부활 완료! 이어서 풀어 보세요.');
    },
    onDismissed: () => {
      showToast('광고를 그만 봤어요. 다시 부활하거나 결과를 볼 수 있어요.');
    },
    onUnavailable: () => {
      showToast('지금은 광고를 볼 수 없어요. 잠시 후 다시 시도해 주세요.');
    },
  });

  function activeSession(): Session | null {
    const tab = state.tab;
    if (tab === 'tips') return null;
    return state.sessions[tab];
  }

  function currentQuestion(s: Session): Question {
    return QMAP[s.ids[s.idx]];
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

  /* ───────────── 화면 렌더 ───────────── */
  function updateStreakBadge(session: Session | null, showTips: boolean): void {
    let streak = 0;
    if (showTips) {
      streak = state.lastStreak;
    } else if (session) {
      streak = session.finished ? session.maxStreak : session.streak;
      state.lastStreak = streak;
    }
    const prev = Number(ui.streakBadge.getAttribute('data-streak') || '0');
    ui.streakNum.textContent = String(streak);
    ui.streakBadge.setAttribute('data-streak', String(streak));
    if (streak > prev) {
      ui.streakBadge.classList.remove('bump');
      void ui.streakBadge.offsetWidth;
      ui.streakBadge.classList.add('bump');
    }
  }

  function renderActive(opts: RenderOptions = {}): void {
    const tabs: Array<[TabId, HTMLButtonElement]> = [
      ['daily', ui.tabDaily],
      ['infinite', ui.tabInfinite],
      ['tips', ui.tabTips],
    ];
    tabs.forEach(([t, btn]) => {
      btn.setAttribute('aria-selected', state.tab === t ? 'true' : 'false');
    });

    const tab = state.tab;
    const session = tab === 'tips' ? null : state.sessions[tab];
    const showTips = tab === 'tips';
    const showResult = !!session && session.finished;

    ui.quizView.hidden = showTips || showResult;
    ui.resultView.hidden = showTips || !showResult;
    ui.tipsView.hidden = !showTips;

    updateStreakBadge(session, showTips);

    if (showTips) {
      renderTips();
      return;
    }
    if (showResult && session) {
      renderResult(session);
      return;
    }
    if (session) renderQuiz(session, opts);
  }

  function renderQuiz(s: Session, opts: RenderOptions): void {
    const q = currentQuestion(s);
    const isInfinite = s.mode === 'infinite';
    const total = s.ids.length;

    ui.modeLabel.textContent = isInfinite ? '무한 타임어택' : '오늘의 짠테크 OX 퀴즈';
    ui.qCounter.textContent = isInfinite ? s.step + '번째 문제' : s.idx + 1 + '/' + total;

    ui.timerWrap.hidden = !isInfinite;

    if (isInfinite) {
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

    ui.qCat.textContent = q.cat;
    ui.qNum.textContent = isInfinite ? 'Q' + s.step : 'Q' + (s.idx + 1);
    ui.qText.textContent = q.q;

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
      sub = '정답은 ' + q.answer + '예요 · ' + (saved.unlocked[q.id] ? '절약 팁이 도감에 저장됐어요' : '');
      icon = 'check-circle';
    } else if (kind === 'timeout') {
      title = '시간 초과!';
      sub = '정답은 ' + q.answer + '예요';
      icon = 'alert-circle';
      note = '광고를 보고 부활하면 이 문제부터 다시 이어서 풀 수 있어요.';
    } else {
      title = '아쉬워요!';
      sub = '정답은 ' + q.answer + '예요';
      icon = 'alert-circle';
      note = '광고를 보고 부활하면 이 문제부터 다시 이어서 풀 수 있어요.';
    }

    if (!isCorrect) {
      // 부활 버튼을 누르기 전에 리워드 광고를 미리 불러와 둬요. (SDK 미지원 환경에서는 동작하지 않아요.)
      rewardAd.preload();
    }

    const isDailyLast = s.mode === 'daily' && s.idx === s.ids.length - 1;
    const nextLabel = isDailyLast ? '결과 보기' : '다음 문제';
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

    const tipsHtml = q.tips.map((t) => '<li>' + t + '</li>').join('');
    fb.innerHTML =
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
      sub +
      '</p>' +
      '</div>' +
      '</div>' +
      '<div class="tip-box">' +
      '<p class="tip-label">짠테크 TIP · ' +
      q.cat +
      '</p>' +
      '<p class="tip-title">' +
      q.title +
      '</p>' +
      '<ol class="tip-lines">' +
      tipsHtml +
      '</ol>' +
      '</div>' +
      (note ? '<p class="fb-note">' + note + '</p>' : '') +
      '<div class="fb-actions">' +
      actions +
      '</div>';

    const nextBtn = document.getElementById('btnNext');
    if (nextBtn) nextBtn.addEventListener('click', onNext);
    const revBtn = document.getElementById('btnRevive');
    if (revBtn) revBtn.addEventListener('click', openAd);
    const stopBtn = document.getElementById('btnStop');
    if (stopBtn) stopBtn.addEventListener('click', onStop);

    if (opts.animate) {
      fb.classList.remove('fade');
      void fb.offsetWidth;
      fb.classList.add('fade');
    }
  }

  function renderResult(s: Session): void {
    const grade = gradeFor(s);
    const isDaily = s.mode === 'daily';

    ui.resultKicker.textContent = isDaily ? '오늘의 5문제 · 결과' : '무한 타임어택 · 결과';
    if (isDaily) {
      const total = s.ids.length;
      ui.heroScore.innerHTML = s.correct + '<span class="hero-unit">/' + total + '</span>';
      ui.heroSub.textContent =
        total +
        '문제 중 ' +
        s.correct +
        '문제를 맞혔어요 · 정답률 ' +
        Math.round((s.correct / total) * 100) +
        '%';
    } else {
      ui.heroScore.innerHTML = s.correct + '<span class="hero-unit">문제 정답</span>';
      ui.heroSub.textContent =
        '이번 판 최고 연속 ' + s.maxStreak + '문제 · 역대 최고 ' + saved.taBest + '문제';
    }
    ui.heroGrade.textContent = grade.name;
    ui.gradeDesc.textContent = grade.desc;

    ui.statBest.textContent = String(saved.best);
    ui.statRunBest.textContent = String(s.maxStreak);
    ui.statTips.textContent = unlockedSize(saved) + '/' + QUESTIONS.length;

    const list = ui.learnedList;
    ui.learnedCount.textContent = s.learned.length + '개';
    if (!s.learned.length) {
      list.innerHTML =
        '<p class="empty-note">이번 판에서 맞힌 문제가 없어요. 위에 정리된 팁을 읽고 다시 도전해 보세요.</p>';
    } else {
      list.innerHTML = s.learned
        .map((id) => {
          const q = QMAP[id];
          const tips = q.tips.map((t) => '<li>' + t + '</li>').join('');
          return (
            '<div class="learned-item">' +
            '<div class="learned-head"><span class="cat">' +
            q.cat +
            '</span><span class="learned-title">' +
            q.title +
            '</span></div>' +
            '<ol class="tip-lines">' +
            tips +
            '</ol>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  function renderTips(): void {
    ui.tipsCount.textContent = unlockedSize(saved) + '/' + QUESTIONS.length;
    ui.tipsPlayed.textContent = saved.played + '문제';
    ui.tipsBest.textContent = String(saved.best);

    ui.tipsGrid.innerHTML = QUESTIONS.map((q, i) => {
      if (saved.unlocked[q.id]) {
        const tips = q.tips.map((t) => '<li>' + t + '</li>').join('');
        return (
          '<article class="tip-card">' +
          '<div class="tip-head"><span class="cat">' +
          q.cat +
          '</span><span class="tip-no">Q' +
          (i + 1) +
          '</span></div>' +
          '<h3 class="tip-title">' +
          q.title +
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
        '<p class="lock-sub">Q' +
        (i + 1) +
        ' · ' +
        q.cat +
        ' · 문제를 맞히면 열려요</p>' +
        '</div>' +
        '</div>' +
        '</article>'
      );
    }).join('');
  }

  function gradeFor(s: Session): Grade {
    const n = s.correct;
    if (s.mode === 'daily') {
      if (n >= 5) return { name: '짠테크 마스터', desc: '오늘의 5문제 만점! 생활경제 달인이에요.' };
      if (n === 4) return { name: '알뜰 고수', desc: '한 문제만 더 맞히면 만점이에요.' };
      if (n === 3) return { name: '절약 중수', desc: '절약 감각이 제법 좋아요. 도감에서 팁을 더 챙겨 보세요.' };
      if (n === 2) return { name: '절약 새싹', desc: '조금만 더 하면 알뜰 고수예요.' };
      return { name: '지갑 새내기', desc: '오늘 읽은 팁부터 하나씩 써먹어 보세요.' };
    }
    if (n >= 12) return { name: '짠테크 마스터', desc: '무한 타임어택을 완벽에 가깝게 통과했어요!' };
    if (n >= 8) return { name: '알뜰 고수', desc: '10초 안에 척척, 절약 감각이 좋아요.' };
    if (n >= 5) return { name: '절약 중수', desc: '점점 빨라지고 있어요. 한 번 더 도전해 보세요.' };
    if (n >= 3) return { name: '절약 새싹', desc: '틀린 팁을 읽고 다시 도전하면 더 늘어요.' };
    return { name: '지갑 새내기', desc: '천천히 해도 괜찮아요. 오늘의 5문제로 몸풀기!' };
  }

  /* ───────────── 퀴즈 진행 ───────────── */
  function answer(choice: Choice): void {
    const s = activeSession();
    if (!s || s.finished || s.phase !== 'answering') return;
    stopTimer(s);
    const q = currentQuestion(s);
    s.selected = choice;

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
      const isNew = !saved.unlocked[q.id];
      if (isNew) {
        saved.unlocked[q.id] = true;
        saveUnlockedTips(saved);
      }
      if (s.learned.indexOf(q.id) === -1) s.learned.push(q.id);
      s.phase = 'feedback';
      s.feedbackKind = 'correct';
      renderActive({ animate: true });
      if (isNew) showToast('새 절약 팁이 도감에 저장됐어요');
    } else {
      s.streakBeforeWrong = s.streak;
      s.streak = 0;
      s.phase = 'feedback';
      s.feedbackKind = 'wrong';
      renderActive({ animate: true });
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
    s.streakBeforeWrong = s.streak;
    s.streak = 0;
    s.phase = 'feedback';
    s.feedbackKind = 'timeout';
    renderActive({ animate: true });
  }

  function onNext(): void {
    const s = activeSession();
    if (!s) return;
    advance(s);
  }

  function advance(s: Session): void {
    stopTimer(s);
    if (s.mode === 'daily') {
      if (s.idx >= s.ids.length - 1) {
        finishSession(s);
        return;
      }
      s.idx += 1;
    } else {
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
    renderActive();
    scrollTopSmooth();
  }

  function onStop(): void {
    const s = activeSession();
    if (s) finishSession(s);
  }

  function switchTab(tab: TabId): void {
    if (tab === state.tab) return;
    const prev = activeSession();
    if (prev) stopTimer(prev);
    state.tab = tab;
    if (tab === 'infinite' && !state.sessions.infinite) state.sessions.infinite = createSession('infinite');
    if (tab === 'daily' && !state.sessions.daily) state.sessions.daily = createSession('daily');
    renderActive();
    scrollTopSmooth();
  }

  function retryCurrent(): void {
    const mode: SessionMode = state.tab === 'infinite' ? 'infinite' : 'daily';
    const old = state.sessions[mode];
    if (old) stopTimer(old);
    state.sessions[mode] = createSession(mode);
    renderActive();
    scrollTopSmooth();
  }

  function startInfinite(): void {
    const old = state.sessions.infinite;
    if (old) stopTimer(old);
    state.sessions.infinite = createSession('infinite');
    state.tab = 'infinite';
    renderActive();
    scrollTopSmooth();
  }

  /* ───────────── 오답 부활 (리워드 광고 / 모의 광고 체험) ───────────── */
  function openAd(): void {
    const s = activeSession();
    if (!s || s.phase !== 'feedback' || s.feedbackKind === 'correct') return;
    if (state.ad) return;

    // [리워드 광고 훅 연결 지점]
    // 토스 앱처럼 앱인토스 SDK 광고를 지원하는 환경에서는 실제 리워드 광고를 보여주고,
    // 지원하지 않는 환경(로컬 브라우저 등)에서는 3초 모의 광고 체험으로 대체해요.
    if (rewardAd.isSupported()) {
      rewardAd.show();
      return;
    }
    openMockAd();
  }

  function openMockAd(): void {
    const ad: MockAdState = { total: MOCK_AD_TOTAL_MS, start: performance.now(), timerId: null };
    state.ad = ad;
    ui.adOverlay.hidden = false;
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
      ui.adCountText.textContent = '부활 완료! 문제로 돌아갑니다…';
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
      closeMockAd();
      completeRevive('부활 완료! 이어서 풀어 보세요.');
    }
  }

  function closeMockAd(): void {
    if (state.ad && state.ad.timerId !== null) clearInterval(state.ad.timerId);
    state.ad = null;
    ui.adOverlay.hidden = true;
  }

  function cancelMockAd(): void {
    if (!state.ad) return;
    closeMockAd();
    showToast('광고를 그만 봤어요. 다시 부활하거나 결과를 볼 수 있어요.');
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

  /* ───────────── 공용 UI ───────────── */
  function showToast(msg: string): void {
    ui.toast.textContent = msg;
    ui.toast.classList.add('show');
    if (state.toastTimer !== null) clearTimeout(state.toastTimer);
    state.toastTimer = window.setTimeout(() => {
      ui.toast.classList.remove('show');
    }, 2200);
  }

  function scrollTopSmooth(): void {
    try {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      window.scrollTo(0, 0);
    }
  }

  /* ───────────── 초기화 ───────────── */
  function init(): void {
    ui.tabDaily.addEventListener('click', () => switchTab('daily'));
    ui.tabInfinite.addEventListener('click', () => switchTab('infinite'));
    ui.tabTips.addEventListener('click', () => switchTab('tips'));
    ui.oxBtnO.addEventListener('click', () => answer('O'));
    ui.oxBtnX.addEventListener('click', () => answer('X'));
    ui.adCancel.addEventListener('click', cancelMockAd);
    ui.btnRetry.addEventListener('click', retryCurrent);
    ui.btnInfinite.addEventListener('click', startInfinite);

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

    state.sessions.daily = createSession('daily');
    rewardAd.preload();
    renderActive();
  }

  init();
}
