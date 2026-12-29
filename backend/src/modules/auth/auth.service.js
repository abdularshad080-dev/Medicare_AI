import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { prisma } from '../../lib/prisma.js';
import { sendLink } from '../../lib/mailer.js';
import { env } from '../../config/env.js';
import { httpError } from '../../lib/httpError.js';

export const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const publicUser = ({ id, email, fullName, accountType, emailVerifiedAt }) => ({
  id,
  email,
  fullName,
  accountType,
  emailVerified: Boolean(emailVerifiedAt),
});
// Verified when the email is unknown, so both failures take similar time.
const dummyHash = await argon2.hash('not-a-real-password');

async function startSession(userId) {
  const token = randomBytes(32).toString('hex');
  await prisma.session.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + SESSION_MS) },
  });
  return token;
}

export async function register({ email, password, fullName, accountType = 'CAREGIVER' }) {
  const passwordHash = await argon2.hash(password);
  try {
    const user = await prisma.user.create({
      data: { email, fullName, passwordHash, accountType },
    });
    await sendVerification(user, { isNew: true });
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

const HOUR = 60 * 60 * 1000;

async function sendToken(user, purpose, path, lifetime, { isNew = false } = {}) {
  const token = randomBytes(32).toString('hex');
  if (!isNew) {
    // Invalidate older unused links by primary key to avoid InnoDB gap-lock deadlocks.
    const older = await prisma.authToken.findMany({
      where: { userId: user.id, purpose, usedAt: null },
      select: { id: true },
    });
    if (older.length > 0) {
      await prisma.authToken.updateMany({
        where: { id: { in: older.map((t) => t.id) } },
        data: { usedAt: new Date() },
      });
    }
  }
  await prisma.authToken.create({
    data: { userId: user.id, purpose, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + lifetime) },
  });
  sendLink(user.email, purpose, `${env.APP_ORIGIN}/${path}#${token}`);
}

export const sendVerification = (user, opts) => sendToken(user, 'VERIFY_EMAIL', 'verify-email', 24 * HOUR, opts);

// Marks a token used. The conditions make it work only once.
async function useToken(db, token, purpose, userId = undefined) {
  const where = {
    tokenHash: hashToken(token),
    purpose,
    usedAt: null,
    expiresAt: { gt: new Date() },
    ...(userId ? { userId } : {}),
  };
  const found = await db.authToken.findFirst({ where });
  const used = found && await db.authToken.updateMany({ where: { id: found.id, usedAt: null }, data: { usedAt: new Date() } });
  if (!used?.count) throw httpError(400, 'This link is invalid or has expired');
  return found.userId;
}

// The logged-in user must own the token, so clicking a link cannot verify someone else's account.
export async function verifyEmail(userId, token) {
  await prisma.$transaction(async (tx) => {
    await useToken(tx, token, 'VERIFY_EMAIL', userId);
    await tx.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  });
}

export async function forgotPassword(email) {
  const user = await prisma.user.findUnique({ where: { email } });
  if (user && !user.disabledAt) await sendToken(user, 'RESET_PASSWORD', 'reset-password', HOUR);
}

export async function resetPassword(token, password) {
  const passwordHash = await argon2.hash(password);
  await prisma.$transaction(async (tx) => {
    const userId = await useToken(tx, token, 'RESET_PASSWORD');
    // Using an emailed link also proves the address. All old sessions end.
    await tx.user.update({ where: { id: userId }, data: { passwordHash, emailVerifiedAt: new Date() } });
    await tx.session.deleteMany({ where: { userId } });
  });
}
