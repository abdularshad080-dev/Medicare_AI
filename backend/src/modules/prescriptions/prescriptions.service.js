import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { readPrivateFile, savePrivateFile } from '../../lib/storage.js';
import { getLocalParts } from '../../lib/time.js';
import { extractTextFromFile } from '../../providers/ocr.provider.js';
import { structurePrescription } from '../../providers/ai.provider.js';
import { generateDosesForSchedule } from '../../jobs/doseGenerator.js';

async function requireRxAccess(userId, rxId, permission, { allowArchived = false } = {}) {
  const rx = await prisma.prescription.findUnique({
    where: { id: rxId },
    include: {
      patient: { select: { id: true, timezone: true, archivedAt: true } },
    },
  });
  if (!rx) throw httpError(404, 'Prescription not found');

  const member = await prisma.careMember.findFirst({
    where: { userId, patientId: rx.patientId, revokedAt: null },
    include: { permissions: true },
  });
  if (!member) throw httpError(404, 'Prescription not found');
  if (!allowArchived && rx.patient.archivedAt) {
    throw httpError(409, 'This patient profile is archived');
  }
  const perms = member.permissions.map((p) => p.permission);
  if (!perms.includes(permission)) throw httpError(403, 'You do not have permission');
  return rx;
}

const rxInclude = {
  uploadedBy: { select: { id: true, fullName: true } },
  verifiedBy: { select: { id: true, fullName: true } },
  extractions: { orderBy: { createdAt: 'desc' }, take: 3 },
  medications: {
    select: {
      id: true,
      name: true,
      strength: true,
      status: true,
    },
  },
};

export function listPrescriptions(patientId) {
  return prisma.prescription.findMany({
    where: { patientId },
    orderBy: { createdAt: 'desc' },
    include: rxInclude,
  });
}

export async function getPrescription(userId, rxId) {
  await requireRxAccess(userId, rxId, 'VIEW_PRESCRIPTIONS', { allowArchived: true });
  return prisma.prescription.findUnique({ where: { id: rxId }, include: rxInclude });
}

export async function getPrescriptionFile(userId, rxId) {
  const rx = await requireRxAccess(userId, rxId, 'VIEW_PRESCRIPTIONS', { allowArchived: true });
  const buffer = await readPrivateFile(rx.fileKey);
  return { buffer, mimeType: rx.mimeType, fileKey: rx.fileKey };
}

async function runExtractionPipeline(rxId, buffer, mimeType) {
  await prisma.prescription.update({ where: { id: rxId }, data: { status: 'PROCESSING' } });
  try {
    const { ocrText, modelName: ocrModel } = await extractTextFromFile(buffer, mimeType);
    const { structured, modelName: structModel } = await structurePrescription(ocrText);

    await prisma.$transaction([
      prisma.prescriptionExtraction.create({
        data: {
          prescriptionId: rxId,
          ocrText,
          structured,
          modelName: `${ocrModel} + ${structModel}`,
        },
      }),
      prisma.prescription.update({
        where: { id: rxId },
        data: {
          status: 'NEEDS_REVIEW',
          doctorName: structured?.doctorName || undefined,
          issuedOn: structured?.issuedOn && /^\d{4}-\d{2}-\d{2}$/.test(structured.issuedOn)
            ? new Date(structured.issuedOn)
            : undefined,
        },
      }),
    ]);
  } catch (error) {
    console.error('Prescription extraction failed:', error.message);
    await prisma.prescription.update({ where: { id: rxId }, data: { status: 'FAILED' } });
  }
}

export async function uploadPrescription(userId, patientId, { buffer, declaredMime, doctorName, issuedOn }) {
  if (!buffer || buffer.length === 0) throw httpError(400, 'Please choose a prescription file');

  const stored = await savePrivateFile(buffer, declaredMime);
  const rx = await prisma.$transaction(async (tx) => {
    const created = await tx.prescription.create({
      data: {
        patientId,
        uploadedById: userId,
        ...stored,
        doctorName: doctorName || null,
        issuedOn: issuedOn && /^\d{4}-\d{2}-\d{2}$/.test(issuedOn) ? new Date(issuedOn) : null,
        status: 'UPLOADED',
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId,
        action: 'PRESCRIPTION_UPLOADED',
        entityType: 'Prescription',
        entityId: created.id,
      },
    });
    return created;
  });

  // Run OCR + AI structuring pipeline; NEVER creates medications until human confirms.
  await runExtractionPipeline(rx.id, buffer, stored.mimeType);
  return prisma.prescription.findUnique({ where: { id: rx.id }, include: rxInclude });
}

export async function reprocessPrescription(userId, rxId) {
  const rx = await requireRxAccess(userId, rxId, 'UPLOAD_PRESCRIPTIONS');
  if (rx.status === 'VERIFIED') throw httpError(409, 'Verified prescriptions cannot be reprocessed');
  const buffer = await readPrivateFile(rx.fileKey);
  await runExtractionPipeline(rx.id, buffer, rx.mimeType);
  return prisma.prescription.findUnique({ where: { id: rxId }, include: rxInclude });
}

// Human verification gate: ONLY here are Medication, MedicationSchedule, ScheduleTime, and ScheduledDose rows created.
export async function confirmPrescription(userId, rxId, { doctorName, issuedOn, medications }) {
  const rx = await requireRxAccess(userId, rxId, 'VERIFY_PRESCRIPTIONS');
  if (rx.status === 'VERIFIED') throw httpError(409, 'This prescription has already been verified');
  if (rx.status === 'REJECTED') throw httpError(409, 'A rejected prescription cannot be confirmed');

  const todayKey = getLocalParts(new Date(), rx.patient.timezone).dateKey;
  const createdSchedules = [];

  await prisma.$transaction(async (tx) => {
    const updated = await tx.prescription.updateMany({
      where: { id: rxId, status: { in: ['UPLOADED', 'PROCESSING', 'NEEDS_REVIEW', 'FAILED'] } },
      data: {
        status: 'VERIFIED',
        verifiedById: userId,
        verifiedAt: new Date(),
        doctorName: doctorName || rx.doctorName || null,
        issuedOn: issuedOn ? new Date(issuedOn) : rx.issuedOn,
        verifiedData: { doctorName: doctorName || rx.doctorName || null, issuedOn: issuedOn || null, medications },
      },
    });
    if (updated.count === 0) throw httpError(409, 'Prescription status changed; refresh and try again');

    for (const item of medications) {
      const med = await tx.medication.create({
        data: {
          patientId: rx.patientId,
          prescriptionId: rxId,
          name: item.name,
          strength: item.strength || null,
          form: item.form || null,
          instructions: item.instructions || null,
          prescribedBy: doctorName || rx.doctorName || null,
          status: 'ACTIVE',
        },
      });
      const uniqueTimes = item.frequency === 'AS_NEEDED'
        ? []
        : [...new Set(item.times.length > 0 ? item.times : ['08:00'])].map((localTime) => ({
            localTime,
            doseAmount: item.doseAmount,
          }));

      const schedule = await tx.medicationSchedule.create({
        data: {
          medicationId: med.id,
          frequency: item.frequency,
          intervalDays: item.frequency === 'EVERY_N_DAYS' ? item.intervalDays : null,
          daysOfWeek: item.frequency === 'SPECIFIC_DAYS' ? [...new Set(item.daysOfWeek || [])] : null,
          startDate: new Date(item.startDate || todayKey),
          endDate: item.endDate ? new Date(item.endDate) : null,
          times: uniqueTimes.length > 0 ? { create: uniqueTimes } : undefined,
        },
        include: { times: true },
      });
      createdSchedules.push({ ...schedule, medication: { ...med, patient: rx.patient } });
    }

    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: rx.patientId,
        action: 'PRESCRIPTION_VERIFIED',
        entityType: 'Prescription',
        entityId: rxId,
        metadata: { medicationCount: medications.length },
      },
    });
  });

  // Generate upcoming doses outside the transaction (idempotent).
  for (const schedule of createdSchedules) {
    await generateDosesForSchedule(schedule);
  }

  return prisma.prescription.findUnique({ where: { id: rxId }, include: rxInclude });
}

export async function rejectPrescription(userId, rxId, reason) {
  const rx = await requireRxAccess(userId, rxId, 'VERIFY_PRESCRIPTIONS');
  if (rx.status === 'VERIFIED') throw httpError(409, 'Verified prescriptions cannot be rejected');

  await prisma.$transaction([
    prisma.prescription.update({
      where: { id: rxId },
      data: { status: 'REJECTED', verifiedById: userId, verifiedAt: new Date(), verifiedData: { rejectedReason: reason || null } },
    }),
    prisma.auditLog.create({
      data: {
        actorId: userId,
        patientId: rx.patientId,
        action: 'PRESCRIPTION_REJECTED',
        entityType: 'Prescription',
        entityId: rxId,
      },
    }),
  ]);
  return prisma.prescription.findUnique({ where: { id: rxId }, include: rxInclude });
}
