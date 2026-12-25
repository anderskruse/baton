import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: { outDir: '../dist/web', emptyOutDir: true },
  // `npm run dev` shows the web app with hot reload; it needs `stafet` running for the data.
  server: { proxy: { '/api': { target: 'http://127.0.0.1:4319', changeOrigin: true, headers: { origin: 'http://127.0.0.1:4319' } } } },
});
