import { prisma } from '../../lib/prisma.js';
import { addDaysToDateKey, formatLocalTime, getLocalParts, utcBoundsForLocalDay } from '../../lib/time.js';
import { computeAdherence } from '../../lib/adherence.js';
import { generateDosesForPatient } from '../../jobs/doseGenerator.js';
import { markUnconfirmedDoses } from '../../jobs/reminderProcessor.js';

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\r\n]/.test(str)) return `"${str.replaceAll('"', '""')}"`;
  return str;
}

export async function getGlobalDashboard(user) {
  const now = new Date();
  const memberships = await prisma.careMember.findMany({
    where: {
      userId: user.id,
      revokedAt: null,
      patient: { archivedAt: null },
      permissions: { some: { permission: 'VIEW_PATIENT' } },
    },
    include: {
      permissions: true,
      patient: {
        select: {
          id: true,
          fullName: true,
          bloodGroup: true,
          timezone: true,
          _count: {
            select: {
              medications: { where: { status: 'ACTIVE' } },
              prescriptions: { where: { status: 'NEEDS_REVIEW' } },
              proposals: { where: { status: 'PENDING' } },
              allergies: true,
            },
          },
        },
      },
    },
  });

  const patientCards = [];
  const attentionDoses = [];
  let totalPendingReviews = 0;
  let totalPendingProposals = 0;

  for (const m of memberships) {
    const p = m.patient;
    await generateDosesForPatient(p.id, { daysAhead: 1, now });
    await markUnconfirmedDoses(now, p.id);

    const todayKey = getLocalParts(now, p.timezone).dateKey;
    const { start, end } = utcBoundsForLocalDay(todayKey, p.timezone);
    const todayDoses = await prisma.scheduledDose.findMany({
      where: { patientId: p.id, scheduledAt: { gte: start, lt: end }, status: { not: 'CANCELLED' } },
      orderBy: { scheduledAt: 'asc' },
    });
    const summary = computeAdherence(todayDoses, now);
    totalPendingReviews += p._count.prescriptions;
    totalPendingProposals += p._count.proposals;

    for (const d of todayDoses) {
      if (d.status === 'PENDING' || d.status === 'UNCONFIRMED') {
        attentionDoses.push({
          id: d.id,
          patientId: p.id,
          patientName: p.fullName,
          medicationName: d.medicationName,
          strength: d.strength,
          doseAmount: d.doseAmount,
          status: d.status,
          scheduledAt: d.scheduledAt,
          localTime: formatLocalTime(d.scheduledAt, p.timezone),
          canRecord: m.permissions.some((x) => x.permission === 'RECORD_DOSES'),
        });
      }
    }

    patientCards.push({
      id: p.id,
      fullName: p.fullName,
      bloodGroup: p.bloodGroup,
      role: m.role,
      activeMedications: p._count.medications,
      needsReview: p._count.prescriptions,
      pendingProposals: p._count.proposals,
      allergiesCount: p._count.allergies,
      today: summary,
    });
  }

  attentionDoses.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));

  const [unreadNotifications, pendingInvitations, pendingProposalsList] = await Promise.all([
    prisma.notification.count({ where: { userId: user.id, channel: 'IN_APP', status: 'SENT', readAt: null } }),
    user.emailVerified
      ? prisma.invitation.count({ where: { email: user.email, status: 'PENDING', expiresAt: { gt: now } } })
      : Promise.resolve(0),
    prisma.medicationProposal.findMany({
      where: {
        status: 'PENDING',
        patient: {
          archivedAt: null,
          members: { some: { userId: user.id, revokedAt: null } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: {
        patient: { select: { id: true, fullName: true } },
        proposedBy: { select: { fullName: true } },
        targetMedication: { select: { name: true, strength: true } },
      },
    }),
  ]);

  return {
    summary: {
      patientsCount: patientCards.length,
      dosesNeedingAttention: attentionDoses.length,
      unconfirmedCount: attentionDoses.filter((d) => d.status === 'UNCONFIRMED').length,
      pendingReviews: totalPendingReviews,
      pendingProposals: totalPendingProposals,
      unreadNotifications,
      pendingInvitations,
    },
    attentionDoses: attentionDoses.slice(0, 12),
    pendingProposals: pendingProposalsList,
    patients: patientCards,
  };
}

export async function getPatientDashboard(patientId, timezone) {
  const now = new Date();
  await generateDosesForPatient(patientId, { daysAhead: 2, now });
  await markUnconfirmedDoses(now, patientId);

  const todayKey = getLocalParts(now, timezone).dateKey;
  const { start: todayStart, end: todayEnd } = utcBoundsForLocalDay(todayKey, timezone);
  const weekStart = utcBoundsForLocalDay(addDaysToDateKey(todayKey, -6), timezone).start;

  const [todayDoses, weekDoses, activeMedications, pendingPrescriptions, allergiesCount, membersCount] = await Promise.all([
    prisma.scheduledDose.findMany({
      where: { patientId, scheduledAt: { gte: todayStart, lt: todayEnd }, status: { not: 'CANCELLED' } },
      orderBy: { scheduledAt: 'asc' },
      include: { logs: { orderBy: { createdAt: 'desc' }, take: 3, include: { recordedBy: { select: { fullName: true } } } } },
    }),
    prisma.scheduledDose.findMany({
      where: { patientId, scheduledAt: { gte: weekStart, lte: now }, status: { not: 'CANCELLED' } },
    }),
    prisma.medication.count({ where: { patientId, status: 'ACTIVE' } }),
    prisma.prescription.count({ where: { patientId, status: 'NEEDS_REVIEW' } }),
    prisma.allergy.count({ where: { patientId } }),
    prisma.careMember.count({ where: { patientId, revokedAt: null } }),
  ]);

  return {
    todayDate: todayKey,
    timezone,
    counts: { activeMedications, pendingPrescriptions, allergiesCount, membersCount },
    todaySummary: computeAdherence(todayDoses, now),
    weekSummary: computeAdherence(weekDoses, now),
    todayDoses: todayDoses.map((d) => ({ ...d, localTime: formatLocalTime(d.scheduledAt, timezone) })),
  };
}

export async function getAdherenceReport(patientId, timezone, days = 30) {
  const now = new Date();
  const todayKey = getLocalParts(now, timezone).dateKey;
  const startKey = addDaysToDateKey(todayKey, -(days - 1));
  const { start } = utcBoundsForLocalDay(startKey, timezone);
  const { end } = utcBoundsForLocalDay(todayKey, timezone);

  const [patient, doses, clinicalNotes] = await Promise.all([
    prisma.patient.findUnique({
      where: { id: patientId },
      select: {
        id: true,
        fullName: true,
        dateOfBirth: true,
        bloodGroup: true,
        timezone: true,
        allergies: { orderBy: { substance: 'asc' } },
        conditions: { where: { resolvedOn: null }, orderBy: { name: 'asc' } },
        emergencyContacts: { orderBy: { priority: 'asc' } },
      },
    }),
    prisma.scheduledDose.findMany({
      where: { patientId, scheduledAt: { gte: start, lt: end } },
      orderBy: { scheduledAt: 'desc' },
      include: {
        schedule: { select: { medicationId: true } },
        logs: { orderBy: { createdAt: 'desc' }, take: 1, include: { recordedBy: { select: { fullName: true } } } },
      },
    }),
    prisma.clinicalNote.findMany({
      where: { patientId },
      orderBy: { createdAt: 'desc' },
      take: 10,
      include: { author: { select: { fullName: true } } },
    }),
  ]);

  const passedDoses = doses.filter((d) => d.scheduledAt <= now || ['TAKEN', 'SKIPPED', 'MISSED', 'UNCONFIRMED'].includes(d.status));
  const overall = computeAdherence(passedDoses, now);

  // Daily breakdown series
  const byDay = new Map();
  for (let i = 0; i < days; i += 1) {
    const dk = addDaysToDateKey(startKey, i);
    byDay.set(dk, []);
  }
  for (const d of passedDoses) {
    const dk = getLocalParts(d.scheduledAt, timezone).dateKey;
    if (byDay.has(dk)) byDay.get(dk).push(d);
  }
  const daily = [...byDay.entries()].map(([date, list]) => ({
    date,
    ...computeAdherence(list, now),
  }));

  // Per-medication breakdown
  const byMed = new Map();
  for (const d of passedDoses) {
    if (d.status === 'CANCELLED') continue;
    const key = `${d.medicationName}||${d.strength ?? ''}`;
    if (!byMed.has(key)) byMed.set(key, { name: d.medicationName, strength: d.strength, doses: [] });
    byMed.get(key).doses.push(d);
  }
  const medications = [...byMed.values()].map((m) => ({
    name: m.name,
    strength: m.strength,
    ...computeAdherence(m.doses, now),
  }));

  return {
    generatedAt: now.toISOString(),
    range: { days, startDate: startKey, endDate: todayKey },
    patient,
    overall,
    daily,
    medications,
    clinicalNotes,
    recentDoses: passedDoses.filter((d) => d.status !== 'CANCELLED').slice(0, 40).map((d) => ({
      id: d.id,
      dateKey: getLocalParts(d.scheduledAt, timezone).dateKey,
      localTime: formatLocalTime(d.scheduledAt, timezone),
      medicationName: d.medicationName,
      strength: d.strength,
      doseAmount: d.doseAmount,
      status: d.status,
      recordedBy: d.logs[0]?.recordedBy?.fullName ?? null,
    })),
  };
}

export async function exportAdherenceCsv(patientId, timezone, days = 30) {
  const report = await getAdherenceReport(patientId, timezone, days);
  const lines = [
    ['Date', 'Time', 'Medication', 'Strength', 'Dose', 'Status', 'Recorded By'].join(','),
    ...report.recentDoses.map((d) =>
      [d.dateKey, d.localTime, d.medicationName, d.strength ?? '', d.doseAmount, d.status, d.recordedBy ?? '']
        .map(csvEscape)
        .join(','),
    ),
  ];
  return lines.join('\n');
}
