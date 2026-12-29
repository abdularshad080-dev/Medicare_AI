import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import * as patients from './patients.service.js';

const optional = (max) => z.string().trim().max(max).transform((v) => v || null).nullish();
const bloodGroups = new Set(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-']);

const patientSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  dateOfBirth: z.union([
    z.literal(''),
    z.string().date().refine((d) => new Date(d) <= new Date(), 'cannot be in the future'),
  ]).nullish(),
  gender: optional(30),
  phone: optional(20),
  bloodGroup: z.string().trim().max(5).transform((v) => v.toUpperCase() || null).refine(
    (v) => !v || bloodGroups.has(v),
    'must be a valid blood group (e.g. O+, A-, AB+)',
  ).nullish(),
  timezone: z.string().trim().min(2).max(60).optional(),
  careNotes: optional(2000),
  followUpMinutes: z.coerce.number().int().min(5).max(120).optional(),
  escalateAfterMinutes: z.coerce.number().int().min(15).max(360).optional(),
  showMedicineInPush: z.boolean().optional(),
});
const createSchema = patientSchema.extend({
  consentConfirmed: z.literal(true),
  selfManaged: z.boolean().optional(),
});

const allergySchema = z.object({
  substance: z.string().trim().min(1).max(120),
  reaction: optional(240),
});
const conditionSchema = z.object({
  name: z.string().trim().min(1).max(150),
  notes: optional(1000),
  diagnosedOn: z.union([z.literal(''), z.string().date()]).nullish(),
  resolvedOn: z.union([z.literal(''), z.string().date()]).nullish(),
});
const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  relation: z.string().trim().min(1).max(60),
  phone: z.string().trim().min(4).max(30),
  priority: z.coerce.number().int().min(1).max(10).default(1),
});
const clinicalNoteSchema = z.object({
  body: z.string().trim().min(1).max(3000),
});

export const patientsRouter = Router();
patientsRouter.use(requireAuth);

patientsRouter.get('/', async (req, res) => {
  const includeArchived = req.query.archived === 'true';
  res.json({ patients: await patients.listPatients(req.user.id, { includeArchived }) });
});
patientsRouter.post('/', validate(createSchema), async (req, res) => {
  res.status(201).json({ patient: await patients.createPatient(req.user, req.body) });
});
patientsRouter.get('/:id', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({
    patient: await patients.getPatient(req.params.id),
    permissions: req.permissions,
    role: req.careMember.role,
  });
});
patientsRouter.put('/:id', requirePermission('EDIT_PATIENT'), validate(patientSchema), async (req, res) => {
  res.json({ patient: await patients.updatePatient(req.user.id, req.params.id, req.body) });
});

patientsRouter.post('/:id/archive', requirePermission('EDIT_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ patient: await patients.archivePatient(req.user.id, req.params.id) });
});
patientsRouter.post('/:id/restore', requirePermission('EDIT_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ patient: await patients.restorePatient(req.user.id, req.params.id) });
});

patientsRouter.post('/:id/allergies', requirePermission('EDIT_PATIENT'), validate(allergySchema), async (req, res) => {
  res.status(201).json({ allergy: await patients.addAllergy(req.user.id, req.params.id, req.body) });
});
patientsRouter.delete('/:id/allergies/:allergyId', requirePermission('EDIT_PATIENT'), async (req, res) => {
  await patients.removeAllergy(req.user.id, req.params.id, req.params.allergyId);
  res.status(204).end();
});

patientsRouter.post('/:id/conditions', requirePermission('EDIT_PATIENT'), validate(conditionSchema), async (req, res) => {
  res.status(201).json({ condition: await patients.addCondition(req.user.id, req.params.id, req.body) });
});
patientsRouter.delete('/:id/conditions/:conditionId', requirePermission('EDIT_PATIENT'), async (req, res) => {
  await patients.removeCondition(req.user.id, req.params.id, req.params.conditionId);
  res.status(204).end();
});

patientsRouter.post('/:id/emergency-contacts', requirePermission('EDIT_PATIENT'), validate(contactSchema), async (req, res) => {
  res.status(201).json({ contact: await patients.addEmergencyContact(req.user.id, req.params.id, req.body) });
});
patientsRouter.delete('/:id/emergency-contacts/:contactId', requirePermission('EDIT_PATIENT'), async (req, res) => {
  await patients.removeEmergencyContact(req.user.id, req.params.id, req.params.contactId);
  res.status(204).end();
});

patientsRouter.get('/:id/emergency', requirePermission('VIEW_EMERGENCY_INFO', { allowArchived: true }), async (req, res) => {
  res.json(await patients.getEmergencyInfo(req.params.id));
});

patientsRouter.get('/:id/clinical-notes', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ notes: await patients.listClinicalNotes(req.params.id) });
});
patientsRouter.post('/:id/clinical-notes', requirePermission('WRITE_CLINICAL_NOTES'), validate(clinicalNoteSchema), async (req, res) => {
  res.status(201).json({ note: await patients.addClinicalNote(req.user.id, req.params.id, req.body.body) });
});

patientsRouter.get('/:id/consents', requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ consents: await patients.listConsents(req.params.id) });
});
