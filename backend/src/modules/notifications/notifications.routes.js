import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { requirePermission } from '../../middleware/permission.js';
import { validate } from '../../middleware/validate.js';
import { getVapidPublicKey, isPushConfigured } from '../../providers/push.provider.js';
import * as notifications from './notifications.service.js';

const prefSchema = z.object({
  pushEnabled: z.boolean(),
  dailySummary: z.boolean(),
});

const pushSubSchema = z.object({
  endpoint: z.string().url().max(2000),
  keys: z.object({
    p256dh: z.string().min(10).max(500),
    auth: z.string().min(6).max(200),
  }),
});

// Mounted at /api/notifications
export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

notificationsRouter.get('/', async (req, res) => {
  const unreadOnly = req.query.unread === 'true';
  res.json(await notifications.listNotifications(req.user.id, { unreadOnly }));
});
notificationsRouter.get('/vapid-public-key', (req, res) => {
  res.json({ configured: isPushConfigured(), publicKey: getVapidPublicKey() });
});
notificationsRouter.post('/test-push', async (req, res) => {
  res.json(await notifications.sendTestPush(req.user.id));
});
notificationsRouter.post('/:notificationId/read', async (req, res) => {
  await notifications.markRead(req.user.id, req.params.notificationId);
  res.status(204).end();
});
notificationsRouter.post('/read-all', async (req, res) => {
  await notifications.markAllRead(req.user.id);
  res.status(204).end();
});

// Mounted at /api/push-subscriptions
export const pushSubscriptionsRouter = Router();
pushSubscriptionsRouter.use(requireAuth);

pushSubscriptionsRouter.get('/', async (req, res) => {
  res.json({ subscriptions: await notifications.listPushSubscriptions(req.user.id) });
});
pushSubscriptionsRouter.post('/', validate(pushSubSchema), async (req, res) => {
  res.status(201).json({ subscription: await notifications.savePushSubscription(req.user.id, req.body) });
});
pushSubscriptionsRouter.delete('/:id', async (req, res) => {
  await notifications.deletePushSubscription(req.user.id, req.params.id);
  res.status(204).end();
});

// Mounted at /api/patients/:id
export const patientNotificationsRouter = Router({ mergeParams: true });

patientNotificationsRouter.get('/notification-preferences', requireAuth, requirePermission('VIEW_PATIENT', { allowArchived: true }), async (req, res) => {
  res.json({ preference: await notifications.getPreference(req.user.id, req.params.id) });
});
patientNotificationsRouter.put('/notification-preferences', requireAuth, requirePermission('VIEW_PATIENT'), validate(prefSchema), async (req, res) => {
  res.json({ preference: await notifications.setPreference(req.user.id, req.params.id, req.body) });
});
patientNotificationsRouter.post('/reminders/run', requireAuth, requirePermission('VIEW_PATIENT'), async (req, res) => {
  res.json(await notifications.runPatientReminders(req.params.id));
});
