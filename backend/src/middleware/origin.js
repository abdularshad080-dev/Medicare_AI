import { env } from '../config/env.js';
import { httpError } from '../lib/httpError.js';

// CSRF defence: refuse writes sent by a page on another site.
export function checkOrigin(req, res, next) {
  const { origin } = req.headers;
  if (req.method !== 'GET' && origin && origin !== env.APP_ORIGIN) {
    return next(httpError(403, 'Request origin not allowed'));
  }
  next();
}
