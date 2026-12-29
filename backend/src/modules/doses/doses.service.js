import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { formatLocalTime, getLocalParts, utcBoundsForLocalDay } from '../../lib/time.js';
import { computeAdherence } from '../../lib/adherence.js';
import { generateDosesForPatient } from '../../jobs/doseGenerator.js';
import { markUnconfirmedDoses } from '../../jobs/reminderProcessor.js';

async function requireDoseAccess(userId, doseId, permission) {
  const dose = await prisma.scheduledDose.findUnique({
    where: { id: doseId },
    include: {
      patient: { select: { id: true, timezone: true, archivedAt: true } },
    },
  });
  if (!dose) throw httpError(404, 'Dose not found');

  const member = await prisma.careMember.findFirst({
    where: { userId, patientId: dose.patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Dose not found');
  if (dose.patient.archivedAt) throw httpError(409, 'This patient profile is archived');
  const perms = member.permissions.map((p) => p.permission);
  if (!perms.includes(permission)) throw httpError(403, 'You do not have permission');
  return dose;
}

const doseInclude = {
  logs: {
    orderBy: { createdAt: 'desc' },
    include: { recordedBy: { select: { id: true, fullName: true } } },
  },
  schedule: {
    select: {
      medicationId: true,
      medication: { select: { instructions: true, form: true, status: true } },
    },
  },
};

export async function getDose(userId, doseId) {
  const dose = await requireDoseAccess(userId, doseId, 'VIEW_PATIENT');
  const full = await prisma.scheduledDose.findUnique({
    where: { id: doseId },
    include: {
      ...doseInclude,
      patient: { select: { id: true, fullName: true, timezone: true } },
    },
  });
  return {
    ...full,
    localTime: formatLocalTime(full.scheduledAt, dose.patient.timezone),
    dateKey: getLocalParts(full.scheduledAt, dose.patient.timezone).dateKey,
  };
}

export async function listDoses(patientId, timezone, { date, from, to } = {}) {
  const now = new Date();
  // Ensure upcoming doses exist and overdue doses transition to UNCONFIRMED (idempotent).
  await generateDosesForPatient(patientId, { daysAhead: 3, now });
  await markUnconfirmedDoses(now, patientId);

  let start;
  let end;
  const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
  const todayKey = getLocalParts(now, timezone).dateKey;

  if (from && to && dateRegex.test(from) && dateRegex.test(to)) {
    start = utcBoundsForLocalDay(from, timezone).start;
    end = utcBoundsForLocalDay(to, timezone).end;
  } else {
    const target = date && dateRegex.test(date) ? date : todayKey;
    ({ start, end } = utcBoundsForLocalDay(target, timezone));
  }

  const doses = await prisma.scheduledDose.findMany({
    where: {
      patientId,
      scheduledAt: { gte: start, lt: end },
      status: { not: 'CANCELLED' },
    },
    orderBy: { scheduledAt: 'asc' },
    include: doseInclude,
  });

  const decorated = doses.map((d) => ({
    ...d,
    localTime: formatLocalTime(d.scheduledAt, timezone),
    dateKey: getLocalParts(d.scheduledAt, timezone).dateKey,
  }));

  return {
    date: date && dateRegex.test(date) ? date : todayKey,
    timezone,
    doses: decorated,
    summary: computeAdherence(decorated, now),
  };
}

export async function recordDose(userId, doseId, status, { note, takenAt } = {}) {
  const dose = await requireDoseAccess(userId, doseId, 'RECORD_DOSES');
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    // Conditional update prevents two caregivers racing on the same dose.
    const { count } = await tx.scheduledDose.updateMany({
      where: {
        id: doseId,
        status: { in: ['PENDING', 'UNCONFIRMED', 'MISSED', 'SKIPPED'] },
      },
      data: { status, snoozedUntil: null },
    });
    if (count === 0) {
      throw httpError(409, status === 'TAKEN' ? 'This dose is already marked taken' : 'Dose cannot be updated from its current status');
    }

    await tx.medicationLog.create({
      data: {
        doseId,
        recordedById: userId,
        action: status,
        method: 'WEB',
        takenAt: status === 'TAKEN' ? (takenAt ? new Date(takenAt) : now) : null,
        note: note || null,
      },
    });

    // Cancel any queued reminders for this resolved dose.
    await tx.notification.updateMany({
      where: { doseId, status: 'QUEUED' },
      data: { status: 'CANCELLED' },
    });

    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: dose.patientId,
        action: `DOSE_${status}`,
        entityType: 'ScheduledDose',
        entityId: doseId,
      },
    });
  });

  const updated = await prisma.scheduledDose.findUnique({ where: { id: doseId }, include: doseInclude });
  return { ...updated, localTime: formatLocalTime(updated.scheduledAt, dose.patient.timezone) };
}

export async function snoozeDose(userId, doseId, { minutes = 15, note } = {}) {
  const dose = await requireDoseAccess(userId, doseId, 'RECORD_DOSES');
  const snoozedUntil = new Date(Date.now() + minutes * 60 * 1000);

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.scheduledDose.updateMany({
      where: { id: doseId, status: { in: ['PENDING', 'UNCONFIRMED'] } },
      data: { status: 'PENDING', snoozedUntil },
    });
    if (count === 0) throw httpError(409, 'Only pending or unconfirmed doses can be snoozed');

    await tx.medicationLog.create({
      data: {
        doseId,
        recordedById: userId,
        action: 'SNOOZED',
        method: 'WEB',
        note: note || `Snoozed for ${minutes} minutes`,
      },
    });
    await tx.notification.updateMany({
      where: { doseId, status: 'QUEUED' },
      data: { status: 'CANCELLED' },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: dose.patientId,
        action: 'DOSE_SNOOZED',
        entityType: 'ScheduledDose',
        entityId: doseId,
        metadata: { minutes },
      },
    });
  });

  const updated = await prisma.scheduledDose.findUnique({ where: { id: doseId }, include: doseInclude });
  return { ...updated, localTime: formatLocalTime(updated.scheduledAt, dose.patient.timezone) };
}

// Logs are append-only: undoing appends an UNDONE entry and restores the dose to PENDING.
export async function undoDose(userId, doseId, { note } = {}) {
  const dose = await requireDoseAccess(userId, doseId, 'RECORD_DOSES');

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.scheduledDose.updateMany({
      where: { id: doseId, status: { in: ['TAKEN', 'SKIPPED', 'MISSED'] } },
      data: { status: 'PENDING', snoozedUntil: null },
    });
    if (count === 0) throw httpError(409, 'This dose has no recorded outcome to undo');

    await tx.medicationLog.create({
      data: {
        doseId,
        recordedById: userId,
        action: 'UNDONE',
        method: 'WEB',
        note: note || 'Status undone',
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: dose.patientId,
        action: 'DOSE_UNDONE',
        entityType: 'ScheduledDose',
        entityId: doseId,
      },
    });
  });

  const updated = await prisma.scheduledDose.findUnique({ where: { id: doseId }, include: doseInclude });
  return { ...updated, localTime: formatLocalTime(updated.scheduledAt, dose.patient.timezone) };
}
