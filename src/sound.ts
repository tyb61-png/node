/* ───────────── 경량 효과음(Web Audio) + 햅틱 ─────────────
 * 외부 오디오 파일 없이 오실레이터로 짧은 소리를 만들어요.
 * · 첫 사용자 터치 이후에만 AudioContext를 만들어 자동재생 정책을 피해요.
 * · 음소거 설정이 켜져 있으면 아무 소리도 내지 않아요.
 * · 지원하지 않는 환경(구형 WebView 등)에서는 조용히 넘어가요.
 */
export type SoundKind = 'tap' | 'correct' | 'wrong' | 'coin' | 'combo' | 'badge' | 'finish';

let audioCtx: AudioContext | null = null;
let muted = false;

export function setSoundMuted(value: boolean): void {
  muted = value;
}

export function isSoundMuted(): boolean {
  return muted;
}

function getCtx(): AudioContext | null {
  if (muted) return null;
  try {
    if (!audioCtx) {
      const w = window as Window & { webkitAudioContext?: typeof AudioContext };
      const AC: typeof AudioContext | undefined = window.AudioContext || w.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => undefined);
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function tone(freq: number, delaySec: number, durSec: number, type: OscillatorType, peak: number): void {
  const ctx = getCtx();
  if (!ctx) return;
  try {
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + durSec + 0.03);
  } catch {
    /* 소리는 부가 효과라 실패해도 무시해요. */
  }
}

export function playSound(kind: SoundKind): void {
  if (muted) return;
  switch (kind) {
    case 'tap':
      tone(520, 0, 0.05, 'triangle', 0.045);
      break;
    case 'correct':
      tone(660, 0, 0.09, 'sine', 0.085);
      tone(880, 0.075, 0.13, 'sine', 0.085);
      break;
    case 'wrong':
      tone(240, 0, 0.13, 'sawtooth', 0.05);
      tone(175, 0.11, 0.18, 'sawtooth', 0.05);
      break;
    case 'coin':
      tone(1046, 0, 0.05, 'square', 0.03);
      tone(1318, 0.05, 0.09, 'square', 0.03);
      break;
    case 'combo':
      tone(784, 0, 0.07, 'triangle', 0.075);
      tone(988, 0.06, 0.07, 'triangle', 0.075);
      tone(1318, 0.12, 0.15, 'triangle', 0.085);
      break;
    case 'badge':
      tone(880, 0, 0.08, 'sine', 0.08);
      tone(1174, 0.07, 0.08, 'sine', 0.08);
      tone(1568, 0.14, 0.18, 'sine', 0.08);
      break;
    case 'finish':
      tone(523, 0, 0.09, 'sine', 0.075);
      tone(659, 0.09, 0.09, 'sine', 0.075);
      tone(784, 0.18, 0.09, 'sine', 0.075);
      tone(1046, 0.27, 0.2, 'sine', 0.08);
      break;
    default:
      break;
  }
}

/** 진동(햅틱). 지원하지 않는 기기에서는 아무 일도 일어나지 않아요. */
export function haptic(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    /* 무시 */
  }
}
