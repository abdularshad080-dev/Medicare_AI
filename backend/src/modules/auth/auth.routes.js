import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import * as auth from './auth.service.js';

const email = z.string().trim().toLowerCase().email();
const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
const registerSchema = z.object({
  email,
  password: z.string().min(10).max(128),
  fullName: z.string().trim().min(2).max(100),
});

const cookie = { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', path: '/' };
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30 });

function sendSession(res, status, { user, token }) {
  res.cookie('sid', token, { ...cookie, maxAge: auth.SESSION_MS }).status(status).json({ user });
}

export const authRouter = Router();
authRouter.post('/register', limiter, validate(registerSchema), async (req, res) => {
  sendSession(res, 201, await auth.register(req.body));
});
authRouter.post('/login', limiter, validate(loginSchema), async (req, res) => {
  sendSession(res, 200, await auth.login(req.body));
});
authRouter.post('/logout', async (req, res) => {
  await auth.logout(req.cookies.sid);
  res.clearCookie('sid', cookie).status(204).end();
});
authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));
