import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { inviteLimiter } from '../../middleware/rateLimit.js';
import * as care from './care-group.service.js';

const inviteSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(['FAMILY_CAREGIVER', 'DOCTOR']),
});
const permissionSchema = z.object({
  permissions: z.array(z.enum([
    'VIEW_PATIENT', 'EDIT_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS',
    'VERIFY_PRESCRIPTIONS', 'MANAGE_MEDICATIONS', 'MANAGE_SCHEDULES', 'RECORD_DOSES',
    'VIEW_REPORTS', 'WRITE_CLINICAL_NOTES', 'RECEIVE_ALERTS', 'MANAGE_MEMBERS',
    'VIEW_EMERGENCY_INFO', 'USE_AI',
  ])),
});
const tokenSchema = z.object({ token: z.string().length(64) });

// Mounted under /api/patients/:id, so mergeParams exposes :id.
export const careGroupRouter = Router({ mergeParams: true });
const manage = [requireAuth, requirePermission('MANAGE_MEMBERS')];

careGroupRouter.get('/care-group', manage, async (req, res) => {
  res.json(await care.getCareGroup(req.params.id));
});
careGroupRouter.post('/invitations', inviteLimiter, manage, validate(inviteSchema), async (req, res) => {
  res.status(201).json({ token: await care.invite(req.user, req.permissions, req.params.id, req.body) });
});
careGroupRouter.delete('/invitations/:invitationId', manage, async (req, res) => {
  await care.cancelInvitation(req.user.id, req.params.id, req.params.invitationId);
  res.status(204).end();
});
careGroupRouter.put('/members/:memberId', manage, validate(permissionSchema), async (req, res) => {
  const { id, memberId } = req.params;
  await care.setPermissions(req.user.id, req.permissions, id, memberId, req.body.permissions);
  res.status(204).end();
});
careGroupRouter.delete('/members/:memberId', manage, async (req, res) => {
  await care.revoke(req.user.id, req.permissions, req.params.id, req.params.memberId);
  res.status(204).end();
});

export const invitationRouter = Router();
invitationRouter.use(requireAuth);

invitationRouter.post('/preview', inviteLimiter, validate(tokenSchema), async (req, res) => {
  const { role, patient, invitedBy } = await care.findInvitation(req.user, req.body.token);
  if (!req.user.emailVerified) {
    return res.json({ requiresVerification: true });
  }
  res.json({ role, patientName: patient.fullName, invitedBy: invitedBy.fullName, requiresVerification: false });
});
invitationRouter.post('/accept', inviteLimiter, validate(tokenSchema), async (req, res) => {
  res.json(await care.respond(req.user, req.body.token, true));
});
invitationRouter.post('/reject', inviteLimiter, validate(tokenSchema), async (req, res) => {
  await care.respond(req.user, req.body.token, false);
  res.status(204).end();
});

invitationRouter.get('/', async (req, res) => {
  res.json({ invitations: await care.listMyInvitations(req.user) });
});
invitationRouter.post('/:invitationId/accept', inviteLimiter, async (req, res) => {
  res.json(await care.respondById(req.user, req.params.invitationId, true));
});
invitationRouter.post('/:invitationId/reject', inviteLimiter, async (req, res) => {
  await care.respondById(req.user, req.params.invitationId, false);
  res.status(204).end();
});
