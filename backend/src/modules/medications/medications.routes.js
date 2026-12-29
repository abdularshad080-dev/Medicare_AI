import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as meds from './medications.service.js';

const timeSlotSchema = z.object({
  localTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'must be HH:MM (24-hour)'),
  doseAmount: z.string().trim().min(1).max(60),
});

const scheduleSchema = z.object({
  frequency: z.enum(['DAILY', 'SPECIFIC_DAYS', 'EVERY_N_DAYS', 'AS_NEEDED']).default('DAILY'),
  intervalDays: z.coerce.number().int().min(1).max(365).nullish(),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).nullish(),
  startDate: z.string().date().optional(),
  endDate: z.union([z.literal(''), z.string().date()]).nullish(),
  times: z.array(timeSlotSchema).max(12).default([]),
}).refine(
  (s) => s.frequency === 'AS_NEEDED' || s.times.length > 0,
  'Add at least one scheduled time for non-PRN medications',
).refine(
  (s) => s.frequency !== 'SPECIFIC_DAYS' || (s.daysOfWeek && s.daysOfWeek.length > 0),
  'Choose at least one day of the week',
).refine(
  (s) => s.frequency !== 'EVERY_N_DAYS' || Boolean(s.intervalDays),
  'Specify how many days between doses',
);

const optional = (max) => z.string().trim().max(max).transform((v) => v || null).nullish();

const createMedicationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  genericName: optional(120),
  strength: optional(60),
  form: optional(40),
  instructions: optional(1000),
  prescribedBy: optional(120),
  schedule: scheduleSchema,
});

const updateMedicationSchema = z.object({
  name: z.string().trim().min(1).max(120),
  genericName: optional(120),
  strength: optional(60),
  form: optional(40),
  instructions: optional(1000),
  prescribedBy: optional(120),
});

const statusSchema = z.object({
  status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'DISCONTINUED']),
});

// Mounted at /api/patients/:id/medications
export const patientMedicationsRouter = Router({ mergeParams: true });
patientMedicationsRouter.use(requireAuth);

patientMedicationsRouter.get('/', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ medications: await meds.listMedications(req.params.id) });
});
patientMedicationsRouter.post('/', requirePermission('MANAGE_MEDICATIONS'), validate(createMedicationSchema), async (req, res) => {
  res.status(201).json({ medication: await meds.createMedication(req.user.id, req.params.id, req.body) });
});

// Mounted at /api/medications
export const medicationsRouter = Router();
medicationsRouter.use(requireAuth);

medicationsRouter.get('/:medicationId', async (req, res) => {
  res.json({ medication: await meds.getMedication(req.user.id, req.params.medicationId) });
});
medicationsRouter.put('/:medicationId', validate(updateMedicationSchema), async (req, res) => {
  res.json({ medication: await meds.updateMedication(req.user.id, req.params.medicationId, req.body) });
});
medicationsRouter.patch('/:medicationId/status', validate(statusSchema), async (req, res) => {
  res.json({ medication: await meds.setMedicationStatus(req.user.id, req.params.medicationId, req.body.status) });
});
medicationsRouter.post('/:medicationId/schedules', validate(scheduleSchema), async (req, res) => {
  res.status(201).json({ medication: await meds.replaceSchedule(req.user.id, req.params.medicationId, req.body) });
});
