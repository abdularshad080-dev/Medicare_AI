import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { checkOrigin } from './middleware/origin.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { patientsRouter } from './modules/patients/patients.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { careGroupRouter, invitationRouter } from './modules/care-group/care-group.routes.js';
import { medicationsRouter, patientMedicationsRouter } from './modules/medications/medications.routes.js';
import { dosesRouter, patientDosesRouter } from './modules/doses/doses.routes.js';
import { notificationsRouter, patientNotificationsRouter, pushSubscriptionsRouter } from './modules/notifications/notifications.routes.js';
import { patientPrescriptionsRouter, prescriptionsRouter } from './modules/prescriptions/prescriptions.routes.js';
import { patientProposalsRouter, proposalsRouter } from './modules/proposals/proposals.routes.js';
import { conversationsRouter, patientAssistantRouter } from './modules/assistant/assistant.routes.js';
import { dashboardRouter, patientReportsRouter } from './modules/reports/reports.routes.js';

export const app = express();

app.use(helmet()); // secure HTTP headers
app.use(express.json({ limit: '200kb' }));
app.use(cookieParser());
app.use(checkOrigin);

app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/patients/:id', careGroupRouter);
app.use('/api/patients/:id', patientNotificationsRouter);
app.use('/api/patients/:id', patientReportsRouter);
app.use('/api/patients/:id/medications', patientMedicationsRouter);
app.use('/api/patients/:id/doses', patientDosesRouter);
app.use('/api/patients/:id/prescriptions', patientPrescriptionsRouter);
app.use('/api/patients/:id/proposals', patientProposalsRouter);
app.use('/api/patients/:id/conversations', patientAssistantRouter);
app.use('/api/invitations', invitationRouter);
app.use('/api/medications', medicationsRouter);
app.use('/api/doses', dosesRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/push-subscriptions', pushSubscriptionsRouter);
app.use('/api/prescriptions', prescriptionsRouter);
app.use('/api/proposals', proposalsRouter);
app.use('/api/conversations', conversationsRouter);

app.use(notFound);
app.use(errorHandler);
