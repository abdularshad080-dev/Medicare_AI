import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/app.js';
import { prisma } from '../src/lib/prisma.js';

const server = app.listen(0); // 0 = any free port
const base = `http://localhost:${server.address().port}`;

after(async () => {
  server.close();
  await prisma.$disconnect();
});

test('health reports API and database up', async () => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { api: 'up', database: 'up' });
});

test('unknown route returns 404', async () => {
  const res = await fetch(`${base}/nope`);
  assert.equal(res.status, 404);
});
