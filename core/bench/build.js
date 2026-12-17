import { mkdtemp, mkdir, copyFile, writeFile, readFile } from 'node:fs/promises';
import { resolve, join, dirname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { migrate } from '../src/migrate.js';
import { hash, json } from '../src/files.js';
import { fetchEndpoint } from '../src/runtime.js';
import { checkPrivateSources } from '../src/source-policy.js';
const operations = [
  ['numeral.ts', ['n'], ['text']],
  ['triangle.js', ['width', 'height', 'direction', 'color'], ['borderWidth', 'borderColor']],
  ['quote.js', ['atlas', 'folio', 'trace', 'zone', 'service'], ['total']],
].map(([module, inputFields, outputFields]) => {
  const name = module.split('.')[0];
  return { module, name, inputFields, outputFields, route: '/api/' + name, auth: 'session' };
});
export async function components() {
  const dir = resolve('.keel');
  await mkdir(dir, { recursive: true });
  const root = await mkdtemp(join(dir, 'study-'));
  const source = join(root, 'app'),
    split = join(root, 'split');
  const copy = async (from, to) => {
    const dest = join(source, to);
    await mkdir(dirname(dest), { recursive: true });
    await copyFile(from, dest);
  };
  const upstream = {
    'inputs/it-tools/roman.ts': 'aa70e5830efeb1ceb2013d71b21e354703f8bb04a16b49071e0a26a50917d77f',
    'inputs/omatsuri/styles.js': '6d9bca67310a738a11cd49acad745057d7fb44723e75cae99f29bfc25f94cb53',
  };
  for (const [file, digest] of Object.entries(upstream)) {
    assert.equal(hash(await readFile('bench/' + file)), digest);
    await copy('bench/' + file, file);
  }
  await copy('examples/store/pricing.js', 'pricing.js');
  for (const { module } of operations) await copy('bench/entries/' + module, 'entries/' + module);
  await writeFile(join(source, 'keel.migrate.json'), json({ clientRoot: 'entries', operations }));
  const plan = await migrate(source, { out: split });
  assert.equal(plan.privateFiles.length, 6);
  const policy = JSON.parse(await readFile(join(split, 'keel.policy.json'), 'utf8'));
  const assets = { before: {}, after: {} },
    references = {};
  for (const { name, module } of operations) {
    references[name] = (await import(pathToFileURL(join(source, 'entries', module)).href))[name];
    for (const arm of ['before', 'after']) {
      const entry = join(
        arm === 'before' ? source : split,
        arm === 'before' ? 'entries' : 'client',
        module,
      );
      const { outputFiles } = await build({
        entryPoints: [entry],
        format: 'esm',
        bundle: true,
        minify: true,
        sourcemap: 'external',
        outfile: join(root, arm, name + '.js'),
        target: 'es2022',
        write: false,
      });
      const files = new Map(
        outputFiles.map((f) => [basename(f.path), { data: Buffer.from(f.contents) }]),
      );
      assert.deepEqual(
        checkPrivateSources(files, policy).map((f) => f.code),
        arm === 'before' ? ['PRIVATE_SOURCE'] : [],
      );
      assets[arm][name] = files.get(name + '.js').data.toString();
      await mkdir(join(root, arm), { recursive: true });
      await writeFile(join(root, arm, name + '.js'), assets[arm][name]);
    }
  }
  const { createRoutes } = await import(pathToFileURL(join(split, 'server/routes.mjs')).href);
  const origin = 'https://fixture.example';
  const routes = createRoutes(fetchEndpoint, {
    origin,
    authenticate: () => ({ id: 'test', tenant: 'north' }),
    authorize: () => true,
    consume: () => true,
  });
  async function verify(name, input) {
    const expected = await references[name](input);
    const path = '/api/' + name;
    const response = await routes.get(path)(
      new Request(origin + path, {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(input),
      }),
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), expected);
    return expected;
  }
  return { assets, root, verify };
}
