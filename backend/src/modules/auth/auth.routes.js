import { Router } from 'express';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { validate } from '../../middleware/validate.js';
import { requireAuth } from '../../middleware/auth.js';
import { authLimiter, resetLimiter } from '../../middleware/rateLimit.js';
import * as auth from './auth.service.js';

const email = z.string().trim().toLowerCase().email();
const loginSchema = z.object({ email, password: z.string().min(1).max(128) });
const registerSchema = z.object({
  email,
  password: z.string().min(10).max(128),
  fullName: z.string().trim().min(2).max(100),
  accountType: z.enum(['CAREGIVER', 'DOCTOR', 'PATIENT']).optional(),
});

const cookie = { httpOnly: true, sameSite: 'lax', secure: env.NODE_ENV === 'production', path: '/' };

function sendSession(res, status, { user, token }) {
  res.cookie('sid', token, { ...cookie, maxAge: auth.SESSION_MS }).status(status).json({ user });
}

export const authRouter = Router();
authRouter.post('/register', authLimiter, validate(registerSchema), async (req, res) => {
  sendSession(res, 201, await auth.register(req.body));
});
authRouter.post('/login', authLimiter, validate(loginSchema), async (req, res) => {
  sendSession(res, 200, await auth.login(req.body));
});
authRouter.post('/logout', async (req, res) => {
  await auth.logout(req.cookies.sid);
  res.clearCookie('sid', cookie).status(204).end();
});
authRouter.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

const token = z.string().length(64);

authRouter.post('/verify-email', requireAuth, validate(z.object({ token })), async (req, res) => {
  await auth.verifyEmail(req.user.id, req.body.token);
  res.status(204).end();
});
authRouter.post('/resend-verification', resetLimiter, requireAuth, async (req, res) => {
  if (!req.user.emailVerified) await auth.sendVerification(req.user);
  res.status(204).end();
});
// Same answer whether or not the account exists.
authRouter.post('/forgot-password', resetLimiter, validate(z.object({ email })), async (req, res) => {
  await auth.forgotPassword(req.body.email);
  res.status(204).end();
});
authRouter.post('/reset-password', resetLimiter, validate(z.object({ token, password: registerSchema.shape.password })), async (req, res) => {
  await auth.resetPassword(req.body.token, req.body.password);
  res.clearCookie('sid', cookie).status(204).end();
});
