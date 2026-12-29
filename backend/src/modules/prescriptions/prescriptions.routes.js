import express, { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { uploadLimiter } from '../../middleware/rateLimit.js';
import * as prescriptions from './prescriptions.service.js';

const textUploadSchema = z.object({
  text: z.string().trim().min(5).max(20000),
  doctorName: z.string().trim().max(120).optional(),
  issuedOn: z.union([z.literal(''), z.string().date()]).optional(),
});

const confirmMedSchema = z.object({
  name: z.string().trim().min(1).max(120),
  strength: z.string().trim().max(60).nullish(),
  form: z.string().trim().max(40).nullish(),
  doseAmount: z.string().trim().min(1).max(60).default('1 tablet'),
  frequency: z.enum(['DAILY', 'SPECIFIC_DAYS', 'EVERY_N_DAYS', 'AS_NEEDED']).default('DAILY'),
  intervalDays: z.coerce.number().int().min(1).max(365).nullish(),
  daysOfWeek: z.array(z.coerce.number().int().min(0).max(6)).nullish(),
  times: z.array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)).max(12).default([]),
  instructions: z.string().trim().max(1000).nullish(),
  startDate: z.string().date().optional(),
  endDate: z.union([z.literal(''), z.string().date()]).nullish(),
});

const confirmSchema = z.object({
  doctorName: z.string().trim().max(120).nullish(),
  issuedOn: z.union([z.literal(''), z.string().date()]).nullish(),
  confirmedByHuman: z.literal(true),
  medications: z.array(confirmMedSchema).min(1, 'Add at least one medication before confirming').max(30),
});

const rejectSchema = z.object({
  reason: z.string().trim().max(500).optional(),
});

// Mounted at /api/patients/:id/prescriptions
export const patientPrescriptionsRouter = Router({ mergeParams: true });
patientPrescriptionsRouter.use(requireAuth);

patientPrescriptionsRouter.get('/', requirePermission('VIEW_PRESCRIPTIONS', { allowArchived: true }), async (req, res) => {
  res.json({ prescriptions: await prescriptions.listPrescriptions(req.params.id) });
});

// Upload raw binary file (PNG, JPEG, PDF, TXT) up to 10MB. Content verified via magic bytes.
patientPrescriptionsRouter.post(
  '/upload',
  uploadLimiter,
  requirePermission('UPLOAD_PRESCRIPTIONS'),
  express.raw({ type: ['image/png', 'image/jpeg', 'image/jpg', 'application/pdf', 'text/plain', 'application/octet-stream'], limit: '10mb' }),
  async (req, res) => {
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
    const doctorName = typeof req.headers['x-doctor-name'] === 'string' ? req.headers['x-doctor-name'].trim() : undefined;
    const issuedOn = typeof req.headers['x-issued-on'] === 'string' ? req.headers['x-issued-on'].trim() : undefined;
    const rx = await prescriptions.uploadPrescription(req.user.id, req.params.id, {
      buffer,
      declaredMime: req.headers['content-type']?.split(';')[0]?.trim(),
      doctorName,
      issuedOn,
    });
    res.status(201).json({ prescription: rx });
  },
);

// Convenient text-paste upload (creates a private text/plain file and runs the exact same OCR + AI pipeline).
patientPrescriptionsRouter.post(
  '/text',
  uploadLimiter,
  requirePermission('UPLOAD_PRESCRIPTIONS'),
  validate(textUploadSchema),
  async (req, res) => {
    const rx = await prescriptions.uploadPrescription(req.user.id, req.params.id, {
      buffer: Buffer.from(req.body.text, 'utf8'),
      declaredMime: 'text/plain',
      doctorName: req.body.doctorName,
      issuedOn: req.body.issuedOn,
    });
    res.status(201).json({ prescription: rx });
  },
);

// Mounted at /api/prescriptions
export const prescriptionsRouter = Router();
prescriptionsRouter.use(requireAuth);

prescriptionsRouter.get('/:rxId', async (req, res) => {
  res.json({ prescription: await prescriptions.getPrescription(req.user.id, req.params.rxId) });
});
prescriptionsRouter.get('/:rxId/file', async (req, res) => {
  const { buffer, mimeType, fileKey } = await prescriptions.getPrescriptionFile(req.user.id, req.params.rxId);
  res
    .setHeader('Content-Type', mimeType)
    .setHeader('X-Content-Type-Options', 'nosniff')
    .setHeader('Content-Disposition', `inline; filename="${fileKey}"`)
    .setHeader('Cache-Control', 'private, no-store')
    .send(buffer);
});
prescriptionsRouter.post('/:rxId/reprocess', async (req, res) => {
  res.json({ prescription: await prescriptions.reprocessPrescription(req.user.id, req.params.rxId) });
});
prescriptionsRouter.post('/:rxId/confirm', validate(confirmSchema), async (req, res) => {
  res.json({ prescription: await prescriptions.confirmPrescription(req.user.id, req.params.rxId, req.body) });
});
prescriptionsRouter.post('/:rxId/reject', validate(rejectSchema), async (req, res) => {
  res.json({ prescription: await prescriptions.rejectPrescription(req.user.id, req.params.rxId, req.body.reason) });
});
