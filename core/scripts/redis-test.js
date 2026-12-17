import { createClient } from 'redis';
import { redisQuota } from '../src/runtime.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
const a = createClient({
    url: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    socket: { reconnectStrategy: false },
  }),
  b = a.duplicate();
try {
  await Promise.all([a.connect(), b.connect()]);
  const operation = randomUUID(),
    actor = { id: 'shared', tenant: 'one' };
  const quota = [a, b].map((client) => redisQuota({ client, operation, limit: 6, windowMs: 2000 }));
  const calls = await Promise.all(Array.from({ length: 80 }, (_, i) => quota[i % 2](actor)));
  assert.equal(calls.filter(Boolean).length, 6);
  assert.equal(await quota[0]({ ...actor, tenant: 'two' }), true);
  await new Promise((resolve) => setTimeout(resolve, 2150));
  assert.equal(await quota[1](actor), true);
  console.log('Two Redis clients, 80 concurrent requests, separate tenants and expiry PASS');
} finally {
  for (const c of [a, b]) if (c.isOpen) c.destroy();
}
