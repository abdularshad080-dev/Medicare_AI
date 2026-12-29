import { prisma } from '../../lib/prisma.js';
import { httpError } from '../../lib/httpError.js';
import { validTimeZone } from '../../lib/time.js';

const PRIMARY_PERMISSIONS = [
  'VIEW_PATIENT', 'EDIT_PATIENT', 'VIEW_PRESCRIPTIONS', 'UPLOAD_PRESCRIPTIONS',
  'VERIFY_PRESCRIPTIONS', 'MANAGE_MEDICATIONS', 'MANAGE_SCHEDULES', 'RECORD_DOSES',
  'VIEW_REPORTS', 'RECEIVE_ALERTS', 'MANAGE_MEMBERS', 'VIEW_EMERGENCY_INFO', 'USE_AI',
];

const toData = ({ dateOfBirth, timezone, ...rest }) => ({
  ...rest,
  ...(timezone ? { timezone: validTimeZone(timezone) } : {}),
  dateOfBirth: dateOfBirth ? new Date(dateOfBirth) : null,
});

export function listPatients(userId, { includeArchived = false } = {}) {
  return prisma.patient.findMany({
    where: {
      ...(includeArchived ? {} : { archivedAt: null }),
      members: { some: { userId, revokedAt: null, permissions: { some: { permission: 'VIEW_PATIENT' } } } },
    },
    orderBy: [{ archivedAt: 'asc' }, { fullName: 'asc' }],
    select: {
      id: true,
      userId: true,
      fullName: true,
      dateOfBirth: true,
      bloodGroup: true,
      timezone: true,
      archivedAt: true,
      members: {
        where: { userId, revokedAt: null },
        select: { role: true },
        take: 1,
      },
      _count: {
        select: {
          medications: { where: { status: 'ACTIVE' } },
          allergies: true,
          proposals: { where: { status: 'PENDING' } },
        },
      },
    },
  });
}

// Supports both:
// 1. A patient creating & owning their own profile (selfManaged or accountType === 'PATIENT' when unlinked)
// 2. A primary caregiver creating a profile for a loved one
export async function createPatient(user, { consentConfirmed, selfManaged, ...input }) {
  const userId = typeof user === 'string' ? user : user.id;
  const accountType = typeof user === 'string' ? 'CAREGIVER' : user.accountType;

  let linkAsSelf = Boolean(selfManaged);
  if (!linkAsSelf && accountType === 'PATIENT') {
    const existingSelf = await prisma.patient.findUnique({ where: { userId }, select: { id: true } });
    if (!existingSelf) linkAsSelf = true;
  }

  if (linkAsSelf) {
    const existingSelf = await prisma.patient.findUnique({ where: { userId }, select: { id: true } });
    if (existingSelf) throw httpError(409, 'You already have a personal patient profile');
  }

  const ownerRole = linkAsSelf ? 'PATIENT' : 'PRIMARY_CAREGIVER';

  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.create({
      data: {
        ...toData(input),
        ...(linkAsSelf ? { userId } : {}),
        members: {
          create: {
            userId,
            role: ownerRole,
            permissions: { create: PRIMARY_PERMISSIONS.map((permission) => ({ permission })) },
          },
        },
      },
    });
    await tx.consentRecord.create({
      data: {
        patientId: patient.id,
        recordedById: userId,
        givenBy: linkAsSelf ? 'Self (patient)' : 'Declared by caregiver',
        purpose: 'CARE_MANAGEMENT',
        noticeVersion: 'dev-1',
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: userId,
        patientId: patient.id,
        action: 'PATIENT_CREATED',
        entityType: 'Patient',
        entityId: patient.id,
        metadata: { ownerRole },
      },
    });
    return patient;
  });
}

export const getPatient = (id) =>
  prisma.patient.findUnique({
    where: { id },
    include: {
      allergies: { orderBy: { substance: 'asc' } },
      conditions: { orderBy: { name: 'asc' } },
      emergencyContacts: { orderBy: [{ priority: 'asc' }, { name: 'asc' }] },
    },
  });

export function updatePatient(userId, id, input) {
  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.update({ where: { id }, data: toData(input) });
    await tx.auditLog.create({
      data: { actorId: userId, patientId: id, action: 'PATIENT_UPDATED', entityType: 'Patient', entityId: id },
    });
    return patient;
  });
}

export function archivePatient(userId, id) {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const patient = await tx.patient.update({ where: { id }, data: { archivedAt: now } });
    await tx.scheduledDose.updateMany({
      where: { patientId: id, status: 'PENDING', scheduledAt: { gt: now } },
      data: { status: 'CANCELLED' },
    });
    await tx.notification.updateMany({
      where: { patientId: id, status: 'QUEUED' },
      data: { status: 'CANCELLED' },
    });
    await tx.auditLog.create({
      data: { actorId: userId, patientId: id, action: 'PATIENT_ARCHIVED', entityType: 'Patient', entityId: id },
    });
    return patient;
  });
}

export function restorePatient(userId, id) {
  return prisma.$transaction(async (tx) => {
    const patient = await tx.patient.update({ where: { id }, data: { archivedAt: null } });
    await tx.auditLog.create({
      data: { actorId: userId, patientId: id, action: 'PATIENT_RESTORED', entityType: 'Patient', entityId: id },
    });
    return patient;
  });
}

export function addAllergy(userId, patientId, data) {
  return prisma.$transaction(async (tx) => {
    const allergy = await tx.allergy.create({ data: { patientId, ...data } });
    await tx.auditLog.create({
      data: { actorId: userId, patientId, action: 'ALLERGY_ADDED', entityType: 'Allergy', entityId: allergy.id },
    });
    return allergy;
  });
}

export async function removeAllergy(userId, patientId, allergyId) {
  const { count } = await prisma.allergy.deleteMany({ where: { id: allergyId, patientId } });
  if (!count) throw httpError(404, 'Allergy not found');
  await prisma.auditLog.create({
    data: { actorId: userId, patientId, action: 'ALLERGY_REMOVED', entityType: 'Allergy', entityId: allergyId },
  });
}

export function addCondition(userId, patientId, { diagnosedOn, resolvedOn, ...rest }) {
  return prisma.$transaction(async (tx) => {
    const condition = await tx.medicalCondition.create({
      data: {
        patientId,
        ...rest,
        diagnosedOn: diagnosedOn ? new Date(diagnosedOn) : null,
        resolvedOn: resolvedOn ? new Date(resolvedOn) : null,
      },
    });
    await tx.auditLog.create({
      data: { actorId: userId, patientId, action: 'CONDITION_ADDED', entityType: 'MedicalCondition', entityId: condition.id },
    });
    return condition;
  });
}

export async function removeCondition(userId, patientId, conditionId) {
  const { count } = await prisma.medicalCondition.deleteMany({ where: { id: conditionId, patientId } });
  if (!count) throw httpError(404, 'Condition not found');
  await prisma.auditLog.create({
    data: { actorId: userId, patientId, action: 'CONDITION_REMOVED', entityType: 'MedicalCondition', entityId: conditionId },
  });
}

export function addEmergencyContact(userId, patientId, data) {
  return prisma.$transaction(async (tx) => {
    const contact = await tx.emergencyContact.create({ data: { patientId, ...data } });
    await tx.auditLog.create({
      data: { actorId: userId, patientId, action: 'EMERGENCY_CONTACT_ADDED', entityType: 'EmergencyContact', entityId: contact.id },
    });
    return contact;
  });
}

export async function removeEmergencyContact(userId, patientId, contactId) {
  const { count } = await prisma.emergencyContact.deleteMany({ where: { id: contactId, patientId } });
  if (!count) throw httpError(404, 'Emergency contact not found');
  await prisma.auditLog.create({
    data: { actorId: userId, patientId, action: 'EMERGENCY_CONTACT_REMOVED', entityType: 'EmergencyContact', entityId: contactId },
  });
}

export async function getEmergencyInfo(patientId) {
  const patient = await prisma.patient.findUnique({
    where: { id: patientId },
    select: {
      id: true,
      fullName: true,
      dateOfBirth: true,
      gender: true,
      bloodGroup: true,
      phone: true,
      timezone: true,
      careNotes: true,
      allergies: { orderBy: { substance: 'asc' } },
      conditions: { where: { resolvedOn: null }, orderBy: { name: 'asc' } },
      emergencyContacts: { orderBy: [{ priority: 'asc' }, { name: 'asc' }] },
      medications: {
        where: { status: 'ACTIVE' },
        orderBy: { name: 'asc' },
        include: {
          schedules: {
            where: { replacedAt: null },
            include: { times: { orderBy: { localTime: 'asc' } } },
          },
        },
      },
    },
  });
  return { patient };
}

export function listClinicalNotes(patientId) {
  return prisma.clinicalNote.findMany({
    where: { patientId },
    orderBy: { createdAt: 'desc' },
    include: { author: { select: { id: true, fullName: true, accountType: true } } },
  });
}

export function addClinicalNote(userId, patientId, body) {
  return prisma.$transaction(async (tx) => {
    const note = await tx.clinicalNote.create({
      data: { patientId, authorId: userId, body },
      include: { author: { select: { id: true, fullName: true, accountType: true } } },
    });
    await tx.auditLog.create({
      data: { actorId: userId, patientId, action: 'CLINICAL_NOTE_ADDED', entityType: 'ClinicalNote', entityId: note.id },
    });
    return note;
  });
}

export function listConsents(patientId) {
  return prisma.consentRecord.findMany({
    where: { patientId },
    orderBy: { grantedAt: 'desc' },
    include: { recordedBy: { select: { fullName: true } } },
  });
}
