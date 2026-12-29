import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { outbox } from '../src/lib/mailer.js';
import { runReminderCycle } from '../src/jobs/reminderProcessor.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const emails = ['pat', 'docp', 'cgp', 'outsiderp'].map((n) => `${n}-${Date.now()}@test.local`);

async function call(method, path, cookie, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], body: json };
}

after(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } } });
  const userIds = users.map((u) => u.id);
  const members = await prisma.careMember.findMany({ where: { userId: { in: userIds } } });
  const patientIds = [...new Set(members.map((m) => m.patientId))];
  const byPatient = { where: { patientId: { in: patientIds } } };

  await prisma.notification.deleteMany(byPatient);
  await prisma.notificationPreference.deleteMany(byPatient);
  await prisma.medicationLog.deleteMany({ where: { dose: { patientId: { in: patientIds } } } });
  await prisma.scheduledDose.deleteMany(byPatient);
  await prisma.scheduleTime.deleteMany({ where: { schedule: { medication: { patientId: { in: patientIds } } } } });
  await prisma.medicationSchedule.deleteMany({ where: { medication: { patientId: { in: patientIds } } } });
  await prisma.medicationProposal.deleteMany(byPatient);
  await prisma.medication.deleteMany(byPatient);
  await prisma.auditLog.deleteMany(byPatient);
  await prisma.consentRecord.deleteMany(byPatient);
  await prisma.invitation.deleteMany(byPatient);
  await prisma.careMember.deleteMany(byPatient);
  await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  server.close();
  await prisma.$disconnect();
});

test('patient ownership, doctor proposals, patient approval, reminder screen lookup, and caregiver escalation', async () => {
  const patCookie = (await call('POST', '/auth/register', null, {
    email: emails[0], fullName: 'Mohan Verma', password: 'long-test-password', accountType: 'PATIENT',
  })).cookie;
  const docCookie = (await call('POST', '/auth/register', null, {
    email: emails[1], fullName: 'Dr. Kavita', password: 'long-test-password', accountType: 'DOCTOR',
  })).cookie;
  const cgCookie = (await call('POST', '/auth/register', null, {
    email: emails[2], fullName: 'Neha Verma', password: 'long-test-password', accountType: 'CAREGIVER',
  })).cookie;
  const outsiderCookie = (await call('POST', '/auth/register', null, {
    email: emails[3], fullName: 'Stranger', password: 'long-test-password',
  })).cookie;

  for (const [idx, cookie] of [[1, docCookie], [2, cgCookie]]) {
    const token = outbox.findLast((m) => m.to === emails[idx] && m.purpose === 'VERIFY_EMAIL').link.split('#')[1];
    assert.equal((await call('POST', '/auth/verify-email', cookie, { token })).status, 204);
  }

  // Patient self-creates profile -> linked as Patient.userId and CareRole.PATIENT
  const pRes = await call('POST', '/patients', patCookie, {
    fullName: 'Mohan Verma',
    followUpMinutes: 10,
    escalateAfterMinutes: 30,
    showMedicineInPush: true,
    consentConfirmed: true,
  });
  assert.equal(pRes.status, 201);
  const patientId = pRes.body.patient.id;
  assert.ok(pRes.body.patient.userId);

  const detailRes = await call('GET', `/patients/${patientId}`, patCookie);
  assert.equal(detailRes.body.role, 'PATIENT');

  // Patient invites doctor and caregiver
  const docInv = await call('POST', `/patients/${patientId}/invitations`, patCookie, { email: emails[1], role: 'DOCTOR' });
  const cgInv = await call('POST', `/patients/${patientId}/invitations`, patCookie, { email: emails[2], role: 'FAMILY_CAREGIVER' });
  assert.equal((await call('POST', '/invitations/accept', docCookie, { token: docInv.body.token })).status, 200);
  assert.equal((await call('POST', '/invitations/accept', cgCookie, { token: cgInv.body.token })).status, 200);

  // Doctor proposes a new medication -> PENDING, no medication created yet
  const prop1 = await call('POST', `/patients/${patientId}/proposals`, docCookie, {
    type: 'NEW_MEDICATION',
    name: 'Atorvastatin',
    strength: '20mg',
    form: 'tablet',
    instructions: 'Take at bedtime',
    reason: 'Manage cholesterol',
    schedule: {
      frequency: 'DAILY',
      times: [{ localTime: '21:00', doseAmount: '1 tablet' }],
    },
  });
  assert.equal(prop1.status, 201);
  assert.equal(prop1.body.proposal.status, 'PENDING');
  assert.equal((await call('GET', `/patients/${patientId}/medications`, patCookie)).body.medications.length, 0);

  // Doctor cannot self-approve their own proposal (403); outsider gets 404
  assert.equal((await call('POST', `/proposals/${prop1.body.proposal.id}/approve`, docCookie, {})).status, 403);
  assert.equal((await call('POST', `/proposals/${prop1.body.proposal.id}/approve`, outsiderCookie, {})).status, 404);

  // Patient approves -> medication + schedule + doses become active
  const approved = await call('POST', `/proposals/${prop1.body.proposal.id}/approve`, patCookie, {});
  assert.equal(approved.status, 200);
  assert.equal(approved.body.proposal.status, 'APPROVED');

  const medsAfter = (await call('GET', `/patients/${patientId}/medications`, patCookie)).body.medications;
  assert.equal(medsAfter.length, 1);
  const medId = medsAfter[0].id;

  // Doctor proposes a dosage/timing change -> Patient rejects -> schedule remains unchanged
  const prop2 = await call('POST', `/patients/${patientId}/proposals`, docCookie, {
    type: 'CHANGE_SCHEDULE',
    targetMedicationId: medId,
    strength: '40mg',
    reason: 'Increase strength',
    schedule: { frequency: 'DAILY', times: [{ localTime: '21:00', doseAmount: '1 tablet' }] },
  });
  assert.equal(prop2.status, 201);
  const rejected = await call('POST', `/proposals/${prop2.body.proposal.id}/reject`, patCookie, { reviewNote: 'Will discuss in clinic' });
  assert.equal(rejected.status, 200);
  assert.equal(rejected.body.proposal.status, 'REJECTED');
  const medCheck = (await call('GET', `/medications/${medId}`, patCookie)).body.medication;
  assert.equal(medCheck.strength, '20mg');

  // Single-dose reminder screen lookup + follow-up & caregiver escalation simulation
  const dosesRes = await call('GET', `/patients/${patientId}/doses`, patCookie);
  const doseId = dosesRes.body.doses[0].id;
  const singleDose = await call('GET', `/doses/${doseId}`, patCookie);
  assert.equal(singleDose.status, 200);
  assert.equal(singleDose.body.dose.medicationName, 'Atorvastatin');

  // Move scheduledAt 45 minutes into the past (past escalateAfterMinutes=30) and run reminder cycle
  const pastTime = new Date(Date.now() - 45 * 60 * 1000);
  await prisma.scheduledDose.update({ where: { id: doseId }, data: { scheduledAt: pastTime } });
  const cycle = await runReminderCycle({ patientId });
  assert.ok(cycle.unconfirmed >= 1);

  // Caregiver receives ESCALATION alert
  const cgNotifs = await call('GET', '/notifications', cgCookie);
  assert.ok(cgNotifs.body.notifications.some((n) => n.type === 'ESCALATION'));
});
