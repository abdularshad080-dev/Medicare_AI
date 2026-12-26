import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';

export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, email, fullName }) => ({ id, email, fullName });
// Verified when the email is unknown, so both failures take similar time.
const dummyHash = await argon2.hash('not-a-real-password');

async function startSession(userId) {
  const token = randomBytes(32).toString('hex');
  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_MS) },
  });
  return token;
}

export async function register({ email, password, fullName }) {
  const passwordHash = await argon2.hash(password);
  try {
    const user = await prisma.user.create({
      data: { email, fullName, passwordHash, accountType: 'CAREGIVER' },
    });
    return { user: publicUser(user), token: await startSession(user.id) };
  } catch (error) {
    if (error.code === 'P2002') throw httpError(409, 'That email is already registered');
    throw error;
  }
}

export async function login({ email, password }) {
  const user = await prisma.user.findUnique({ where: { email } });
  const matches = await argon2.verify(user?.passwordHash ?? dummyHash, password);
  if (!user || !matches || user.disabledAt) throw httpError(401, 'Wrong email or password');
  return { user: publicUser(user), token: await startSession(user.id) };
}

export async function findUserByToken(token) {
  if (!token) return null;
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (!session || session.expiresAt < new Date() || session.user.disabledAt) return null;
  return publicUser(session.user);
}

export async function logout(token) {
  if (token) await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}
