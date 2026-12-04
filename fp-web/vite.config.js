import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

// 개발 중 /api 요청은 파이썬 API 서버(app_server.py, :8002)로 프록시
export default defineConfig({
  // 화면 파일(js·css·글꼴)을 상대 주소로 — 공유 주소처럼 앞에 경로가 붙어(…/apps/8088/) 열려도 제 파일을 찾는다
  base: './',
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
  server: {
    port: 5173,
    proxy: { '/api': 'http://localhost:8002' },
  },
  // 화면 둘 — index.html(CpHf 대시보드) · plant.html(6공장 통합 현황 — 같은 디자인·같은 흐름도 컴포넌트를 나눠 쓴다)
  build: { outDir: 'dist', rollupOptions: { input: { main: path.resolve(__dirname, 'index.html'), plant: path.resolve(__dirname, 'plant.html') } } },
})
