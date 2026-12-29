import { prisma } from '../lib/prisma.js';
import {
  addDaysToDateKey,
  dayOfWeekForDateKey,
  daysBetweenDateKeys,
  getLocalParts,
  localToUtc,
  toDateKey,
} from '../lib/time.js';

function shouldRunOnDate(schedule, dateKey) {
  const startKey = toDateKey(schedule.startDate);
  if (dateKey < startKey) return false;
  if (schedule.endDate && dateKey > toDateKey(schedule.endDate)) return false;

  switch (schedule.frequency) {
    case 'DAILY':
      return true;
    case 'SPECIFIC_DAYS': {
      const days = Array.isArray(schedule.daysOfWeek) ? schedule.daysOfWeek.map(Number) : [];
      return days.includes(dayOfWeekForDateKey(dateKey));
    }
    case 'EVERY_N_DAYS': {
      const n = Math.max(1, Number(schedule.intervalDays || 1));
      const diff = daysBetweenDateKeys(startKey, dateKey);
      return diff >= 0 && diff % n === 0;
    }
    case 'AS_NEEDED':
    default:
      return false;
  }
}

// Idempotently generate ScheduledDose rows for a single schedule across [today, today + daysAhead].
// Uses skipDuplicates on the unique key (scheduleId, scheduledAt) so re-runs are completely safe.
export async function generateDosesForSchedule(schedule, { daysAhead = 3, now = new Date() } = {}) {
  if (!schedule || schedule.replacedAt || schedule.frequency === 'AS_NEEDED') return 0;
  const medication = schedule.medication;
  if (!medication || medication.status !== 'ACTIVE') return 0;
  const patient = medication.patient;
  if (!patient || patient.archivedAt) return 0;

  const todayKey = getLocalParts(now, patient.timezone).dateKey;
  const rows = [];

  for (let offset = 0; offset <= daysAhead; offset += 1) {
    const dateKey = addDaysToDateKey(todayKey, offset);
    if (!shouldRunOnDate(schedule, dateKey)) continue;

    for (const slot of schedule.times) {
      const scheduledAt = localToUtc(dateKey, slot.localTime, patient.timezone);
      rows.push({
        patientId: medication.patientId,
        scheduleId: schedule.id,
        scheduledAt,
        status: 'PENDING',
        medicationName: medication.name,
        strength: medication.strength,
        doseAmount: slot.doseAmount,
      });
    }
  }

  if (rows.length === 0) return 0;
  const result = await prisma.scheduledDose.createMany({
    data: rows,
    skipDuplicates: true,
  });
  return result.count;
}

export async function generateDosesForPatient(patientId, { daysAhead = 3, now = new Date() } = {}) {
  const schedules = await prisma.medicationSchedule.findMany({
    where: {
      replacedAt: null,
      frequency: { not: 'AS_NEEDED' },
      medication: { patientId, status: 'ACTIVE', patient: { archivedAt: null } },
    },
    include: {
      times: true,
      medication: { include: { patient: { select: { timezone: true, archivedAt: true } } } },
    },
  });

  let created = 0;
  for (const schedule of schedules) {
    created += await generateDosesForSchedule(schedule, { daysAhead, now });
  }
  return created;
}

export async function generateAllUpcomingDoses({ daysAhead = 3, now = new Date() } = {}) {
  const schedules = await prisma.medicationSchedule.findMany({
    where: {
      replacedAt: null,
      frequency: { not: 'AS_NEEDED' },
      medication: { status: 'ACTIVE', patient: { archivedAt: null } },
    },
    include: {
      times: true,
      medication: { include: { patient: { select: { timezone: true, archivedAt: true } } } },
    },
  });

  let created = 0;
  for (const schedule of schedules) {
    created += await generateDosesForSchedule(schedule, { daysAhead, now });
  }
  return created;
}
