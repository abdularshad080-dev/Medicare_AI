import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { getLocalParts } from '../../lib/time.js';
import { generateDosesForSchedule } from '../../jobs/doseGenerator.js';

const proposalInclude = {
  proposedBy: { select: { id: true, fullName: true, accountType: true } },
  reviewedBy: { select: { id: true, fullName: true } },
  targetMedication: {
    select: {
      id: true,
      name: true,
      strength: true,
      form: true,
      status: true,
      schedules: {
        where: { replacedAt: null },
        include: { times: { orderBy: { localTime: 'asc' } } },
      },
    },
  },
};

export function listProposals(patientId) {
  return prisma.medicationProposal.findMany({
    where: { patientId },
    orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
    include: proposalInclude,
  });
}

export async function createProposal(actor, patientId, input) {
  const { type, targetMedicationId, reason, ...proposedData } = input;

  if (targetMedicationId) {
    const med = await prisma.medication.findFirst({
      where: { id: targetMedicationId, patientId },
      select: { id: true },
    });
    if (!med) throw httpError(404, 'Target medication not found for this patient');
  }

  const proposal = await prisma.$transaction(async (tx) => {
    const created = await tx.medicationProposal.create({
      data: {
        patientId,
        proposedById: actor.id,
        targetMedicationId: targetMedicationId ?? null,
        type,
        proposedData,
        reason: reason || null,
        status: 'PENDING',
      },
      include: proposalInclude,
    });

    // Notify patient/primary caregivers in-app so they see the approval request immediately.
    const approvers = await tx.careMember.findMany({
      where: {
        patientId,
        revokedAt: null,
        role: { in: ['PATIENT', 'PRIMARY_CAREGIVER'] },
      },
      select: { userId: true },
    });
    if (approvers.length > 0) {
      await tx.notification.createMany({
        data: approvers.map((m) => ({
          userId: m.userId,
          patientId,
          type: 'PROPOSAL',
          channel: 'IN_APP',
          dedupeKey: `IN_APP:${m.userId}:PROPOSAL:${created.id}`,
          sendAt: new Date(),
          status: 'SENT',
        })),
        skipDuplicates: true,
      });
    }

    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        patientId,
        action: 'MEDICATION_PROPOSAL_CREATED',
        entityType: 'MedicationProposal',
        entityId: created.id,
        metadata: { type },
      },
    });
    return created;
  });

  return proposal;
}

// Only the Patient or a Primary Caregiver with MANAGE_MEDICATIONS (not a Doctor) can approve/reject.
async function requireProposalReviewer(userId, proposalId) {
  const proposal = await prisma.medicationProposal.findUnique({
    where: { id: proposalId },
    include: {
      patient: { select: { id: true, timezone: true, archivedAt: true } },
    },
  });
  if (!proposal) throw httpError(404, 'Proposal not found');

  const member = await prisma.careMember.findFirst({
    where: { userId, patientId: proposal.patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Proposal not found');
  if (proposal.patient.archivedAt) throw httpError(409, 'This patient profile is archived');

  const perms = member.permissions.map((p) => p.permission);
  const isOwnerRole = member.role === 'PATIENT' || member.role === 'PRIMARY_CAREGIVER';
  if (!isOwnerRole && !perms.includes('MANAGE_MEDICATIONS')) {
    throw httpError(403, 'Only the patient or an authorized caregiver can approve medical changes');
  }
  if (member.role === 'DOCTOR') {
    throw httpError(403, 'Doctors cannot approve their own proposals; the patient must review');
  }
  return proposal;
}

function dedupeTimes(times = []) {
  const seen = new Set();
  const out = [];
  for (const t of times) {
    if (seen.has(t.localTime)) continue;
    seen.add(t.localTime);
    out.push({ localTime: t.localTime, doseAmount: t.doseAmount });
  }
  return out;
}

export async function reviewProposal(userId, proposalId, approve, reviewNote) {
  const proposal = await requireProposalReviewer(userId, proposalId);
  if (proposal.status !== 'PENDING') {
    throw httpError(409, 'This proposal has already been reviewed');
  }

  const now = new Date();
  const todayKey = getLocalParts(now, proposal.patient.timezone).dateKey;
  const data = proposal.proposedData || {};
  let scheduleToGenerate = null;

  await prisma.$transaction(async (tx) => {
    const claimed = await tx.medicationProposal.updateMany({
      where: { id: proposalId, status: 'PENDING' },
      data: {
        status: approve ? 'APPROVED' : 'REJECTED',
        reviewedById: userId,
        reviewedAt: now,
        reviewNote: reviewNote || null,
      },
    });
    if (claimed.count === 0) throw httpError(409, 'Proposal already reviewed');

    if (approve) {
      const doctor = await tx.user.findUnique({
        where: { id: proposal.proposedById },
        select: { fullName: true },
      });

      if (proposal.type === 'NEW_MEDICATION') {
        const sched = data.schedule || { frequency: 'DAILY', times: [{ localTime: '08:00', doseAmount: '1 tablet' }] };
        const times = sched.frequency === 'AS_NEEDED' ? [] : dedupeTimes(sched.times);
        const med = await tx.medication.create({
          data: {
            patientId: proposal.patientId,
            name: data.name,
            genericName: data.genericName || null,
            strength: data.strength || null,
            form: data.form || null,
            instructions: data.instructions || null,
            prescribedBy: doctor?.fullName || null,
            status: 'ACTIVE',
          },
        });
        const newSchedule = await tx.medicationSchedule.create({
          data: {
            medicationId: med.id,
            frequency: sched.frequency,
            intervalDays: sched.frequency === 'EVERY_N_DAYS' ? sched.intervalDays : null,
            daysOfWeek: sched.frequency === 'SPECIFIC_DAYS' ? [...new Set(sched.daysOfWeek || [])] : null,
            startDate: new Date(sched.startDate || todayKey),
            endDate: sched.endDate ? new Date(sched.endDate) : null,
            times: times.length > 0 ? { create: times } : undefined,
          },
          include: { times: true },
        });
        scheduleToGenerate = { ...newSchedule, medication: { ...med, patient: proposal.patient } };
      } else if (proposal.type === 'CHANGE_SCHEDULE' && proposal.targetMedicationId) {
        const med = await tx.medication.update({
          where: { id: proposal.targetMedicationId },
          data: {
            ...(data.strength !== undefined ? { strength: data.strength || null } : {}),
            ...(data.instructions !== undefined ? { instructions: data.instructions || null } : {}),
          },
        });
        await tx.medicationSchedule.updateMany({
          where: { medicationId: med.id, replacedAt: null },
          data: { replacedAt: now },
        });
        await tx.scheduledDose.updateMany({
          where: { status: 'PENDING', scheduledAt: { gt: now }, schedule: { medicationId: med.id } },
          data: { status: 'CANCELLED' },
        });
        await tx.notification.updateMany({
          where: { status: 'QUEUED', dose: { schedule: { medicationId: med.id }, scheduledAt: { gt: now } } },
          data: { status: 'CANCELLED' },
        });
        const sched = data.schedule;
        const times = sched.frequency === 'AS_NEEDED' ? [] : dedupeTimes(sched.times);
        const newSchedule = await tx.medicationSchedule.create({
          data: {
            medicationId: med.id,
            frequency: sched.frequency,
            intervalDays: sched.frequency === 'EVERY_N_DAYS' ? sched.intervalDays : null,
            daysOfWeek: sched.frequency === 'SPECIFIC_DAYS' ? [...new Set(sched.daysOfWeek || [])] : null,
            startDate: new Date(sched.startDate || todayKey),
            endDate: sched.endDate ? new Date(sched.endDate) : null,
            times: times.length > 0 ? { create: times } : undefined,
          },
          include: { times: true },
        });
        if (med.status === 'ACTIVE') {
          scheduleToGenerate = { ...newSchedule, medication: { ...med, patient: proposal.patient } };
        }
      } else if (proposal.type === 'CHANGE_STATUS' && proposal.targetMedicationId) {
        const med = await tx.medication.update({
          where: { id: proposal.targetMedicationId },
          data: { status: data.status },
        });
        if (data.status !== 'ACTIVE') {
          await tx.scheduledDose.updateMany({
            where: { status: 'PENDING', scheduledAt: { gt: now }, schedule: { medicationId: med.id } },
            data: { status: 'CANCELLED' },
          });
        }
      }
    }

    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: proposal.patientId,
        action: approve ? 'MEDICATION_PROPOSAL_APPROVED' : 'MEDICATION_PROPOSAL_REJECTED',
        entityType: 'MedicationProposal',
        entityId: proposalId,
      },
    });
  });

  if (scheduleToGenerate) {
    await generateDosesForSchedule(scheduleToGenerate);
  }

  return prisma.medicationProposal.findUnique({ where: { id: proposalId }, include: proposalInclude });
}

export async function cancelProposal(userId, proposalId) {
  const proposal = await prisma.medicationProposal.findUnique({ where: { id: proposalId } });
  if (!proposal || proposal.proposedById !== userId) throw httpError(404, 'Proposal not found');
  if (proposal.status !== 'PENDING') throw httpError(409, 'Only pending proposals can be cancelled');

  return prisma.$transaction(async (tx) => {
    const updated = await tx.medicationProposal.update({
      where: { id: proposalId },
      data: { status: 'CANCELLED' },
      include: proposalInclude,
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: proposal.patientId,
        action: 'MEDICATION_PROPOSAL_CANCELLED',
        entityType: 'MedicationProposal',
        entityId: proposalId,
      },
    });
    return updated;
  });
}
