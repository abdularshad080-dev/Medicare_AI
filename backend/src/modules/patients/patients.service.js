import { prisma } from '../../lib/prisma.js';

const PRIMARY_PERMISSIONS = [
  'VIEW_PATIENT', 'EDIT_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS',
  'VERIFY_PRESCRIPTIONS', 'MANAGE_MEDICATIONS', 'MANAGE_SCHEDULES', 'RECORD_DOSES',
  'VIEW_REPORTS', 'RECEIVE_ALERTS', 'MANAGE_MEMBERS', 'VIEW_EMERGENCY_INFO', 'USE_AI',
];

const toData = ({ dateOfBirth, ...rest }) => ({
  ...rest,
  dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
});

export function listPatients(userId) {
  return prisma.patient.findMany({
    where: {
      archivedAt: null,
      members: { some: { userId, revokedAt: null, permissions: { some: { permission: 'VIEW_PATIENT' } } } },
    },
    orderBy: { fullName: 'asc' },
    select: { id: true, fullName: true },
  });
}

// All four records are saved together, or none of them.
export function createPatient(userId, { consentConfirmed, ...input }) {
  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.create({
      data: {
        ...toData(input),
        members: {
          create: {
            userId,
            role: 'PRIMARY_CAREGIVER',
            permissions: { create: PRIMARY_PERMISSIONS.map((permission) => ({ permission })) },
          },
        },
      },
    });
    await tx.consentRecord.create({
      data: {
        patientId: patient.id, recordedById: userId, givenBy: 'Declared by caregiver',
        purpose: 'CARE_MANAGEMENT', noticeVersion: 'dev-1',
      },
    });
    await tx.auditLog.create({
      data: { actorId: userId, patientId: patient.id, action: 'PATIENT_CREATED', entityType: 'Patient', entityId: patient.id },
    });
    return patient;
  });
}

export const getPatient = (id) => prisma.patient.findUnique({ where: { id } });

export function updatePatient(userId, id, input) {
  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.update({ where: { id }, data: toData(input) });
    await tx.auditLog.create({
      data: { actorId: userId, patientId: id, action: 'PATIENT_UPDATED', entityType: 'Patient', entityId: id },
    });
    return patient;
  });
}
