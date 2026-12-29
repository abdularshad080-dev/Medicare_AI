import { prisma } from '../lib/prisma.js';
import { formatLocalTime } from '../lib/time.js';
import { sendWebPush } from '../providers/push.provider.js';

const UPCOMING_MINUTES = 15;
const MAX_ATTEMPTS = 5;

// Step 1: Mark overdue PENDING doses past each patient's configurable escalation window as UNCONFIRMED.
export async function markUnconfirmedDoses(now = new Date(), patientId = undefined) {
  const candidates = await prisma.scheduledDose.findMany({
    where: {
      ...(patientId ? { patientId } : {}),
      status: 'PENDING',
      scheduledAt: { lt: now },
      OR: [{ snoozedUntil: null }, { snoozedUntil: { lt: now } }],
      patient: { archivedAt: null },
    },
    select: {
      id: true,
      scheduledAt: true,
      snoozedUntil: true,
      patient: { select: { escalateAfterMinutes: true } },
    },
  });

  let updated = 0;
  for (const dose of candidates) {
    const escalateMs = (dose.patient.escalateAfterMinutes || 60) * 60 * 1000;
    const referenceTime = dose.snoozedUntil && dose.snoozedUntil > dose.scheduledAt ? dose.snoozedUntil : dose.scheduledAt;
    if (now.getTime() - referenceTime.getTime() < escalateMs) continue;

    const { count } = await prisma.scheduledDose.updateMany({
      where: { id: dose.id, status: 'PENDING' },
      data: { status: 'UNCONFIRMED' },
    });
    if (count > 0) updated += 1;
  }
  return updated;
}

// Step 2: Queue idempotent IN_APP + PUSH reminders (UPCOMING, DUE, FOLLOW_UP, UNCONFIRMED, ESCALATION).
export async function queueDoseReminders(now = new Date(), patientId = undefined) {
  const upcomingHorizon = new Date(now.getTime() + UPCOMING_MINUTES * 60 * 1000);
  const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);

  const doses = await prisma.scheduledDose.findMany({
    where: {
      ...(patientId ? { patientId } : {}),
      status: { in: ['PENDING', 'UNCONFIRMED'] },
      scheduledAt: { gte: dayAgo, lte: upcomingHorizon },
      patient: { archivedAt: null },
    },
    include: {
      patient: {
        include: {
          members: {
            where: {
              revokedAt: null,
              permissions: { some: { permission: 'RECEIVE_ALERTS' } },
            },
            select: { userId: true, role: true },
          },
          preferences: true,
        },
      },
    },
  });

  const rows = [];
  for (const dose of doses) {
    const effectiveTime = dose.snoozedUntil && dose.snoozedUntil > dose.scheduledAt
      ? dose.snoozedUntil
      : dose.scheduledAt;
    const followUpMs = (dose.patient.followUpMinutes || 15) * 60 * 1000;
    const elapsedMs = now.getTime() - effectiveTime.getTime();

    const typesToQueue = [];
    if (dose.status === 'UNCONFIRMED') {
      typesToQueue.push('UNCONFIRMED');
      typesToQueue.push('ESCALATION');
    } else if (dose.snoozedUntil && dose.snoozedUntil <= now) {
      typesToQueue.push('SNOOZED');
    } else if (elapsedMs >= followUpMs) {
      typesToQueue.push('FOLLOW_UP');
    } else if (effectiveTime <= now) {
      typesToQueue.push('DUE');
    } else if (effectiveTime <= upcomingHorizon) {
      typesToQueue.push('UPCOMING');
    }
    if (typesToQueue.length === 0) continue;

    const prefsByUser = new Map(dose.patient.preferences.map((p) => [p.userId, p]));
    const hasCaregivers = dose.patient.members.some((m) => m.role !== 'PATIENT');

    for (const type of typesToQueue) {
      const sendAt = type === 'UPCOMING' ? new Date(Math.min(effectiveTime.getTime(), now.getTime())) : now;
      const bucket = type === 'SNOOZED' ? dose.snoozedUntil.toISOString() : '';

      for (const member of dose.patient.members) {
        // Escalation alerts target caregivers when caregivers exist; otherwise notify all RECEIVE_ALERTS members.
        if (type === 'ESCALATION' && hasCaregivers && member.role === 'PATIENT') continue;

        const pref = prefsByUser.get(member.userId);
        rows.push({
          userId: member.userId,
          patientId: dose.patientId,
          doseId: dose.id,
          type,
          channel: 'IN_APP',
          dedupeKey: `IN_APP:${member.userId}:${dose.id}:${type}:${bucket}`,
          sendAt,
          status: 'QUEUED',
        });

        if (pref ? pref.pushEnabled : true) {
          rows.push({
            userId: member.userId,
            patientId: dose.patientId,
            doseId: dose.id,
            type,
            channel: 'PUSH',
            dedupeKey: `PUSH:${member.userId}:${dose.id}:${type}:${bucket}`,
            sendAt,
            status: 'QUEUED',
          });
        }
      }
    }
  }

  if (rows.length === 0) return 0;
  const result = await prisma.notification.createMany({ data: rows, skipDuplicates: true });
  return result.count;
}

// Step 3: Claim and deliver due QUEUED notifications with membership re-check & retry backoff.
export async function deliverQueuedNotifications(now = new Date(), { limit = 50, patientId = undefined } = {}) {
  const due = await prisma.notification.findMany({
    where: {
      ...(patientId ? { patientId } : {}),
      status: 'QUEUED',
      sendAt: { lte: now },
      attempts: { lt: MAX_ATTEMPTS },
    },
    orderBy: { sendAt: 'asc' },
    take: limit,
    include: {
      patient: { select: { fullName: true, timezone: true, showMedicineInPush: true } },
      dose: { select: { id: true, status: true, scheduledAt: true, medicationName: true, strength: true, doseAmount: true } },
    },
  });

  let sent = 0;
  let cancelled = 0;
  let failed = 0;

  for (const n of due) {
    const claimed = await prisma.notification.updateMany({
      where: { id: n.id, status: 'QUEUED' },
      data: { status: 'SENDING', lockedAt: now, attempts: { increment: 1 } },
    });
    if (claimed.count === 0) continue;

    const stillAllowed = await prisma.careMember.findFirst({
      where: {
        userId: n.userId,
        patientId: n.patientId,
        revokedAt: null,
        patient: { archivedAt: null },
        permissions: { some: { permission: 'RECEIVE_ALERTS' } },
      },
      select: { id: true },
    });

    const doseAlreadyDone = n.dose && !['PENDING', 'UNCONFIRMED'].includes(n.dose.status);
    if (!stillAllowed || doseAlreadyDone) {
      await prisma.notification.update({
        where: { id: n.id },
        data: { status: 'CANCELLED', lockedAt: null },
      });
      cancelled += 1;
      continue;
    }

    try {
      if (n.channel === 'IN_APP') {
        await prisma.notification.update({
          where: { id: n.id },
          data: { status: 'SENT', lockedAt: null, lastError: null },
        });
        sent += 1;
      } else if (n.channel === 'PUSH') {
        const subs = await prisma.pushSubscription.findMany({ where: { userId: n.userId } });
        if (subs.length === 0) {
          await prisma.notification.update({
            where: { id: n.id },
            data: { status: 'CANCELLED', lockedAt: null, lastError: 'No active push subscription' },
          });
          cancelled += 1;
        } else {
          const doseInfo = n.dose
            ? {
                id: n.dose.id,
                patientName: n.patient.fullName,
                localTime: formatLocalTime(n.dose.scheduledAt, n.patient.timezone),
                ...(n.patient.showMedicineInPush
                  ? {
                      medicationName: n.dose.medicationName,
                      strength: n.dose.strength,
                      doseAmount: n.dose.doseAmount,
                    }
                  : {}),
              }
            : null;
          const targetUrl = n.dose ? `/reminder/${n.dose.id}` : `/patients/${n.patientId}`;

          let deliveredAny = false;
          for (const sub of subs) {
            const result = await sendWebPush(sub, {
              type: n.type,
              tag: `dose-${n.doseId ?? n.id}-${n.type}`,
              url: targetUrl,
              doseInfo,
            });
            if (result.expired) {
              await prisma.pushSubscription.deleteMany({ where: { id: sub.id } });
            } else if (result.delivered) {
              deliveredAny = true;
            }
          }
          await prisma.notification.update({
            where: { id: n.id },
            data: {
              status: deliveredAny ? 'SENT' : 'CANCELLED',
              lockedAt: null,
              lastError: deliveredAny ? null : 'No active valid push subscription',
            },
          });
          if (deliveredAny) sent += 1;
          else cancelled += 1;
        }
      } else {
        await prisma.notification.update({
          where: { id: n.id },
          data: { status: 'SENT', lockedAt: null },
        });
        sent += 1;
      }
    } catch (error) {
      const nextAttempts = n.attempts + 1;
      const backoffMs = Math.min(60, 2 ** nextAttempts) * 60 * 1000;
      await prisma.notification.update({
        where: { id: n.id },
        data: {
          status: nextAttempts >= MAX_ATTEMPTS ? 'FAILED' : 'QUEUED',
          sendAt: new Date(now.getTime() + backoffMs),
          lockedAt: null,
          lastError: String(error?.message || 'Delivery failed').slice(0, 500),
        },
      });
      failed += 1;
    }
  }

  return { sent, cancelled, failed };
}

export async function runReminderCycle({ now = new Date(), patientId = undefined } = {}) {
  const unconfirmed = await markUnconfirmedDoses(now, patientId);
  const queued = await queueDoseReminders(now, patientId);
  const delivery = await deliverQueuedNotifications(now, { patientId });
  return { unconfirmed, queued, ...delivery };
}
