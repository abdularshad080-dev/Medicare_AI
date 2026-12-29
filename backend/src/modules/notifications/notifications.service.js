import { createHash } from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { formatLocalTime } from '../../lib/time.js';
import { buildSafeNotificationCopy, isPushConfigured, sendWebPush } from '../../providers/push.provider.js';
import { runReminderCycle } from '../../jobs/reminderProcessor.js';

const hashEndpoint = (endpoint) => createHash('sha256').update(endpoint).digest('hex');

export async function listNotifications(userId, { unreadOnly = false } = {}) {
  const [items, unreadCount] = await Promise.all([
    prisma.notification.findMany({
      where: {
        userId,
        channel: 'IN_APP',
        status: 'SENT',
        ...(unreadOnly ? { readAt: null } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        patient: { select: { id: true, fullName: true, timezone: true } },
        dose: { select: { id: true, scheduledAt: true, status: true, medicationName: true, strength: true, doseAmount: true } },
      },
    }),
    prisma.notification.count({
      where: { userId, channel: 'IN_APP', status: 'SENT', readAt: null },
    }),
  ]);

  const notifications = items.map((n) => {
    const safe = buildSafeNotificationCopy(n.type);
    return {
      id: n.id,
      type: n.type,
      title: safe.title,
      message: safe.body,
      patientId: n.patientId,
      patientName: n.patient.fullName,
      doseId: n.doseId,
      doseStatus: n.dose?.status ?? null,
      doseTime: n.dose ? formatLocalTime(n.dose.scheduledAt, n.patient.timezone) : null,
      // Inside the authenticated app screen, caregivers can see which medicine needs attention.
      detail: n.dose ? `${n.dose.medicationName}${n.dose.strength ? ` ${n.dose.strength}` : ''} (${n.dose.doseAmount})` : null,
      readAt: n.readAt,
      createdAt: n.createdAt,
    };
  });

  return { notifications, unreadCount };
}

export async function markRead(userId, notificationId) {
  const { count } = await prisma.notification.updateMany({
    where: { id: notificationId, userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (!count) {
    const exists = await prisma.notification.findFirst({ where: { id: notificationId, userId }, select: { id: true } });
    if (!exists) throw httpError(404, 'Notification not found');
  }
}

export function markAllRead(userId) {
  return prisma.notification.updateMany({
    where: { userId, channel: 'IN_APP', readAt: null },
    data: { readAt: new Date() },
  });
}

export async function getPreference(userId, patientId) {
  const pref = await prisma.notificationPreference.findUnique({
    where: { userId_patientId: { userId, patientId } },
  });
  return pref ?? { userId, patientId, pushEnabled: true, dailySummary: false };
}

export function setPreference(userId, patientId, { pushEnabled, dailySummary }) {
  return prisma.notificationPreference.upsert({
    where: { userId_patientId: { userId, patientId } },
    create: { userId, patientId, pushEnabled, dailySummary },
    update: { pushEnabled, dailySummary },
  });
}

export function listPushSubscriptions(userId) {
  return prisma.pushSubscription.findMany({
    where: { userId },
    select: { id: true, endpoint: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
}

export function savePushSubscription(userId, { endpoint, keys }) {
  const endpointHash = hashEndpoint(endpoint);
  return prisma.pushSubscription.upsert({
    where: { endpointHash },
    create: { userId, endpointHash, endpoint, p256dh: keys.p256dh, auth: keys.auth },
    update: { userId, p256dh: keys.p256dh, auth: keys.auth },
    select: { id: true, endpoint: true, createdAt: true },
  });
}

export async function deletePushSubscription(userId, id) {
  const { count } = await prisma.pushSubscription.deleteMany({ where: { id, userId } });
  if (!count) throw httpError(404, 'Subscription not found');
}

export async function runPatientReminders(patientId) {
  return runReminderCycle({ patientId });
}

export async function sendTestPush(userId) {
  if (!isPushConfigured()) {
    throw httpError(503, 'Push notifications are not configured on the server yet (missing VAPID keys).');
  }
  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subs.length === 0) {
    throw httpError(400, 'No device is subscribed yet. Tap "Enable alerts on this device" first.');
  }

  let sent = 0;
  let removed = 0;
  const errors = [];

  for (const sub of subs) {
    try {
      const result = await sendWebPush(sub, {
        type: 'TEST',
        tag: `test-${Date.now()}`,
        url: '/notifications',
      });
      if (result.delivered) sent += 1;
      if (result.expired) {
        await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
        removed += 1;
      }
    } catch (error) {
      errors.push(String(error?.message || 'Push service error'));
    }
  }

  if (sent === 0 && errors.length > 0) {
    throw httpError(502, `Push delivery failed: ${errors[0]}`);
  }
  return { sent, removed, totalDevices: subs.length };
}
