import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const isTest = env.NODE_ENV === 'test';

const makeLimiter = (windowMs, maxProd, message) =>
  rateLimit({
    windowMs,
    limit: isTest ? 1000 : maxProd,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: message },
  });

export const authLimiter = makeLimiter(15 * 60 * 1000, 40, 'Too many authentication attempts. Please try again shortly.');
export const resetLimiter = makeLimiter(15 * 60 * 1000, 15, 'Too many reset requests. Please try again shortly.');
export const inviteLimiter = makeLimiter(15 * 60 * 1000, 30, 'Too many invitation requests. Please wait a moment.');
export const uploadLimiter = makeLimiter(15 * 60 * 1000, 20, 'Too many uploads. Please wait a moment.');
export const aiLimiter = makeLimiter(15 * 60 * 1000, 40, 'Too many AI requests. Please wait a moment.');
