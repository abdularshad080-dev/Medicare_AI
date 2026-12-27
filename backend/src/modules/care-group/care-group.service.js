import { createHash, randomBytes } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';

const hashToken = (token) => createHash('sha256').update(token).digest('hex');
const WEEK = 7 * 24 * 60 * 60 * 1000;

// Starting permissions for each role. They can be changed after joining.
export const PRESETS = {
  FAMILY_CAREGIVER: ['VIEW_PATIENT', 'VIEW_PRESCRIPTIONS', 'RECORD_DOSES', 'RECEIVE_ALERTS'],
  DOCTOR: ['VIEW_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS', 'VIEW_REPORTS', 'WRITE_CLINICAL_NOTES'],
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

export async function getCareGroup(patientId) {
  const [members, invitations, activity] = await Promise.all([
    prisma.careMember.findMany({
      where: { patientId, revokedAt: null },
      include: { user: { select: { fullName: true, email: true } }, permissions: true },
    }),
    prisma.invitation.findMany({
      where: { patientId, status: 'PENDING', expiresAt: { gt: new Date() } },
      select: { id: true, email: true, role: true, expiresAt: true },
    }),
    prisma.auditLog.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, action: true, createdAt: true, actor: { select: { fullName: true } } },
    }),
  ]);
  return {
    members: members.map((m) => ({
      id: m.id, userId: m.userId, role: m.role, ...m.user,
      permissions: m.permissions.map((p) => p.permission),
    })),
    invitations,
    activity,
  };
}

export async function invite(actor, held, patientId, { email, role }) {
  const permissions = PRESETS[role];
  assertCanGrant(held, permissions, role);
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

export async function respond(user, token, accept) {
  const invitation = await findInvitation(user, token);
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

async function findManageable(actorId, patientId, memberId) {
  const member = await prisma.careMember.findFirst({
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
  const member = await findManageable(actorId, patientId, memberId);
  assertCanGrant(held, [...member.current, ...permissions], member.role);
  await prisma.$transaction([
    prisma.careMemberPermission.deleteMany({ where: { memberId } }),
    prisma.careMemberPermission.createMany({
      data: [...new Set(permissions)].map((permission) => ({ memberId, permission })),
    }),
    audit(prisma, actorId, patientId, 'PERMISSIONS_CHANGED', { memberId, permissions }),
  ]);
}

export async function revoke(actorId, held, patientId, memberId) {
  const member = await findManageable(actorId, patientId, memberId);
  assertCanGrant(held, member.current, member.role);
  await prisma.$transaction([
    prisma.careMember.update({ where: { id: memberId }, data: { revokedAt: new Date() } }),
    audit(prisma, actorId, patientId, 'MEMBER_REMOVED', { memberId }),
  ]);
}
