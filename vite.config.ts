import { defineConfig } from 'vite';
import aitDevtools from '@apps-in-toss/devtools/unplugin';

// `npm run dev`(로컬 개발 서버)에서만 devtools(mock SDK + 플로팅 패널)를 켜요.
// `npm run build`(배포용 번들)에는 devtools가 섞이지 않아요.
export default defineConfig(({ command }) => ({
  plugins: [...(command === 'serve' ? [aitDevtools.vite()] : [])],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
}));
