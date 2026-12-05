import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  plugins: [vue()], base: '/counseling/',
  server: { host: '127.0.0.1', proxy: { '/api': 'http://127.0.0.1:8765' } },
  // 학생이 쓰는 학교생활종합 보고서 양식은 전략실과 따로 열리는 둘째 쪽이다(/counseling/report-form/).
  build: { outDir: 'dist', emptyOutDir: false, rollupOptions: { input: { main: 'index.html', reportForm: 'report-form/index.html' } } },
})
