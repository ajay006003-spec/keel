import { mkdtemp, rm, readFile, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = await mkdtemp(join(tmpdir(), 'portable-'));
try {
  const file = join(root, 'keel.cjs'),
    out = join(root, 'split');
  await copyFile(process.argv[2] || '.keel/portable/keel.cjs', file);
  const run = (...args) =>
    execFileSync(process.execPath, [file, ...args], { cwd: root, encoding: 'utf8' });
  const plan = JSON.parse(run('migrate', resolve('examples/store'), '--out', out));
  assert.equal(plan.portable, true);
  const load = (name) => import(pathToFileURL(join(out, 'server', name)));
  const { createRoutes } = await load('routes.mjs'),
    { fetchEndpoint } = await load('keel-runtime.mjs');
  const origin = 'https://test.example';
  const routes = createRoutes(fetchEndpoint, {
    origin,
    authenticate: () => ({ id: 'a', tenant: 'north' }),
    authorize: () => true,
    consume: () => true,
  });
  const order = { account: 'north', atlas: 12, folio: 3, trace: 4, zone: 'east', service: 'express' };
  const r = await routes.get('/api/quote')(
    new Request(origin + '/api/quote', {
      method: 'POST',
      headers: { authorization: 'Bearer fixture', origin, 'content-type': 'application/json' },
      body: JSON.stringify(order),
    }),
  );
  assert.equal(r.status, 200);
  const result = await r.json();
  assert.equal(result.total, (await import('../examples/store/pricing.js')).wholesaleQuote(order).total);
  assert.equal(result.contract, undefined);
  const publicDir = join(root, 'release'),
    key = join(root, 'keys');
  run('keygen', key);
  run(
    'apply',
    join(out, 'client'),
    '--out',
    publicDir,
    '--key',
    join(key, 'private.pem'),
    '--release',
    'demo',
  );
  run(
    'verify',
    join(publicDir, 'public'),
    publicDir,
    '--trust',
    join(key, 'public.pem'),
    '--release',
    'demo',
  );
  console.log('Portable CLI and generated server PASS');
} finally {
  await rm(root, { recursive: true, force: true });
}
