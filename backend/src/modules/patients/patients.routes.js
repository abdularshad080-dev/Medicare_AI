import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as patients from './patients.service.js';

const optional = (max) => z.string().trim().max(max).transform((v) => v || null).nullish();
const patientSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  dateOfBirth: z.union([
    z.literal(''),
    z.string().date().refine((d) => new Date(d) <= new Date(), 'cannot be in the future'),
  ]).nullish(),
  gender: optional(30),
  phone: optional(20),
  bloodGroup: optional(5),
  careNotes: optional(2000),
});
const createSchema = patientSchema.extend({ consentConfirmed: z.literal(true) });

export const patientsRouter = Router();
patientsRouter.use(requireAuth);

patientsRouter.get('/', async (req, res) => {
  res.json({ patients: await patients.listPatients(req.user.id) });
});
patientsRouter.post('/', validate(createSchema), async (req, res) => {
  res.status(201).json({ patient: await patients.createPatient(req.user.id, req.body) });
});
patientsRouter.get('/:id', requirePermission('VIEW_PATIENT'), async (req, res) => {
  res.json({ patient: await patients.getPatient(req.params.id), permissions: req.permissions });
});
patientsRouter.put('/:id', requirePermission('EDIT_PATIENT'), validate(patientSchema), async (req, res) => {
  res.json({ patient: await patients.updatePatient(req.user.id, req.params.id, req.body) });
});
