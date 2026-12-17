import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, symlink, rm, link } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { audit, policy, protect } from '../src/release.js';
import { snapshot, hash } from '../src/files.js';
import { fetchEndpoint, jwtIdentity, redisQuota } from '../src/runtime.js';
import { migrate } from '../src/migrate.js';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
const files = (o) =>
  new Map(Object.entries(o).map(([name, data]) => [name, { data: Buffer.from(data) }]));
const flags = (result) => result.findings.map((r) => r.code);
async function temp(t) {
  const root = await mkdtemp(join(tmpdir(), 'keel-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}
test('SRI is calculated on final public bytes, valid maps withheld, original unchanged', async () => {
  const input = files({
    'index.html': '<script src="/app.js?v=2" integrity="old"></script>',
    'app.js': 'let result=42;\n//# sourceMappingURL=app.js.map',
    'app.js.map': '{"version":3,"sources":["x"]}',
  });
  const { before, after, output } = await protect(input, policy());
  assert.equal(before.blocked, 2);
  assert.equal(after.blocked, 0);
  assert.equal(output.size, 2);
  const digest = createHash('sha384').update(output.get('app.js').data).digest('base64');
  assert.ok(output.get('index.html').data.includes('sha384-' + digest));
  assert.ok(input.get('app.js').data.includes('sourceMappingURL'));
});
test('Invalid maps, content-addressed names, private files and missing SRI targets block', async () => {
  const { after } = await protect(
    files({
      'x.js.map': 'undefined',
      'x.0123456789.js': '//# sourceMappingURL=x.js.map',
      'index.html': '<script src="missing.js"></script>',
      '.env.prod': 'example',
      'service-worker.js': '0',
    }),
    policy(),
  );
  for (const code of ['FORMAT', 'IMMUTABLE', 'INTEGRITY', 'PRIVATE_FILE', 'CACHE'])
    assert.ok(flags(after).includes(code));
});
test('Exact allowlist and content policy survive source map removal', async () => {
  const leaked = JSON.stringify({ version: 3, sources: ['a.ts'], sourcesContent: ['PRIVATE_SAMPLE'] });
  const { after } = await protect(
    files({ 'app.js': '0', 'app.js.map': leaked, 'extra.html': 'ok' }),
    policy({
      markers: ['PRIVATE_SAMPLE'],
      privateSourceHashes: [hash('PRIVATE_SAMPLE')],
      publicFiles: ['app.js', 'index.html'],
    }),
  );
  for (const key of ['PRIVATE_SOURCE', 'EXTRA', 'MISSING', 'MARKER'])
    assert.ok(flags(after).includes(key));
  assert.throws(() => policy({ typo: true }));
  assert.ok(
    flags(
      (await protect(files({ 'a.js': '0' }), policy({ privateSources: ['secret.ts'] }))).after,
    ).includes('PROVENANCE'),
  );
});
test('ZIP metadata and nested source scan fail closed on unsafe or incomplete input', async () => {
  const archive = (name) =>
    execFileSync('python3', [
      '-c',
      'import zipfile,sys,io\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w",zipfile.ZIP_DEFLATED) as z: z.writestr(sys.argv[1],"example")\nsys.stdout.buffer.write(b.getvalue())',
      name,
    ]);
  const r = await audit(
    files({
      'app.apk': archive('app/debug.ts'),
      'unsafe.zip': archive('../escape'),
      'bad.zip': 'invalid',
    }),
    policy(),
  );
  assert.equal(r.stats.archiveEntries, 1);
  assert.ok(flags(r).includes('SOURCE'));
  assert.equal(flags(r).filter((x) => x === 'ARCHIVE_INCOMPLETE').length, 2);
});
test('Case aliases, symbolic links and hard links are refused', async (t) => {
  const dir = await temp(t),
    a = join(dir, 'A'),
    b = join(dir, 'a');
  await writeFile(a, 'x');
  await writeFile(b, 'y');
  await assert.rejects(snapshot(dir));
  await rm(b);
  await symlink(a, b);
  await assert.rejects(snapshot(dir));
  await rm(b);
  await link(a, b);
  await assert.rejects(snapshot(dir));
});
test('CLI rejects an embedded key and does not create a partial release', async (t) => {
  const root = await temp(t),
    dist = join(root, 'dist'),
    out = join(root, 'out');
  await mkdir(dist);
  await writeFile(join(dist, 'index.html'), '-----BEGIN PRIVATE KEY-----');
  const r = spawnSync(process.execPath, ['src/cli.js', 'apply', dist, '--out', out, '--json']);
  assert.equal(r.status, 1);
  assert.equal(JSON.parse(r.stdout).after.blocked, 1);
  await assert.rejects(snapshot(out), { code: 'ENOENT' });
});
const origin = 'https://store.example';
const request = (body, extra = {}) =>
  new Request(origin + '/api/quote', {
    method: 'POST',
    headers: { origin, 'content-type': 'application/json', ...extra },
    body: JSON.stringify(body),
  });
test('Endpoint rejects wrong origins, media, excess fields, nested data, quota failures and oversized requests', async () => {
  let calls = 0;
  const build = (overrides = {}) =>
    fetchEndpoint({
      origin,
      maxBytes: 32,
      inputFields: ['units'],
      outputFields: ['total'],
      authenticate: () => ({ id: 'user' }),
      authorize: () => true,
      consume: () => true,
      execute: (_, o) => {
        calls++;
        return { total: o.units * 2, internal: 'secret' };
      },
      ...overrides,
    });
  const f = build(),
    order = { units: 4 };
  for (const [r, status] of [
    [request(order, { origin: 'https://elsewhere.example' }), 403],
    [request(order, { 'content-type': 'text/plain' }), 415],
    [request({ ...order, tenant: 'x' }), 400],
    [request({ units: [] }), 400],
    [request({ units: 'x'.repeat(40) }), 413],
  ])
    assert.equal((await f(r)).status, status);
  for (const [overrides, status] of [
    [{ authenticate: () => null }, 401],
    [{ authorize: () => false }, 403],
    [{ consume: () => false }, 429],
    [
      {
        consume: () => {
          throw Error('down');
        },
      },
      503,
    ],
  ])
    assert.equal((await build(overrides)(request(order))).status, status);
  assert.equal(calls, 0);
  assert.deepEqual(await (await f(request(order))).json(), { total: 8 });
  assert.equal(calls, 1);
});
test('JWT identity enforces issuer, audience, algorithm, expiry, scope and tenant', async () => {
  const pair = await generateKeyPair('ES256'),
    jwks = { keys: [await exportJWK(pair.publicKey)] };
  const authenticate = jwtIdentity({ issuer: origin, audience: 'web', scope: 'quote', jwks });
  const now = Math.floor(Date.now() / 1000);
  const run = async (extra = {}, alg = 'ES256') => {
    const token = await new SignJWT({
      iss: origin,
      aud: 'web',
      iat: now,
      exp: now + 120,
      scope: 'quote',
      tenant: 't',
      sub: 'u',
      ...extra,
    })
      .setProtectedHeader({ typ: 'at+jwt', alg })
      .sign(alg === 'ES256' ? pair.privateKey : new Uint8Array(32));
    return authenticate(request({}, { authorization: 'Bearer ' + token }));
  };
  assert.equal((await run()).tenant, 't');
  for (const fields of [
    { iss: 'https://other.example' },
    { aud: 'other' },
    { exp: now - 8 },
    { scope: 'quotes' },
    { tenant: '' },
    { exp: now + 9999 },
  ])
    assert.equal(await run(fields), null);
  assert.equal(await run({}, 'HS256'), null);
});
test('Quota records never use raw subject names and reject invalid store responses', async () => {
  const seen = [];
  const quota = redisQuota({
    operation: 'cart',
    client: {
      eval: (_, o) => {
        seen.push(o.keys[0]);
        return null;
      },
    },
    limit: 1,
    windowMs: 1000,
  });
  for (const tenant of ['x', 'y']) await assert.rejects(quota({ id: 'personal-data', tenant }));
  assert.notEqual(...seen);
  assert.ok(seen.every((k) => !k.includes('personal-data')));
});
test('Migrated store enforces tenant binding prior to business logic and projects fields', async (t) => {
  const root = await temp(t),
    out = join(root, 'split');
  const plan = await migrate('examples/store', { out, dryRun: true });
  assert.equal(plan.generated, false);
  await assert.rejects(snapshot(out), { code: 'ENOENT' });
  await migrate('examples/store', { out });
  const { createRoutes } = await import(join(out, 'server/routes.mjs'));
  let authorized = 0;
  const f = createRoutes(fetchEndpoint, {
    origin,
    authenticate: () => ({ id: 'u', tenant: 'north' }),
    consume: () => true,
    authorize: () => {
      authorized++;
      return true;
    },
  }).get('/api/quote');
  const order = { account: 'north', atlas: 1, folio: 2, trace: 3, zone: 'east', service: 'standard' },
    headers = { authorization: 'Bearer fixture' };
  assert.equal((await f(request(order))).status, 401);
  assert.equal((await f(request({ ...order, account: 'south' }, headers))).status, 403);
  assert.equal(authorized, 0);
  const output = await (await f(request(order, headers))).json();
  assert.deepEqual(Object.keys(output), ['subtotal', 'discount', 'freight', 'tax', 'total']);
  assert.equal(authorized, 1);
});
test('Migration refuses shared private imports, synchronous callers, cycles and global access', async (t) => {
  const dir = await temp(t),
    root = join(dir, 'app'),
    src = join(root, 'src'),
    out = join(dir, 'split');
  await mkdir(src, { recursive: true });
  const set = (f, v) => writeFile(join(src, f + '.js'), v);
  await writeFile(
    join(root, 'keel.migrate.json'),
    JSON.stringify({
      clientRoot: 'src',
      operations: [
        {
          name: 'fee',
          module: 'fee.js',
          route: '/api/fee',
          auth: 'session',
          inputFields: ['n'],
          outputFields: ['cost'],
        },
      ],
    }),
  );
  await set('fee', 'import {base} from "./base.js";export function fee(x){return {cost:x.n*base}}');
  await set('base', 'export const base=42;');
  const valid = 'import {fee} from "./fee.js"; export async function run(){return fee({n:2}).cost}';
  await set('app', valid + ';import {base} from "./base.js"');
  await assert.rejects(migrate(root, { out }), /shared/);
  await set('app', valid.replace('async ', ''));
  await assert.rejects(migrate(root, { out }), /unsupported/);
  await set('app', valid);
  await set('base', 'import {fee} from "./fee.js"; export const base=24;');
  await assert.rejects(migrate(root, { out }), /cycle/);
  await set('base', 'export function base(){return process.env}');
  await assert.rejects(migrate(root, { out }), /side effect/);
  await set('base', 'export const base=42;');
  await migrate(root, { out });
  assert.match(await readFile(join(out, 'client/app.js'), 'utf8'), /\(await fee/);
  await assert.rejects(readFile(join(out, 'client/base.js')), { code: 'ENOENT' });
});
