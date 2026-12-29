import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { outbox } from '../src/lib/mailer.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const emails = ['inviter', 'invitee'].map((n) => `${n}-${Date.now()}@test.local`);

async function call(method, path, cookie, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, cookie: res.headers.get('set-cookie')?.split(';')[0], body: await res.json().catch(() => null) };
}
const tokenFor = (to, purpose) => outbox.findLast((m) => m.to === to && m.purpose === purpose).link.split('#')[1];

after(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } } });
  const userIds = users.map((u) => u.id);
  const members = await prisma.careMember.findMany({ where: { userId: { in: userIds } } });
  const patientIds = members.map((m) => m.patientId);
  const byPatient = { where: { patientId: { in: patientIds } } };
  await prisma.auditLog.deleteMany(byPatient);
  await prisma.consentRecord.deleteMany(byPatient);
  await prisma.invitation.deleteMany(byPatient);
  await prisma.careMember.deleteMany(byPatient);
  await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  server.close();
  await prisma.$disconnect();
});

test('inbox needs a verified email; reset ends old sessions', async () => {
  const [owner, guest] = await Promise.all(emails.map(async (email) =>
    (await call('POST', '/auth/register', null, { email, fullName: 'Test User', password: 'long-test-password' })).cookie));
  const patient = (await call('POST', '/patients', owner, { fullName: 'Sample', consentConfirmed: true })).body.patient;
  await call('POST', `/patients/${patient.id}/invitations`, owner, { email: emails[1], role: 'DOCTOR' });

  assert.equal((await call('GET', '/invitations', guest)).status, 403);
  const token = tokenFor(emails[1], 'VERIFY_EMAIL');
  assert.equal((await call('POST', '/auth/verify-email', owner, { token })).status, 400);
  assert.equal((await call('POST', '/auth/verify-email', guest, { token })).status, 204);

  const [invite] = (await call('GET', '/invitations', guest)).body.invitations;
  assert.equal((await call('POST', `/invitations/${invite.id}/accept`, owner)).status, 403);
  assert.equal((await call('POST', `/invitations/${invite.id}/accept`, guest)).status, 200);
  const group = (await call('GET', `/patients/${patient.id}/care-group`, owner)).body;
  assert.equal(group.invitations[0].status, 'ACCEPTED');

  await call('POST', '/auth/forgot-password', null, { email: emails[1] });
  const reset = { token: tokenFor(emails[1], 'RESET_PASSWORD'), password: 'another-long-password' };
  assert.equal((await call('POST', '/auth/reset-password', null, reset)).status, 204);
  assert.equal((await call('POST', '/auth/reset-password', null, reset)).status, 400);
  assert.equal((await call('GET', '/auth/me', guest)).status, 401);
});
