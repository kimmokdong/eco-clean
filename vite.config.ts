import { defineConfig } from 'vite';

// 개발할 때: 게임 서버(npm run server, 5190)가 켜져 있으면 함께 하기, 꺼져 있으면 혼자 하기로 열린다
export default defineConfig(({ isSsrBuild }) => ({
  build: { copyPublicDir: !isSsrBuild }, // 서버를 만들 때는 그림을 베끼지 않는다
  server: { proxy: { '/ws': { target: 'ws://localhost:5190', ws: true }, '/api': 'http://localhost:5190' } },
}));
