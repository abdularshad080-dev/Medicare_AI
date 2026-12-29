import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // host + allowedHosts allow testing on a real phone via an HTTPS tunnel (e.g. cloudflared/ngrok).
  // /api requests are proxied to Express so cookies and Origin stay same-origin.
  server: {
    host: true,
    allowedHosts: true,
    proxy: { '/api': 'http://localhost:4000' },
  },
});
