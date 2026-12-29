import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';
import { outbox } from '../src/lib/mailer.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const emails = ['owner', 'family', 'other'].map((n) => `${n}-${Date.now()}@test.local`);

async function call(method, path, cookie, body) {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie ?? '' },
    body: body && JSON.stringify(body),
  });
  return {
    status: res.status,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    body: await res.json().catch(() => null),
  };
}

after(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } } });
  const userIds = users.map((u) => u.id);
  const members = await prisma.careMember.findMany({ where: { userId: { in: userIds } } });
  const byPatient = { where: { patientId: { in: members.map((m) => m.patientId) } } };
  await prisma.auditLog.deleteMany(byPatient);
  await prisma.consentRecord.deleteMany(byPatient);
  await prisma.invitation.deleteMany(byPatient);
  await prisma.careMember.deleteMany(byPatient);
  await prisma.patient.deleteMany({ where: { id: { in: members.map((m) => m.patientId) } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  server.close();
  await prisma.$disconnect();
});

test('invite, accept, limit and revoke', async () => {
  const [owner, family, other] = await Promise.all(emails.map(async (email) =>
    (await call('POST', '/auth/register', null, { email, fullName: 'Test User', password: 'long-test-password' })).cookie));
  const verificationToken = outbox.findLast(
  (mail) => mail.to === emails[1] && mail.purpose === 'VERIFY_EMAIL'
).link.split('#')[1];

assert.equal(
  (await call('POST', '/auth/verify-email', family, { token: verificationToken })).status,
  204
);
  const { body } = await call('POST', '/patients', owner, { fullName: 'Sample Patient', consentConfirmed: true });
  const path = `/patients/${body.patient.id}`;

  // An unverified user must not accept an invitation using the old token route.
const unverifiedInvite = await call(
  'POST',
  `${path}/invitations`,
  owner,
  { email: emails[2], role: 'FAMILY_CAREGIVER' }
);

assert.equal(
  (await call('POST', '/invitations/accept', other, {
    token: unverifiedInvite.body.token,
  })).status,
  403
);


  const invite = await call('POST', `${path}/invitations`, owner, { email: emails[1], role: 'FAMILY_CAREGIVER' });
  const { token } = invite.body;
  assert.equal((await call('POST', '/invitations/accept', other, { token })).status, 404);
  assert.equal((await call('POST', '/invitations/accept', family, { token })).status, 200);
  assert.equal((await call('POST', '/invitations/accept', family, { token })).status, 404);

  assert.equal((await call('GET', path, family)).status, 200);
  assert.equal((await call('GET', `${path}/care-group`, family)).status, 403);

  const group = (await call('GET', `${path}/care-group`, owner)).body;
  const member = group.members.find((m) => m.email === emails[1]);
  const primary = group.members.find((m) => m.role === 'PRIMARY_CAREGIVER');
  assert.equal((await call('DELETE', `${path}/members/${primary.id}`, owner)).status, 403);

  // A limited manager cannot give themselves or others more than they hold.
  await call('PUT', `${path}/members/${member.id}`, owner, { permissions: ['VIEW_PATIENT', 'MANAGE_MEMBERS'] });
  const escalate = await call('POST', `${path}/invitations`, family, { email: emails[2], role: 'FAMILY_CAREGIVER' });
  assert.equal(escalate.status, 403);

  assert.equal((await call('DELETE', `${path}/members/${member.id}`, owner)).status, 204);
  assert.equal((await call('GET', path, family)).status, 404);
});
