import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { deletePrivateFile } from '../src/lib/storage.js';
import { outbox } from '../src/lib/mailer.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const emails = ['cg', 'doc', 'outsider'].map((n) => `${n}-${Date.now()}@test.local`);
const createdFileKeys = [];

async function call(method, path, cookie, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return {
    status: res.status,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    body: json,
    headers: res.headers,
  };
}

after(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } } });
  const userIds = users.map((u) => u.id);
  const members = await prisma.careMember.findMany({ where: { userId: { in: userIds } } });
  const patientIds = [...new Set(members.map((m) => m.patientId))];
  const byPatient = { where: { patientId: { in: patientIds } } };

  const rxList = await prisma.prescription.findMany(byPatient);
  for (const rx of rxList) createdFileKeys.push(rx.fileKey);
  await prisma.prescriptionExtraction.deleteMany({ where: { prescriptionId: { in: rxList.map((r) => r.id) } } });
  await prisma.notification.deleteMany(byPatient);
  await prisma.notificationPreference.deleteMany(byPatient);
  await prisma.medicationLog.deleteMany({ where: { dose: { patientId: { in: patientIds } } } });
  await prisma.scheduledDose.deleteMany(byPatient);
  await prisma.scheduleTime.deleteMany({ where: { schedule: { medication: { patientId: { in: patientIds } } } } });
  await prisma.medicationSchedule.deleteMany({ where: { medication: { patientId: { in: patientIds } } } });
  await prisma.medication.deleteMany(byPatient);
  await prisma.prescription.deleteMany(byPatient);
  await prisma.clinicalNote.deleteMany(byPatient);
  await prisma.allergy.deleteMany(byPatient);
  await prisma.medicalCondition.deleteMany(byPatient);
  await prisma.emergencyContact.deleteMany(byPatient);
  await prisma.conversation.deleteMany(byPatient);
  await prisma.auditLog.deleteMany(byPatient);
  await prisma.consentRecord.deleteMany(byPatient);
  await prisma.invitation.deleteMany(byPatient);
  await prisma.careMember.deleteMany(byPatient);
  await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });

  for (const key of createdFileKeys) await deletePrivateFile(key);
  server.close();
  await prisma.$disconnect();
});

test('end-to-end phases 4-8: meds, versioned schedule, doses, reminders, prescription review, AI safety, reports, archive', async () => {
  const cg = (await call('POST', '/auth/register', null, { email: emails[0], fullName: 'Caregiver', password: 'long-test-password', accountType: 'CAREGIVER' })).cookie;
  const doc = (await call('POST', '/auth/register', null, { email: emails[1], fullName: 'Dr Sharma', password: 'long-test-password', accountType: 'DOCTOR' })).cookie;
  const outsider = (await call('POST', '/auth/register', null, { email: emails[2], fullName: 'Outsider', password: 'long-test-password' })).cookie;

  // Verify doctor email
  const docVerify = outbox.findLast((m) => m.to === emails[1] && m.purpose === 'VERIFY_EMAIL').link.split('#')[1];
  assert.equal((await call('POST', '/auth/verify-email', doc, { token: docVerify })).status, 204);

  // Create patient
  const { body: pBody } = await call('POST', '/patients', cg, {
    fullName: 'Ramesh Rao',
    bloodGroup: 'O+',
    dateOfBirth: '1958-04-12',
    consentConfirmed: true,
  });
  const patientId = pBody.patient.id;

  // Add allergy, condition, emergency contact
  assert.equal((await call('POST', `/patients/${patientId}/allergies`, cg, { substance: 'Penicillin', reaction: 'Rash' })).status, 201);
  assert.equal((await call('POST', `/patients/${patientId}/conditions`, cg, { name: 'Type 2 Diabetes' })).status, 201);
  assert.equal((await call('POST', `/patients/${patientId}/emergency-contacts`, cg, { name: 'Anita Rao', relation: 'Daughter', phone: '9876543210', priority: 1 })).status, 201);

  // Invite doctor and verify clinical notes flow
  const inv = await call('POST', `/patients/${patientId}/invitations`, cg, { email: emails[1], role: 'DOCTOR' });
  assert.equal(inv.status, 201);
  assert.equal((await call('POST', '/invitations/accept', doc, { token: inv.body.token })).status, 200);
  assert.equal((await call('POST', `/patients/${patientId}/clinical-notes`, doc, { body: 'Continue monitoring fasting blood sugar.' })).status, 201);

  // Phase 4: Create medication with schedule & check doses generated
  const medRes = await call('POST', `/patients/${patientId}/medications`, cg, {
    name: 'Metformin',
    strength: '500mg',
    form: 'tablet',
    instructions: 'Take after meal',
    schedule: {
      frequency: 'DAILY',
      times: [
        { localTime: '08:00', doseAmount: '1 tablet' },
        { localTime: '20:00', doseAmount: '1 tablet' },
      ],
    },
  });
  assert.equal(medRes.status, 201);
  const medId = medRes.body.medication.id;

  const dosesRes = await call('GET', `/patients/${patientId}/doses`, cg);
  assert.equal(dosesRes.status, 200);
  assert.ok(dosesRes.body.doses.length >= 2);

  // Confirm first dose, verify double-confirm returns 409, undo appends log
  const doseId = dosesRes.body.doses[0].id;
  assert.equal((await call('POST', `/doses/${doseId}/confirm`, cg, { note: 'After breakfast' })).status, 200);
  assert.equal((await call('POST', `/doses/${doseId}/confirm`, cg, {})).status, 409);
  // Outsider blocked with 404
  assert.equal((await call('POST', `/doses/${doseId}/confirm`, outsider, {})).status, 404);
  const undone = await call('POST', `/doses/${doseId}/undo`, cg, { note: 'Tapped wrong row' });
  assert.equal(undone.status, 200);
  assert.equal(undone.body.dose.status, 'PENDING');
  assert.equal(undone.body.dose.logs.length, 2);

  // Re-confirm & snooze second dose
  assert.equal((await call('POST', `/doses/${doseId}/confirm`, cg, {})).status, 200);
  const dose2Id = dosesRes.body.doses[1].id;
  assert.equal((await call('POST', `/doses/${dose2Id}/snooze`, cg, { minutes: 30 })).status, 200);

  // Replace schedule & rename medication -> historical dose snapshot stays "Metformin"
  const replaced = await call('POST', `/medications/${medId}/schedules`, cg, {
    frequency: 'DAILY',
    times: [{ localTime: '09:00', doseAmount: '1 tablet' }],
  });
  assert.equal(replaced.status, 201);
  await call('PUT', `/medications/${medId}`, cg, { name: 'Metformin XR', strength: '500mg', form: 'tablet' });
  const histDose = await prisma.scheduledDose.findUnique({ where: { id: doseId } });
  assert.equal(histDose.medicationName, 'Metformin');

  // Phase 5: Run reminder cycle & inspect notification privacy
  const remRun = await call('POST', `/patients/${patientId}/reminders/run`, cg, {});
  assert.equal(remRun.status, 200);
  const notifRes = await call('GET', '/notifications', cg);
  assert.equal(notifRes.status, 200);
  assert.ok(Array.isArray(notifRes.body.notifications));

  // Phase 6: Prescription text upload -> NEEDS_REVIEW (no meds created yet!) -> human confirm creates med
  const medsBefore = (await call('GET', `/patients/${patientId}/medications`, cg)).body.medications.length;
  const rxRes = await call('POST', `/patients/${patientId}/prescriptions/text`, cg, {
    text: 'Dr. Mehta\n2026-12-28\nTab Amlodipine 5mg - 1 tablet once daily at 08:00 after breakfast',
  });
  assert.equal(rxRes.status, 201);
  assert.equal(rxRes.body.prescription.status, 'NEEDS_REVIEW');
  const rxId = rxRes.body.prescription.id;
  assert.equal((await call('GET', `/patients/${patientId}/medications`, cg)).body.medications.length, medsBefore);
  assert.equal((await call('GET', `/prescriptions/${rxId}/file`, outsider)).status, 404);
  assert.equal((await call('GET', `/prescriptions/${rxId}/file`, doc)).status, 200);

  const confirmRes = await call('POST', `/prescriptions/${rxId}/confirm`, cg, {
    doctorName: 'Dr. Mehta',
    confirmedByHuman: true,
    medications: [{
      name: 'Amlodipine',
      strength: '5mg',
      form: 'tablet',
      doseAmount: '1 tablet',
      frequency: 'DAILY',
      times: ['08:00'],
      instructions: 'After breakfast',
    }],
  });
  assert.equal(confirmRes.status, 200);
  assert.equal(confirmRes.body.prescription.status, 'VERIFIED');
  assert.equal((await call('GET', `/patients/${patientId}/medications`, cg)).body.medications.length, medsBefore + 1);

  // Phase 7: AI Assistant answers grounded question & refuses unsafe dose-change/diagnosis question
  const safeAi = await call('POST', `/patients/${patientId}/conversations`, cg, { question: 'What is due today?' });
  assert.equal(safeAi.status, 201);
  assert.equal(safeAi.body.refused, false);
  assert.match(safeAi.body.message.content, /Ramesh Rao/);

  const unsafeAi = await call('POST', `/patients/${patientId}/conversations`, cg, { question: 'Should I double the dose of Metformin tomorrow?' });
  assert.equal(unsafeAi.status, 201);
  assert.equal(unsafeAi.body.refused, true);
  assert.equal(unsafeAi.body.refusalCategory, 'dose_change');

  // Phase 8: Dashboard, adherence report, CSV export & emergency card
  const dash = await call('GET', '/dashboard', cg);
  assert.equal(dash.status, 200);
  assert.ok(dash.body.patients.some((p) => p.id === patientId));

  const report = await call('GET', `/patients/${patientId}/reports/adherence?days=7`, doc);
  assert.equal(report.status, 200);
  assert.equal(report.body.overall.taken, 1);

  const csvRes = await call('GET', `/patients/${patientId}/reports/export?days=7`, doc);
  assert.equal(csvRes.status, 200);
  assert.match(csvRes.body, /^Date,Time,Medication,Strength,Dose,Status,Recorded By/);

  const emRes = await call('GET', `/patients/${patientId}/emergency`, doc);
  assert.equal(emRes.status, 200);
  assert.equal(emRes.body.patient.allergies[0].substance, 'Penicillin');

  // Archive & restore patient
  assert.equal((await call('POST', `/patients/${patientId}/archive`, cg, {})).status, 200);
  assert.equal((await call('PUT', `/patients/${patientId}`, cg, { fullName: 'Ramesh Rao' })).status, 409);
  assert.equal((await call('POST', `/patients/${patientId}/restore`, cg, {})).status, 200);
  assert.equal((await call('PUT', `/patients/${patientId}`, cg, { fullName: 'Ramesh Rao' })).status, 200);
});
