import { prisma } from '../lib/prisma.js';
import { httpError } from '../lib/httpError.js';

export const requirePermission = (permission, { allowArchived = false } = {}) => async (req, res, next) => {
  const member = await prisma.careMember.findFirst({
    where: { userId: req.user.id, patientId: req.params.id, revokedAt: null },
    include: {
      permissions: true,
      patient: { select: { archivedAt: true, timezone: true } },
    },
  });
  // 404, not 403: outsiders must not learn that the patient exists.
  if (!member) return next(httpError(404, 'Patient not found'));
  if (!allowArchived && member.patient.archivedAt) {
    return next(httpError(409, 'This patient profile is archived. Restore it to make changes.'));
  }
  req.careMember = member;
  req.patientTimezone = member.patient.timezone;
  req.permissions = member.permissions.map((p) => p.permission);
  if (!req.permissions.includes(permission)) return next(httpError(403, 'You do not have permission'));
  next();
};
