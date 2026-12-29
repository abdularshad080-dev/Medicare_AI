import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { sendLink } from '../../lib/mailer.js';
import { env } from '../../config/env.js';
import { httpError } from '../../lib/httpError.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const WEEK = 7 * 24 * 60 * 60 * 1000;

// Starting permissions for each role. They can be changed after joining.
export const PRESETS = {
  FAMILY_CAREGIVER: ['VIEW_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS', 'RECORD_DOSES', 'RECEIVE_ALERTS', 'VIEW_EMERGENCY_INFO', 'USE_AI'],
  DOCTOR: ['VIEW_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS', 'VIEW_REPORTS', 'WRITE_CLINICAL_NOTES', 'VIEW_EMERGENCY_INFO', 'USE_AI'],
};

const audit = (db, actorId, patientId, action, metadata) =>
  db.auditLog.create({ data: { actorId, patientId, action, entityType: 'CareGroup', metadata } });

// You cannot hand out (or take away) a permission you do not hold yourself.
function assertCanGrant(held, wanted, role) {
  const blocked = wanted.filter(
    (p) => !held.includes(p) && !(role === 'DOCTOR' && p === 'WRITE_CLINICAL_NOTES'),
  );
  if (blocked.length) throw httpError(403, 'You cannot manage permissions you do not have');
}

export function requireVerified(user) {
  if (!user.emailVerified) throw httpError(403, 'Verify your email first');
}

export async function getCareGroup(patientId) {
  const [members, sent, activity, removed] = await Promise.all([
    prisma.careMember.findMany({
      where: { patientId, revokedAt: null },
      include: { user: { select: { fullName: true, email: true } }, permissions: true },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.invitation.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, email: true, role: true, status: true, expiresAt: true, createdAt: true },
    }),
    prisma.auditLog.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 25,
      select: { id: true, action: true, entityType: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
    prisma.careMember.findMany({
      where: { patientId, revokedAt: { not: null } },
      select: { user: { select: { email: true } } },
    }),
  ]);
  const removedEmails = new Set(removed.map((m) => m.user.email));
  const now = new Date();
  const invitations = sent.map((i) => {
    if (i.status === 'PENDING' && i.expiresAt < now) return { ...i, status: 'EXPIRED' };
    if (i.status === 'ACCEPTED' && removedEmails.has(i.email)) return { ...i, status: 'REMOVED' };
    return i;
  });
  return {
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      joinedAt: m.joinedAt,
      ...m.user,
      permissions: m.permissions.map((p) => p.permission),
    })),
    invitations,
    activity,
  };
}

export async function invite(actor, held, patientId, { email, role }) {
  const permissions = PRESETS[role];
  assertCanGrant(held, permissions, role);

  // Guard against inviting someone who is already an active member.
  const activeMember = await prisma.careMember.findFirst({
    where: { patientId, revokedAt: null, user: { email } },
    select: { id: true },
  });
  if (activeMember) throw httpError(409, 'This person is already an active member of the care group');

  const token = randomBytes(32).toString('hex');
  await prisma.$transaction(async (tx) => {
    // A new invitation replaces any older one for the same person.
    await tx.invitation.updateMany({
      where: { patientId, email, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    await tx.invitation.create({
      data: {
        patientId, email, role, permissions, invitedById: actor.id,
        tokenHash: hashToken(token), expiresAt: new Date(Date.now() + WEEK),
      },
    });
    await audit(tx, actor.id, patientId, 'MEMBER_INVITED', { role });
  });
  sendLink(email, 'CARE_INVITATION', `${env.APP_ORIGIN}/invite#${token}`);
  return token;
}

export async function cancelInvitation(actorId, patientId, id) {
  const { count } = await prisma.invitation.updateMany({
    where: { id, patientId, status: 'PENDING' },
    data: { status: 'CANCELLED' },
  });
  if (!count) throw httpError(404, 'Invitation not found');
  await audit(prisma, actorId, patientId, 'INVITATION_CANCELLED');
}

// Valid only for the invited email, while pending and unexpired.
export async function findInvitation(user, token) {
  const invitation = await prisma.invitation.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { patient: { select: { fullName: true } }, invitedBy: { select: { fullName: true } } },
  });
  if (!invitation || invitation.email !== user.email || invitation.status !== 'PENDING'
      || invitation.expiresAt < new Date()) {
    throw httpError(404, 'This invitation is not valid for your account');
  }
  return invitation;
}

export async function listMyInvitations(user) {
  requireVerified(user);
  const found = await prisma.invitation.findMany({
    where: { email: user.email, status: 'PENDING', expiresAt: { gt: new Date() } },
    include: { patient: { select: { fullName: true } }, invitedBy: { select: { fullName: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return found.map((i) => ({ id: i.id, role: i.role, patientName: i.patient.fullName, invitedBy: i.invitedBy.fullName, expiresAt: i.expiresAt }));
}

export async function respond(user, token, accept) {
  return settle(user, await findInvitation(user, token), accept);
}

export async function respondById(user, id, accept) {
  requireVerified(user);
  const invitation = await prisma.invitation.findFirst({
    where: { id, email: user.email, status: 'PENDING', expiresAt: { gt: new Date() } },
  });
  if (!invitation) throw httpError(404, 'Invitation not found');
  return settle(user, invitation, accept);
}

async function settle(user, invitation, accept) {
  requireVerified(user);
  const { id, patientId, role } = invitation;

  await prisma.$transaction(async (tx) => {
    // The status condition stops the same invitation being used twice.
    const { count } = await tx.invitation.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: accept ? 'ACCEPTED' : 'REJECTED' },
    });
    if (!count) throw httpError(409, 'Invitation already used');

    if (accept) {
      const key = { patientId_userId: { patientId, userId: user.id } };
      const existing = await tx.careMember.findUnique({ where: key });
      if (existing && !existing.revokedAt) throw httpError(409, 'You are already a member');
      const member = await tx.careMember.upsert({
        where: key,
        create: { patientId, userId: user.id, role },
        update: { role, revokedAt: null },
      });
      await tx.careMemberPermission.deleteMany({ where: { memberId: member.id } });
      await tx.careMemberPermission.createMany({
        data: invitation.permissions.map((permission) => ({ memberId: member.id, permission })),
      });
    }
    await audit(tx, user.id, patientId, accept ? 'INVITATION_ACCEPTED' : 'INVITATION_REJECTED');
  });
  return { patientId };
}

async function findManageable(db, actorId, patientId, memberId) {
  const member = await db.careMember.findFirst({
    where: { id: memberId, patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Member not found');
  if (member.role === 'PRIMARY_CAREGIVER' || member.userId === actorId) {
    throw httpError(403, 'This member cannot be changed here');
  }
  return { ...member, current: member.permissions.map((p) => p.permission) };
}

export async function setPermissions(actorId, held, patientId, memberId, permissions) {
  const uniquePermissions = [...new Set(permissions)];
  await prisma.$transaction(async (tx) => {
    const member = await findManageable(tx, actorId, patientId, memberId);
    assertCanGrant(held, [...member.current, ...uniquePermissions], member.role);
    await tx.careMemberPermission.deleteMany({ where: { memberId } });
    await tx.careMemberPermission.createMany({
      data: uniquePermissions.map((permission) => ({ memberId, permission })),
    });
    await audit(tx, actorId, patientId, 'PERMISSIONS_CHANGED', { memberId, permissions: uniquePermissions });
  });
}

export async function revoke(actorId, held, patientId, memberId) {
  await prisma.$transaction(async (tx) => {
    const member = await findManageable(tx, actorId, patientId, memberId);
    assertCanGrant(held, member.current, member.role);
    await tx.careMember.update({ where: { id: memberId }, data: { revokedAt: new Date() } });
    await audit(tx, actorId, patientId, 'MEMBER_REMOVED', { memberId });
  });
}
