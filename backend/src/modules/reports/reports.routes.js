import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import * as reports from './reports.service.js';

// Mounted at /api/dashboard
export const dashboardRouter = Router();
dashboardRouter.use(requireAuth);
dashboardRouter.get('/', async (req, res) => {
  res.json(await reports.getGlobalDashboard(req.user));
});

// Mounted at /api/patients/:id
export const patientReportsRouter = Router({ mergeParams: true });

patientReportsRouter.get('/dashboard', requireAuth, requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json(await reports.getPatientDashboard(req.params.id, req.patientTimezone));
});
patientReportsRouter.get('/reports/adherence', requireAuth, requirePermission('VIEW_REPORTS', { allowArchived: true }), async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  res.json(await reports.getAdherenceReport(req.params.id, req.patientTimezone, days));
});
patientReportsRouter.get('/reports/export', requireAuth, requirePermission('VIEW_REPORTS', { allowArchived: true }), async (req, res) => {
  const days = Math.min(90, Math.max(1, Number(req.query.days) || 30));
  const csv = await reports.exportAdherenceCsv(req.params.id, req.patientTimezone, days);
  res
    .setHeader('Content-Type', 'text/csv; charset=utf-8')
    .setHeader('Content-Disposition', `attachment; filename="medicare-adherence-${days}d.csv"`)
    .send(csv);
});
