# 생활경제 OX 퀴즈 (economy-ox-quiz) — 앱인토스 WebView SDK 3.x

`생활경제 OX 퀴즈` 미니앱을 앱인토스(Apps in Toss) WebView SDK 3.x 공식 프로젝트 구조
(Vite + TypeScript + `@apps-in-toss/web-framework` 3.x)로 변환한 프로젝트예요.

- 64개 생활경제 OX 문제(6개 주제: 연말정산·세금 / 통신·구독 / 카드·예적금 / 생활 지원금 / 부동산·월세 / 소비·짠테크)와 3줄 절약 팁 해설, 참고 정답률·예상 연간 절약 환산
- 오늘의 5문제(날짜별 자동 순환) · 이번 달 놓치면 손해 1문제(월별 이슈) · 주제별 팩(주제당 8문제) · 무한 타임어택(10초 제한) · 오답 노트 · 절약 팁 도감
- 가상 저금통(절약 환산 포인트) + 연속 출석 스트릭(1일 ×1.0 · 3일 ×1.2 · 7일 ×1.5 · 14일+ ×2.0) + 광고 보고 스트릭 복구
- 상황극 OX 카드(영수증 · 카톡 알림 · 고지서 · 계약서/등기부등본 느낌), 정답 직후 1탭 공감 반응
- 월간 시즌 미션 3종 + 한정 배지 + 해금형 컬러 테마 3종(기본 블루 · 민트 절약러 · 골드 절약왕)
- 효과음(Web Audio, 음소거 토글)·햅틱, 공유용 한 장 결과 카드(Web Share API → 클립보드 복사)
- 오답 부활: 앱인토스 통합 광고 API(`Ads.loadFullScreenAd` / `Ads.showFullScreenAd`) 리워드 광고 훅 + 미지원 환경용 3초 모의 광고 체험
- `localStorage`에 기록 저장(v1 키와 호환되는 항목별 키 · v2 값은 `v2_` 접두어)

---

## 1. 준비물

- **Node.js 24 LTS 이상** (권장: 최신 24.x LTS)
  - `@apps-in-toss/devtools`와 `ait` CLI가 Node 24 이상을 요구해요.
  - Node.js 설치: <https://nodejs.org/ko> 에서 LTS 설치 파일을 내려받아 실행
- npm (Node.js 설치 시 함께 설치돼요)

설치 확인:

```bash
node -v   # v24.x.x 이상
npm -v
```

---

## 2. PC에서 빌드하고 콘솔에 올리는 순서

압축을 풀면 이 폴더(`economy-ox-quiz/`)가 나와요. 터미널을 열고 이 폴더로 이동한 뒤 순서대로 실행해 주세요.

```bash
# 0) 프로젝트 폴더로 이동
cd economy-ox-quiz

# 1) 패키지 설치 (최초 1회, 잠시 걸려요)
npm install

# 2) 로컬 브라우저에서 테스트 (devtools mock SDK + 플로팅 패널)
npm run dev

# 3) 앱인토스 콘솔 업로드용 번들(.ait) 만들기
npm run build

# 4) (선택) 콘솔 API 키를 설정한 경우 CLI로 바로 배포
npm run deploy
```

### 각 단계에서 일어나는 일

| 단계 | 명령 | 결과 |
| --- | --- | --- |
| 로컬 테스트 | `npm run dev` | Vite 개발 서버가 뜨고 터미널에 `http://localhost:5173` 같은 주소가 표시돼요. 브라우저에서 열면 우측 하단에 devtools 패널이 보여요(광고 mock 상태 등 조작 가능). |
| 빌드 | `npm run build` | `vite build`가 `dist/`에 정적 파일을 만들고, 이어서 `ait build`가 프로젝트 루트에 **`economy-ox-quiz.ait`** 파일을 만들어요. |
| 업로드 | 콘솔 > 앱 출시 > 앱 번들 | 위에서 만든 `economy-ox-quiz.ait` 파일을 업로드해요. |
| 배포(선택) | `npm run deploy` | `ait deploy`가 콘솔 API 키로 번들을 올려요. API 키는 콘솔 워크스페이스 > **키** 메뉴에서 확인해요. |

> `.ait` 파일이 `dist/`처럼 다른 폴더에 있어 보인다면 `economy-ox-quiz` 폴더 루트를 확인해 주세요.
> `npm run build`가 실패하면 먼저 `node -v`가 24 이상인지 확인해 주세요.

### 콘솔에서 QR로 토스 앱 테스트하기

1. 앱 번들(`economy-ox-quiz.ait`)을 업로드해요.
2. 콘솔의 **토스앱 테스트** 버튼으로 QR 코드를 확인하고, 토스 앱에서 스캔해요.
   - 토스 앱 로그인, 워크스페이스 멤버, 만 19세 이상 조건이 필요해요.
   - 테스트 딥링크는 `intoss-private://economy-ox-quiz` 예요. (출시·공유용 주소는 `intoss://economy-ox-quiz`)
3. 테스트를 1회 이상 완료해야 **검토 요청하기**가 가능해요.

---

## 3. 프로젝트 구조

```text
economy-ox-quiz/
├── apps-in-toss.config.ts     # SDK 3.x 설정 (appName, webView, navigationBar, permissions, webBundleDir)
├── vite.config.ts             # Vite + devtools unplugin (개발 서버에서만 활성화)
├── tsconfig.json
├── package.json               # dev / build / deploy 스크립트
├── index.html                 # 화면 마크업 + 인라인 SVG 아이콘 스프라이트 (Vite 진입 HTML)
├── README.md                  # 이 문서
├── CONSOLE_GUIDE.md           # 콘솔 등록 시 복붙할 입력값 가이드
└── src/
    ├── main.ts                # 진입점: style.css 로드 후 startApp()
    ├── app.ts                 # 상태·렌더링·타이머·퀴즈 진행·모의 광고 UI
    ├── questions.ts           # 15개 OX 문제, 3줄 팁, 오늘의 5문제 세트
    ├── storage.ts             # localStorage 저장/불러오기
    ├── reward-ad.ts           # [리워드 광고 훅] 앱인토스 Ads API 래퍼
    ├── types.ts               # TypeScript 타입
    ├── style.css              # 화면 스타일 (라이트 모드 고정)
    └── vite-env.d.ts
```

---

## 4. 리워드 광고 연결 지점

리워드 광고(오답 부활)는 `src/reward-ad.ts`에 연결되어 있어요.

```ts
export const REWARDED_AD_GROUP_ID = 'ait-ad-test-rewarded-id';
```

- 현재 값은 앱인토스 공식 **테스트용 리워드 광고 ID**예요. 개발·테스트 단계에서는 이 값을 그대로 써요.
- **출시 전** 콘솔 > **인앱 광고** 메뉴에서 발급받은 **리워드 광고 그룹 ID**로 이 값만 바꿔 주세요.
- 실제 광고 ID로 테스트하면 정책 위반으로 불이익을 받을 수 있어요.
- 동작 순서: 앱 시작 시·오답 피드백이 뜰 때 `preload()` → 부활 버튼을 누르면 `show()` → `userEarnedReward` 이벤트를 받았을 때만 부활 지급 → 광고가 닫히면 다음 광고를 다시 미리 로드.
- 토스 앱 밖(로컬 브라우저 등 `isSupported()`가 false)에서는 `app.ts`의 **3초 모의 광고 체험**으로 대체돼요.
- 광고가 없거나 실패해도 기본 기능은 그대로 동작해요. (부활 버튼 대신 "그만하고 결과 보기"로 진행 가능)

**배너 광고 연결 지점**: `index.html`의 결과 화면 하단 "배너 광고 영역 (미리보기)" 주석 자리에
`Ads.initializeBanner({ adGroupId })` → `Ads.attachBanner(adGroupId, element)`로 실제 배너를 붙일 수 있어요.
(배너 광고는 화면 상단에 배치하면 안 되고, 스크롤이 있는 화면에서는 중간이나 하단에만 배치해요.)

---

## 5. 앱인토스 비게임 출시 가이드 준수 사항

이 프로젝트는 아래 항목을 지키도록 작성했어요.

- **라이트 모드 고정**: `color-scheme: light` 메타 태그와 CSS, `prefers-color-scheme` 다크 분기 없음
- **뒤로가기 버튼 중복 없음**: 토스 공통 내비게이션 바(`navigationBar.withBackButton: true`)만 사용, 앱 안에 자체 뒤로가기 버튼 없음
- **CSR 방식**: Vite 정적 번들(SPA), SSR 없음
- **외부 네트워크 호출 없음**: 폰트·이미지·스크립트 모두 인라인 SVG/CSS로 내장, `fetch`/외부 URL 없음
- **`alert` / `confirm` / `prompt` 없음**: 안내는 페이지 내 토스트·자체 오버레이로 처리
- **확대·축소 제스처 비활성화**: viewport에 `maximum-scale=1.0, user-scalable=no`
- **권한 요청 없음**: `permissions: []`
- **광고**: 사용자가 "광고 보고 부활하기" 버튼을 눌렀을 때만 리워드 광고 노출, 광고 실패 시에도 기본 기능 동작

---

## 6. 자주 겪는 문제

| 증상 | 확인할 것 |
| --- | --- |
| `npm install`이 Node 버전 오류로 실패 | `node -v`가 24 이상인지 확인하고 Node.js 24 LTS를 설치해요. |
| `npm run build`에서 `appName이 설정되어야 합니다` 오류 | 프로젝트 루트에 `apps-in-toss.config.ts`가 있고 `appName: 'economy-ox-quiz'`인지 확인해요. (`granite.config.ts`는 SDK 3.x에서 쓰지 않아요) |
| 콘솔 번들 업로드 실패 | `npm run build`로 만든 `economy-ox-quiz.ait`인지, `appName`이 콘솔 등록값과 같은지 확인해요. |
| `ait build`를 찾을 수 없음 | `npm install`을 먼저 실행했는지 확인해요. (`ait` CLI는 `@apps-in-toss/web-framework`와 함께 설치돼요) |
| 토스 앱 테스트 QR이 실행되지 않음 | 토스 앱 로그인, 워크스페이스 멤버, 만 19세 이상 조건을 확인해요. |
| 리워드 광고가 뜨지 않음 | 토스 앱 최신 버전인지, `REWARDED_AD_GROUP_ID`가 올바른지 확인해요. 광고 재고가 없으면 "지금은 광고를 볼 수 없어요" 안내가 나오고 기본 기능은 계속 동작해요. |
