// Save as test/release-lab.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { switchRelease, inspect, evaluate, measure } from '../scripts/release-lab.mjs';
import { components } from '../bench/build.js';

async function fixture(t) {
  await mkdir('.keel', { recursive: true });
  const root = await mkdtemp(resolve('.keel/release-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test('signed rollout, failed health, rejected stale writer, rollback, altered inventory', async (t) => {
  const root = await fixture(t);
  const run = (...args) => execFileSync(process.execPath, ['src/cli.js', ...args]);
  const base = join(root, 'deploy'),
    keys = join(root, 'keys'),
    dist = join(root, 'dist');
  await mkdir(join(base, 'releases'), { recursive: true });
  await mkdir(dist);
  run('keygen', keys);
  for (const id of ['r1', 'r2']) {
    await writeFile(join(dist, 'index.html'), '<main>' + id + '</main>');
    run(
      'apply',
      dist,
      '--out',
      join(base, 'releases', id),
      '--key',
      join(keys, 'private.pem'),
      '--release',
      id,
    );
  }
  const select = (
    op,
    id,
    expected,
    health = (read, name) => read('index.html').toString().includes(name),
  ) => switchRelease(base, op, id, expected, join(keys, 'public.pem'), health);
  const current = async () => JSON.parse(await readFile(join(base, 'active.json'), 'utf8')).current;
  await select('promote', 'r1', null);
  await assert.rejects(
    select('promote', 'r2', 'r1', () => false),
    /probe/,
  );
  assert.equal(await current(), 'r1');
  await assert.rejects(select('promote', 'r2', null), /Stale/);
  await select('promote', 'r2', 'r1');
  await select('rollback', 'r1', 'r2');
  assert.equal(await current(), 'r1');
  await writeFile(join(base, 'releases/r2/public/index.html'), 'tampered');
  await assert.rejects(select('promote', 'r2', 'r1'), /mismatch/);
  assert.equal(await current(), 'r1');
});
test('discovery keeps source literals out of the summary', async (t) => {
  const dir = await fixture(t);
  await writeFile(
    join(dir, 'pricing.ts'),
    "export function quote(x:{units:number}) {return {total:x.units*3,contract:'INTERNAL-SAMPLE'}}",
  );
  const r = await inspect(dir);
  assert.equal(r.parsed, 1);
  assert.deepEqual(r.findings[0].review, ['contract']);
  assert.deepEqual(r.findings[0].observedReads, ['units']);
  assert.equal(JSON.stringify(r).includes('INTERNAL-SAMPLE'), false);
});
test('three paired runs and a repeatable local adapter timing baseline', async (t) => {
  const record = JSON.parse(await readFile('bench/historical.json', 'utf8'));
  assert.equal(evaluate(record).length, 9);
  const { verify, root } = await components();
  t.after(() => rm(root, { recursive: true, force: true }));
  const stats = await measure(
    () => verify('numeral', { n: 42 }),
    (answer) => answer.text === 'XLII',
  );
  assert.equal(stats.count, 100);
  assert.ok(stats.p50 <= stats.p95 && stats.p95 <= stats.max);
  t.diagnostic(JSON.stringify(stats));
  assert.equal(stats.pass, true);
});
