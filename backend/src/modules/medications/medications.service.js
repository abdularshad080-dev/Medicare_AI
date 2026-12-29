import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { getLocalParts } from '../../lib/time.js';
import { generateDosesForSchedule } from '../../jobs/doseGenerator.js';

async function requireMedicationAccess(userId, medicationId, permission, { allowArchived = false } = {}) {
  const medication = await prisma.medication.findUnique({
    where: { id: medicationId },
    include: {
      patient: { select: { id: true, timezone: true, archivedAt: true } },
    },
  });
  if (!medication) throw httpError(404, 'Medication not found');

  const member = await prisma.careMember.findFirst({
    where: { userId, patientId: medication.patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Medication not found');
  if (!allowArchived && medication.patient.archivedAt) {
    throw httpError(409, 'This patient profile is archived');
  }
  const perms = member.permissions.map((p) => p.permission);
  if (!perms.includes(permission)) throw httpError(403, 'You do not have permission');
  return medication;
}

function dedupeTimes(times) {
  const seen = new Set();
  const out = [];
  for (const t of times) {
    if (seen.has(t.localTime)) continue;
    seen.add(t.localTime);
    out.push({ localTime: t.localTime, doseAmount: t.doseAmount });
  }
  return out;
}

const includeCurrentSchedule = {
  schedules: {
    orderBy: { createdAt: 'desc' },
    include: { times: { orderBy: { localTime: 'asc' } } },
  },
  prescription: { select: { id: true, issuedOn: true, doctorName: true, status: true } },
};

export function listMedications(patientId) {
  return prisma.medication.findMany({
    where: { patientId },
    orderBy: [{ status: 'asc' }, { name: 'asc' }],
    include: includeCurrentSchedule,
  });
}

export async function getMedication(userId, medicationId) {
  await requireMedicationAccess(userId, medicationId, 'VIEW_PATIENT', { allowArchived: true });
  return prisma.medication.findUnique({
    where: { id: medicationId },
    include: includeCurrentSchedule,
  });
}

export async function createMedication(userId, patientId, { schedule, ...medInput }) {
  const patient = await prisma.patient.findUnique({ where: { id: patientId }, select: { timezone: true, archivedAt: true } });
  if (!patient) throw httpError(404, 'Patient not found');

  const todayKey = getLocalParts(new Date(), patient.timezone).dateKey;
  const times = schedule.frequency === 'AS_NEEDED' ? [] : dedupeTimes(schedule.times);

  const created = await prisma.$transaction(async (tx) => {
    const medication = await tx.medication.create({
      data: {
        patientId,
        ...medInput,
        status: 'ACTIVE',
      },
    });
    const newSchedule = await tx.medicationSchedule.create({
      data: {
        medicationId: medication.id,
        frequency: schedule.frequency,
        intervalDays: schedule.frequency === 'EVERY_N_DAYS' ? schedule.intervalDays : null,
        daysOfWeek: schedule.frequency === 'SPECIFIC_DAYS' ? [...new Set(schedule.daysOfWeek || [])] : null,
        startDate: new Date(schedule.startDate || todayKey),
        endDate: schedule.endDate ? new Date(schedule.endDate) : null,
        times: times.length > 0 ? { create: times } : undefined,
      },
      include: { times: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId,
        action: 'MEDICATION_CREATED',
        entityType: 'Medication',
        entityId: medication.id,
        metadata: { scheduleId: newSchedule.id },
      },
    });
    return { medication, newSchedule };
  });

  await generateDosesForSchedule({
    ...created.newSchedule,
    medication: { ...created.medication, patient },
  });

  return prisma.medication.findUnique({
    where: { id: created.medication.id },
    include: includeCurrentSchedule,
  });
}

// Editing medication metadata NEVER alters historical ScheduledDose snapshots.
export async function updateMedication(userId, medicationId, input) {
  const existing = await requireMedicationAccess(userId, medicationId, 'MANAGE_MEDICATIONS');
  return prisma.$transaction(async (tx) => {
    const updated = await tx.medication.update({
      where: { id: medicationId },
      data: input,
      include: includeCurrentSchedule,
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: existing.patientId,
        action: 'MEDICATION_UPDATED',
        entityType: 'Medication',
        entityId: medicationId,
      },
    });
    return updated;
  });
}

export async function setMedicationStatus(userId, medicationId, status) {
  const existing = await requireMedicationAccess(userId, medicationId, 'MANAGE_MEDICATIONS');
  const now = new Date();

  const updated = await prisma.$transaction(async (tx) => {
    const med = await tx.medication.update({
      where: { id: medicationId },
      data: { status },
      include: includeCurrentSchedule,
    });
    if (status !== 'ACTIVE') {
      // Cancel only future PENDING doses; past history stays intact.
      await tx.scheduledDose.updateMany({
        where: {
          status: 'PENDING',
          scheduledAt: { gt: now },
          schedule: { medicationId },
        },
        data: { status: 'CANCELLED' },
      });
      await tx.notification.updateMany({
        where: {
          status: 'QUEUED',
          dose: { schedule: { medicationId }, scheduledAt: { gt: now } },
        },
        data: { status: 'CANCELLED' },
      });
    }
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: existing.patientId,
        action: `MEDICATION_${status}`,
        entityType: 'Medication',
        entityId: medicationId,
      },
    });
    return med;
  });

  if (status === 'ACTIVE') {
    const activeSchedule = updated.schedules.find((s) => !s.replacedAt);
    if (activeSchedule) {
      await generateDosesForSchedule({
        ...activeSchedule,
        medication: { ...updated, patient: existing.patient },
      });
    }
  }
  return updated;
}

// Versioned schedule replacement: old schedule gets replacedAt, only future PENDING doses are cancelled,
// and all historical doses/logs remain completely unchanged.
export async function replaceSchedule(userId, medicationId, schedule) {
  const existing = await requireMedicationAccess(userId, medicationId, 'MANAGE_SCHEDULES');
  const now = new Date();
  const todayKey = getLocalParts(now, existing.patient.timezone).dateKey;
  const times = schedule.frequency === 'AS_NEEDED' ? [] : dedupeTimes(schedule.times);

  const newSchedule = await prisma.$transaction(async (tx) => {
    // Mark current active schedule(s) replaced.
    await tx.medicationSchedule.updateMany({
      where: { medicationId, replacedAt: null },
      data: { replacedAt: now },
    });
    // Cancel only future PENDING doses tied to this medication.
    await tx.scheduledDose.updateMany({
      where: {
        status: 'PENDING',
        scheduledAt: { gt: now },
        schedule: { medicationId },
      },
      data: { status: 'CANCELLED' },
    });
    await tx.notification.updateMany({
      where: {
        status: 'QUEUED',
        dose: { schedule: { medicationId }, scheduledAt: { gt: now } },
      },
      data: { status: 'CANCELLED' },
    });

    const created = await tx.medicationSchedule.create({
      data: {
        medicationId,
        frequency: schedule.frequency,
        intervalDays: schedule.frequency === 'EVERY_N_DAYS' ? schedule.intervalDays : null,
        daysOfWeek: schedule.frequency === 'SPECIFIC_DAYS' ? [...new Set(schedule.daysOfWeek || [])] : null,
        startDate: new Date(schedule.startDate || todayKey),
        endDate: schedule.endDate ? new Date(schedule.endDate) : null,
        times: times.length > 0 ? { create: times } : undefined,
      },
      include: { times: true },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: existing.patientId,
        action: 'SCHEDULE_REPLACED',
        entityType: 'Medication',
        entityId: medicationId,
        metadata: { scheduleId: created.id },
      },
    });
    return created;
  });

  if (existing.status === 'ACTIVE') {
    await generateDosesForSchedule({
      ...newSchedule,
      medication: { ...existing, patient: existing.patient },
    });
  }

  return prisma.medication.findUnique({
    where: { id: medicationId },
    include: includeCurrentSchedule,
  });
}
