import { prisma } from '../lib/prisma.js';
import { httpError } from '../lib/httpError.js';

export const requirePermission = (permission) => async (req, res, next) => {
  const member = await prisma.careMember.findFirst({
    where: { userId: req.user.id, patientId: req.params.id, revokedAt: null },
    include: { permissions: true },
  });
  // 404, not 403: outsiders must not learn that the patient exists.
  if (!member) return next(httpError(404, 'Patient not found'));
  req.permissions = member.permissions.map((p) => p.permission);
  if (!req.permissions.includes(permission)) return next(httpError(403, 'You do not have permission'));
  next();
};
