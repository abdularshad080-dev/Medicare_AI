import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // In development, /api requests are forwarded to Express (same origin, no CORS).
  server: { proxy: { '/api': 'http://localhost:4000' } },
});
