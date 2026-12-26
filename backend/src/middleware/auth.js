import { findUserByToken } from '../modules/auth/auth.service.js';
import { httpError } from '../lib/httpError.js';

export async function requireAuth(req, res, next) {
  req.user = await findUserByToken(req.cookies.sid);
  if (!req.user) return next(httpError(401, 'Please log in'));
  next();
}
