import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const server = app.listen(0);
const base = `http://localhost:${server.address().port}/api`;
const emails = ['a', 'b'].map((n) => `${n}-${Date.now()}@test.local`);

async function call(method, path, { body, cookie, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (cookie) headers.Cookie = cookie;
  if (origin) headers.Origin = origin;
  const res = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  return {
    status: res.status,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    body: await res.json().catch(() => null),
  };
}

const signUp = (email) =>
  call('POST', '/auth/register', { body: { email, password: 'long-test-password', fullName: 'Test User' } });

// Removes only what this test created.
after(async () => {
  const users = await prisma.user.findMany({ where: { email: { in: emails } } });
  const userIds = users.map((u) => u.id);
  const members = await prisma.careMember.findMany({ where: { userId: { in: userIds } } });
  const patientIds = members.map((m) => m.patientId);
  const byPatient = { where: { patientId: { in: patientIds } } };
  await prisma.auditLog.deleteMany(byPatient);
  await prisma.consentRecord.deleteMany(byPatient);
  await prisma.careMember.deleteMany(byPatient); // permissions cascade
  await prisma.patient.deleteMany({ where: { id: { in: patientIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } }); // sessions cascade
  server.close();
  await prisma.$disconnect();
});

test('patient records are private to their care group', async () => {
  const owner = await signUp(emails[0]);
  const other = await signUp(emails[1]);
  assert.equal(owner.status, 201);

  const body = { fullName: 'Sample Patient', consentConfirmed: true };
  const created = await call('POST', '/patients', { cookie: owner.cookie, body });
  assert.equal(created.status, 201);
  const path = `/patients/${created.body.patient.id}`;

  assert.equal((await call('GET', path)).status, 401);
  assert.equal((await call('GET', path, { cookie: owner.cookie })).status, 200);
  assert.equal((await call('GET', path, { cookie: other.cookie })).status, 404);
  assert.equal((await call('PUT', path, { cookie: other.cookie, body })).status, 404);
  assert.deepEqual((await call('GET', '/patients', { cookie: other.cookie })).body.patients, []);

  // A member without EDIT_PATIENT is refused with 403.
  await prisma.careMemberPermission.deleteMany({
    where: { permission: 'EDIT_PATIENT', member: { patientId: created.body.patient.id } },
  });
  assert.equal((await call('PUT', path, { cookie: owner.cookie, body })).status, 403);

  const foreign = await call('POST', '/patients', { cookie: owner.cookie, body, origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);

  await call('POST', '/auth/logout', { cookie: owner.cookie });
  assert.equal((await call('GET', path, { cookie: owner.cookie })).status, 401);
});
