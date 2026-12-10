import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// In development the API runs on the host (or in compose). The proxy keeps the same
// relative /api paths as production, where Nginx does the same job.
const apiTarget = process.env.VITE_API_PROXY ?? 'http://localhost:8000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    css: false,
  },
});
