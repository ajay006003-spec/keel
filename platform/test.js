import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open } from './store.js';
import { serve } from './server.js';
import { summarize, upload } from './upload.js';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const run = { project: 'store', release: 'r1', files: 15, blockers: 0, reviews: 2, signed: true };
test('Separate workspaces, roles, retention, rotation and server-side project limits', async (t) => {
  const db = open(':memory:');
  const a = db.provision('north', 'starter'),
    b = db.provision('south', 'team');
  const { origin, server } = await serve(db);
  t.after(() => {
    server.close();
    db.close();
  });
  const list = async (key) =>
    fetch(origin + '/api/releases', { headers: { authorization: 'Bearer ' + key } });
  const send = async (body, key = a.writer, headers = {}) =>
    (
      await fetch(origin + '/api/releases', {
        method: 'POST',
        headers: { authorization: 'Bearer ' + key, 'content-type': 'application/json', ...headers },
        body: JSON.stringify(body),
      })
    ).status;
  assert.equal(await send(run), 201);
  assert.equal(await send(run), 200);
  assert.equal(await send({ ...run, files: 3 }), 409);
  assert.equal(await send({ ...run, project: 'app' }), 403);
  assert.equal(await send(run, a.viewer), 401);
  assert.equal((await list(a.writer)).status, 401);
  assert.equal(await send(run, b.writer, { origin: 'https://foreign.example' }), 403);
  assert.equal(await send({ ...run, space: 'north' }, b.writer), 400);
  assert.equal(await send({ ...run, path: 'private.js' }), 400);
  assert.equal(await send({ ...run, release: 'z'.repeat(1025) }), 413);
  assert.deepEqual((await (await list(b.viewer)).json()).runs, []);
  for (let i = 0; i < 22; i++) db.record(a, { ...run, release: 'check-' + i });
  assert.equal(db.list(a).runs.length, 20);
  const rotated = db.provision(a.name, 'team', 'rotate');
  assert.equal((await list(a.viewer)).status, 401);
  assert.equal(await send(run), 401);
  assert.equal(await send({ ...run, project: 'app' }, rotated.writer), 201);
});
test('Actual Keel CLI report drops finding paths and survives reopening', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'keel-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = join(root, 'data.sqlite'),
    db = open(file);
  const a = db.provision('team', 'team'),
    { origin, server } = await serve(db);
  t.after(() => server.close());
  await writeFile(join(root, 'sensitive.ts'), 'const privateExample = 3');
  let report;
  try {
    execFileSync(process.execPath, [
      '../core/src/cli.js',
      'audit',
      join(root, 'sensitive.ts'),
      '--json',
    ]);
  } catch (e) {
    assert.equal(e.status, 1);
    report = JSON.parse(e.stdout);
  }
  const summary = summarize(report, 'site', 'r4');
  assert.equal(summary.blockers, 1);
  assert.ok(!JSON.stringify(summary).includes('sensitive'));
  assert.deepEqual(await upload(origin, a.writer, summary), { duplicate: false });
  db.close();
  const reopened = open(file);
  assert.equal(reopened.list(a).runs[0].release, 'r4');
  reopened.close();
});
