import { env } from '../config/env.js';
import { httpError } from '../lib/httpError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const ALLOWED_ORIGINS = new Set(env.APP_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean));

// CSRF defence: refuse writes sent by a page on another site.
// In development, also allow HTTPS tunnel origins forwarded through the Vite proxy.
export function checkOrigin(req, res, next) {
  const { origin } = req.headers;
  if (!SAFE_METHODS.has(req.method) && origin && !ALLOWED_ORIGINS.has(origin)) {
    const isDevTunnel =
      env.NODE_ENV === 'development' &&
      /^https:\/\/[a-z0-9-]+\.(trycloudflare\.com|ngrok-free\.app|ngrok\.app|ts\.net)$/i.test(origin);
    if (!isDevTunnel) {
      return next(httpError(403, 'Request origin not allowed'));
    }
  }
  next();
}
