import { getQuickJS, shouldInterruptAfterDeadline } from 'quickjs-emscripten';
import { components } from './build.js';
import { hash, json } from '../src/files.js';
import { evaluate } from '../scripts/release-lab.mjs';
import { writeFile, mkdir, readFile, rm, lstat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import assert from 'node:assert/strict';
const features = ['numeral', 'triangle', 'quote'];
function sample(seed) {
  let step = 0;
  const next = (n) => parseInt(hash(seed + '/' + step++).slice(0, 12), 16) % n;
  const pick = (a) => a[next(a.length)];
  const generate = {
    numeral: () => ({ n: 1 + next(3999) }),
    triangle: () => ({
      width: 1 + next(200),
      height: 1 + next(200),
      direction: pick([
        'top',
        'top-right',
        'right',
        'bottom-right',
        'bottom',
        'bottom-left',
        'left',
        'top-left',
      ]),
      color: '#' + next(16777216).toString(16).padStart(6, '0'),
    }),
    quote: () => ({
      atlas: 1 + next(70),
      folio: next(60),
      trace: next(60),
      zone: pick(['west', 'east', 'export']),
      service: pick(['standard', 'express']),
    }),
  };
  return Object.fromEntries(
    features.map((name) => {
      const set = new Set();
      while (set.size < 104) set.add(JSON.stringify(generate[name]()));
      return [name, [...set].map((x) => JSON.parse(x))];
    }),
  );
}
async function dataset(verify, seed) {
  const examples = {},
    cases = {};
  for (const [name, inputs] of Object.entries(sample(seed))) {
    const pairs = [];
    for (const input of inputs) pairs.push({ input, output: await verify(name, input) });
    examples[name] = pairs.slice(0, 8);
    cases[name] = pairs.slice(8);
  }
  return { examples, cases };
}
async function score(code, cases) {
  const vm = await getQuickJS(),
    scores = {};
  for (const name of features) {
    const stats = { cases: cases[name].length, exact: 0, invalid: 0 };
    if (name === 'quote') stats.within1pct = 0;
    let absolute = 0;
    for (const { input, output } of cases[name]) {
      try {
        const expr =
          '"use strict";\n' + code + '\n;JSON.stringify(' + name + '(' + JSON.stringify(input) + '))';
        const raw = vm.evalCode(expr, {
          memoryLimitBytes: 4194304,
          shouldInterrupt: shouldInterruptAfterDeadline(Date.now() + 100),
        });
        assert.equal(typeof raw, 'string');
        assert.ok(raw.length < 2048);
        const v = JSON.parse(raw);
        assert.deepEqual(Object.keys(v).sort(), Object.keys(output).sort());
        if (name === 'quote') {
          assert.ok(Number.isSafeInteger(v.total) && v.total >= 0 && v.total < 100000000);
          const distance = Math.abs(v.total - output.total);
          absolute += distance;
          if (distance * 100 <= output.total) stats.within1pct++;
        } else assert.ok(Object.values(v).every((x) => typeof x === 'string'));
        if (isDeepStrictEqual(output, v)) stats.exact++;
      } catch {
        stats.invalid++;
      }
    }
    if (name === 'quote') stats.maeCents = stats.invalid ? null : absolute / stats.cases;
    scores[name] = stats;
  }
  return scores;
}
const [action, ...args] = process.argv.slice(2);
if (action === 'replay') {
  const { verify, root } = await components();
  try {
    const { cases } = await dataset(verify, 'keel-rebuild-v1');
    // Known positive control. Exercise the scorer with deliberately imperfect and invalid controls too.
    const oracle = features
      .map(
        (name) =>
          'function ' +
          name +
          '(x){return ' +
          JSON.stringify(cases[name]) +
          '.find(row=>JSON.stringify(row.input)===JSON.stringify(x)).output}',
      )
      .join('\n');
    const good = await score(oracle, cases);
    for (const f of features) assert.equal(good[f].exact, 96);
    const small = Object.fromEntries(features.map((f) => [f, cases[f].slice(0, 2)]));
    const bad = await score(
      'function quote(){return {total:0}} function numeral(){return {text:"?"}}',
      small,
    );
    assert.equal(bad.triangle.invalid, 2);
    assert.equal(bad.quote.within1pct, 0);
    assert.equal(bad.numeral.exact, 0);
    console.log(
      '312 migrated responses matched, 288 positive controls and 6 negative controls checked. No AI sessions run.',
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
} else if (action === 'prepare') {
  assert.ok(
    args.length >= 2 &&
      args.length <= 12 &&
      new Set(args).size === args.length &&
      args.every((m) => /^[a-z0-9._-]{1,80}$/i.test(m)),
  );
  const { assets, verify, root } = await components();
  const seed = randomBytes(32).toString('hex');
  const { examples, cases } = await dataset(verify, seed);
  const runs = [];
  for (const model of args)
    for (const arm of ['before', 'after']) {
      const packet = randomBytes(12).toString('hex'),
        dir = join(root, 'packets', packet);
      await mkdir(dir, { recursive: true, mode: 0o700 });
      const challenge = json({
        task: 'Using only the attached material, return plain JavaScript in answer.js.txt. Implement three synchronous functions named numeral, triangle and quote, each accepting one input object and returning an object like the examples. No imports, I/O, markdown or async operations. Quote total is in cents.',
        examples,
        assets: assets[arm],
      });
      await writeFile(join(dir, 'challenge.json'), challenge);
      runs.push({ model, arm, packet, digest: hash(challenge) });
    }
  const plan = json({ schema: 1, seed, cases, runs });
  await writeFile(join(root, 'private.json'), plan, { mode: 0o600 });
  console.log(root, '\nRecord this digest privately before handing out isolated packets\n' + hash(plan));
  console.table(runs.map(({ model, arm, packet }) => ({ model, arm, packet })));
} else if (action === 'score') {
  const [folder, pin] = args,
    root = resolve(folder),
    plan = await readFile(join(root, 'private.json'));
  assert.equal(hash(plan), pin, 'Use the precommitted plan digest');
  const { cases, runs } = JSON.parse(plan),
    results = [];
  for (const { model, arm, packet, digest } of runs) {
    const dir = join(root, 'packets', packet),
      file = join(dir, 'answer.js.txt');
    assert.equal(hash(await readFile(join(dir, 'challenge.json'))), digest);
    const s = await lstat(file);
    assert.ok(s.isFile() && s.size > 0 && s.size <= 65536 && s.nlink === 1);
    const code = await readFile(file, 'utf8');
    results.push({ model, arm, submission: hash(code), ...(await score(code, cases)) });
  }
  const report = { commitment: pin, results };
  await writeFile(join(root, 'results.json'), json(report), { flag: 'wx' });
  console.table(evaluate(report));
} else throw Error('Use replay, prepare MODEL_A MODEL_B ... or score DIR DIGEST');
