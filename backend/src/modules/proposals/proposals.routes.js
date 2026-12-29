import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as proposals from './proposals.service.js';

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
});

const createProposalSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('NEW_MEDICATION'),
    reason: z.string().trim().max(1000).optional(),
    name: z.string().trim().min(1).max(120),
    genericName: z.string().trim().max(120).nullish(),
    strength: z.string().trim().max(60).nullish(),
    form: z.string().trim().max(40).nullish(),
    instructions: z.string().trim().max(1000).nullish(),
    schedule: scheduleSchema,
  }),
  z.object({
    type: z.literal('CHANGE_SCHEDULE'),
    targetMedicationId: z.string().cuid(),
    reason: z.string().trim().max(1000).optional(),
    strength: z.string().trim().max(60).nullish(),
    instructions: z.string().trim().max(1000).nullish(),
    schedule: scheduleSchema,
  }),
  z.object({
    type: z.literal('CHANGE_STATUS'),
    targetMedicationId: z.string().cuid(),
    status: z.enum(['ACTIVE', 'PAUSED', 'COMPLETED', 'DISCONTINUED']),
    reason: z.string().trim().max(1000).optional(),
  }),
]);

const reviewSchema = z.object({
  reviewNote: z.string().trim().max(500).optional(),
});

// Mounted at /api/patients/:id/proposals
export const patientProposalsRouter = Router({ mergeParams: true });
patientProposalsRouter.use(requireAuth);

patientProposalsRouter.get('/', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ proposals: await proposals.listProposals(req.params.id) });
});

patientProposalsRouter.post('/', requirePermission('WRITE_CLINICAL_NOTES'), validate(createProposalSchema), async (req, res) => {
  res.status(201).json({ proposal: await proposals.createProposal(req.user, req.params.id, req.body) });
});

// Mounted at /api/proposals
export const proposalsRouter = Router();
proposalsRouter.use(requireAuth);

proposalsRouter.post('/:proposalId/approve', validate(reviewSchema), async (req, res) => {
  res.json({ proposal: await proposals.reviewProposal(req.user.id, req.params.proposalId, true, req.body.reviewNote) });
});
proposalsRouter.post('/:proposalId/reject', validate(reviewSchema), async (req, res) => {
  res.json({ proposal: await proposals.reviewProposal(req.user.id, req.params.proposalId, false, req.body.reviewNote) });
});
proposalsRouter.post('/:proposalId/cancel', async (req, res) => {
  res.json({ proposal: await proposals.cancelProposal(req.user.id, req.params.proposalId) });
});
