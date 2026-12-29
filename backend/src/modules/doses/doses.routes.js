import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as doses from './doses.service.js';

const noteSchema = z.object({
  note: z.string().trim().max(500).optional(),
  takenAt: z.string().datetime().optional(),
});
const snoozeSchema = z.object({
  minutes: z.coerce.number().int().min(5).max(240).default(15),
  note: z.string().trim().max(500).optional(),
});

// Mounted at /api/patients/:id/doses
export const patientDosesRouter = Router({ mergeParams: true });
patientDosesRouter.use(requireAuth);

patientDosesRouter.get('/', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  const { date, from, to } = req.query;
  res.json(await doses.listDoses(req.params.id, req.patientTimezone, { date, from, to }));
});

// Mounted at /api/doses
export const dosesRouter = Router();
dosesRouter.use(requireAuth);

dosesRouter.get('/:doseId', async (req, res) => {
  res.json({ dose: await doses.getDose(req.user.id, req.params.doseId) });
});
dosesRouter.post('/:doseId/confirm', validate(noteSchema), async (req, res) => {
  res.json({ dose: await doses.recordDose(req.user.id, req.params.doseId, 'TAKEN', req.body) });
});
dosesRouter.post('/:doseId/skip', validate(noteSchema), async (req, res) => {
  res.json({ dose: await doses.recordDose(req.user.id, req.params.doseId, 'SKIPPED', req.body) });
});
dosesRouter.post('/:doseId/missed', validate(noteSchema), async (req, res) => {
  res.json({ dose: await doses.recordDose(req.user.id, req.params.doseId, 'MISSED', req.body) });
});
dosesRouter.post('/:doseId/snooze', validate(snoozeSchema), async (req, res) => {
  res.json({ dose: await doses.snoozeDose(req.user.id, req.params.doseId, req.body) });
});
dosesRouter.post('/:doseId/undo', validate(noteSchema), async (req, res) => {
  res.json({ dose: await doses.undoDose(req.user.id, req.params.doseId, req.body) });
});
