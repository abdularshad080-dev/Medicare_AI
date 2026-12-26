import express from 'express';
import helmet from 'helmet';
import { healthRouter } from './modules/health/health.routes.js';
import { errorHandler, notFound } from './middleware/errors.js';

export const app = express();

app.use(helmet()); // secure HTTP headers
app.use(express.json({ limit: '100kb' }));
app.use('/api/health', healthRouter);
app.use(notFound);
app.use(errorHandler);
