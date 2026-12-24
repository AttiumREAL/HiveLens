import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Pages of the program's windows. Tauri packs dist/desktop into the executable. */
export default defineConfig({
  plugins: [react()],
  build: { target: 'chrome120', outDir: 'dist/desktop', emptyOutDir: true, modulePreload: { polyfill: false }, rollupOptions: { input: { planner: 'planner.html', overlay: 'overlay.html', progress: 'progress.html', buddy: 'buddy.html', bubble: 'bubble.html' } } },
  test: { include: ['tests/unit/**/*.test.ts'] },
});
