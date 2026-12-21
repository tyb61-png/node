import { defineConfig } from '@apps-in-toss/web-framework/config';

export default defineConfig({
  // 앱인토스 콘솔에 등록한 appName과 반드시 동일해야 해요.
  // 콘솔에서 한 번 등록하면 바꿀 수 없으니 신중하게 입력해 주세요.
  appName: 'economy-ox-quiz',
  webView: {},
  navigationBar: {
    // 토스 공통 내비게이션 바의 뒤로가기 버튼을 사용해요. (앱 안에 자체 뒤로가기 버튼 없음)
    withBackButton: true,
  },
  permissions: [],
  webBundleDir: 'dist',
});
