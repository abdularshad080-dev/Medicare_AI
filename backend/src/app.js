import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { checkOrigin } from './middleware/origin.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { patientsRouter } from './modules/patients/patients.routes.js';
import { healthRouter } from './modules/health/health.routes.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { careGroupRouter, invitationRouter } from './modules/care-group/care-group.routes.js';

export const app = express();

app.use(helmet()); // secure HTTP headers
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(checkOrigin);
app.use('/api/health', healthRouter);
app.use('/api/auth', authRouter);
app.use('/api/patients', patientsRouter);
app.use('/api/patients/:id', careGroupRouter);
app.use('/api/invitations', invitationRouter);
app.use(notFound);
app.use(errorHandler);
