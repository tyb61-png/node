import { Ads } from '@apps-in-toss/web-framework';

/**
 * ──────────────────────────────────────────────────────────────────────────
 * [리워드 광고 연결 지점]
 *
 * 오답 부활 버튼을 누르면 이 모듈이 앱인토스 WebView SDK(3.x)의 통합 광고 API
 * (`Ads.loadFullScreenAd` → `Ads.showFullScreenAd`)를 호출해요.
 *
 * 1) 광고 그룹 ID
 *    - 지금 값은 앱인토스 공식 테스트용 리워드 광고 ID예요. (`ait-ad-test-rewarded-id`)
 *    - 출시 전 콘솔 > 인앱 광고에서 발급받은 '리워드 광고' 그룹 ID로 바꿔 주세요.
 *    - 실제 광고 ID로 테스트하면 정책 위반으로 불이익을 받을 수 있어요.
 * 2) 지급 조건
 *    - `userEarnedReward` 이벤트를 받았을 때만 부활(보상)을 지급해요.
 *    - `dismissed` / `failedToShow` / `onError`에서는 보상을 지급하지 않아요.
 * 3) 지원하지 않는 환경
 *    - 토스 앱 밖(로컬 브라우저, devtools의 광고 mock이 꺼진 환경 등)에서는
 *      `isSupported()`가 false를 반환하고, app.ts가 3초 모의 광고 체험으로 대체해요.
 * 4) 광고가 없어도 기본 기능은 항상 동작해야 해요. (앱인토스 인앱 광고 가이드)
 * ──────────────────────────────────────────────────────────────────────────
 */
export const REWARDED_AD_GROUP_ID = 'ait-ad-test-rewarded-id';

export interface RewardAdCallbacks {
  /** 광고를 끝까지 시청해 보상을 받았을 때 (부활 지급 시점) */
  onReward: () => void;
  /** 광고를 중간에 닫아 보상을 받지 못했을 때 */
  onDismissed: () => void;
  /** 광고를 지원하지 않거나, 아직 로드되지 않았거나, 표시에 실패했을 때 */
  onUnavailable: () => void;
}

export interface RewardAdController {
  isSupported: () => boolean;
  preload: () => void;
  show: () => void;
  dispose: () => void;
}

export function createRewardAdController(callbacks: RewardAdCallbacks): RewardAdController {
  let loaded = false;
  let loading = false;
  let disposed = false;
  let unregisterLoad: (() => void) | null = null;
  let unregisterShow: (() => void) | null = null;

  function isSupported(): boolean {
    try {
      return Ads.loadFullScreenAd.isSupported() && Ads.showFullScreenAd.isSupported();
    } catch {
      return false;
    }
  }

  function clearLoad(): void {
    if (!unregisterLoad) return;
    try {
      unregisterLoad();
    } catch {
      /* 이미 해제된 구독이어도 무시해요. */
    }
    unregisterLoad = null;
  }

  function clearShow(): void {
    if (!unregisterShow) return;
    try {
      unregisterShow();
    } catch {
      /* 이미 해제된 구독이어도 무시해요. */
    }
    unregisterShow = null;
  }

  /** 다음 광고를 미리 불러와요. (load → show → load → show 패턴) */
  function preload(): void {
    if (disposed || loading || loaded || !isSupported()) return;
    loading = true;
    clearLoad();
    try {
      unregisterLoad = Ads.loadFullScreenAd({
        options: { adGroupId: REWARDED_AD_GROUP_ID },
        onEvent: (event) => {
          if (event.type === 'loaded') {
            loaded = true;
            loading = false;
            clearLoad();
          }
        },
        onError: () => {
          loaded = false;
          loading = false;
          clearLoad();
        },
      });
    } catch {
      loaded = false;
      loading = false;
    }
  }

  /** 미리 불러온 리워드 광고를 보여주고, `userEarnedReward`일 때만 보상을 지급해요. */
  function show(): void {
    if (disposed || !isSupported() || !loaded) {
      callbacks.onUnavailable();
      if (!disposed) preload();
      return;
    }

    loaded = false;
    let rewarded = false;
    clearShow();

    try {
      unregisterShow = Ads.showFullScreenAd({
        options: { adGroupId: REWARDED_AD_GROUP_ID },
        onEvent: (event) => {
          switch (event.type) {
            case 'userEarnedReward':
              rewarded = true;
              callbacks.onReward();
              break;
            case 'dismissed':
              clearShow();
              if (!rewarded) callbacks.onDismissed();
              preload();
              break;
            case 'failedToShow':
              clearShow();
              if (!rewarded) callbacks.onUnavailable();
              preload();
              break;
            default:
              break;
          }
        },
        onError: () => {
          clearShow();
          if (!rewarded) callbacks.onUnavailable();
          preload();
        },
      });
    } catch {
      if (!rewarded) callbacks.onUnavailable();
    }
  }

  function dispose(): void {
    disposed = true;
    clearLoad();
    clearShow();
  }

  return { isSupported, preload, show, dispose };
}
