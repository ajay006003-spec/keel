import { snapshot, json, outside } from '../src/files.js';
import { loadSignedAssets } from '../src/proof.js';
import { clientTree, codeExt } from '../src/languages.js';
import { mkdir, readFile, rename, rm, writeFile, lstat, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const sensitive =
  /internal|secret|token|password|credential|private|margin|rebate|contract|commission|costbasis|riskweight/i;
const business =
  /price|pric[ei]ng|quote|risk|discount|eligib|score|recommend|forecast|rank|premium|fraud|royalt|payout|wholesale|fee|rebate|rateLimit/i;
function walk(root, fn) {
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node.type !== 'string') continue;
    if (fn(node) === false) continue;
    for (const [key, value] of Object.entries(node)) {
      if (['loc', 'tokens', 'comments', 'errors'].includes(key)) continue;
      if (Array.isArray(value)) {
        for (const item of value) stack.push(item);
      } else if (value?.type) stack.push(value);
    }
  }
}
export function rank(tree, file) {
  const rows = [];
  walk(tree, (n) => {
    if (
      ![
        'FunctionDeclaration',
        'FunctionExpression',
        'ArrowFunctionExpression',
        'VariableDeclarator',
        'MethodDefinition',
      ].includes(n.type)
    )
      return;
    const f = n.init || n.value || n;
    if (!['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(f.type))
      return;
    const name = n.id?.name || n.key?.name || f.id?.name;
    if (!name || name === 'constructor') return;
    const returns = new Set(),
      input = new Set();
    let arithmetic = 0,
      choices = 0,
      opaque = false;
    const parameter = f.params[0]?.type === 'Identifier' ? f.params[0].name : null;
    function fields(expr) {
      if (expr?.type !== 'ObjectExpression') {
        opaque = true;
        return;
      }
      for (const part of expr.properties) {
        const field = part.key?.name ?? part.key?.value;
        if (part.computed || typeof field !== 'string' || !/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)) {
          opaque = true;
          continue;
        }
        returns.add(field);
      }
    }
    if (f.body.type !== 'BlockStatement') fields(f.body);
    walk(f.body, (x) => {
      if (x !== f.body && /Function/.test(x.type)) return false;
      if (x.type === 'BinaryExpression' && ['+', '-', '*', '/', '%', '**'].includes(x.operator))
        arithmetic++;
      if (['IfStatement', 'ConditionalExpression', 'SwitchCase'].includes(x.type)) choices++;
      if (x.type === 'ReturnStatement') fields(x.argument);
      if (
        x.type === 'MemberExpression' &&
        parameter &&
        x.object.name === parameter &&
        !x.computed &&
        x.property.name
      )
        input.add(x.property.name);
    });
    const review = [...returns].filter((k) => sensitive.test(k)).sort();
    const reasons = [];
    if (business.test(name)) reasons.push('business name');
    if (review.length) reasons.push('internal-looking response');
    if (arithmetic >= 2) reasons.push('multiple calculations');
    if (choices >= 2) reasons.push('conditional rules');
    if (!reasons.length) return;
    const weight =
      Number(business.test(name)) * 3 +
      Number(review.length > 0) * 5 +
      Math.min(3, arithmetic) +
      Math.min(3, choices);
    rows.push({
      file,
      name,
      offset: f.start,
      weight,
      reasons,
      observedReads: [...input].sort(),
      observedReturns: [...returns].sort(),
      review,
      unknownReturns: opaque || !returns.size,
      action: review.length
        ? 'Restrict the response and review server ownership'
        : 'Review whether the rule belongs on the server',
    });
  });
  return rows.filter((r, i) => rows.findIndex((t) => t.offset === r.offset) === i);
}
export async function inspect(dir) {
  const { files } = await snapshot(dir);
  const skipped = [],
    findings = [];
  let parsed = 0;
  for (const [name, { data }] of files) {
    if (!codeExt.test(name)) continue;
    try {
      if (data.length > 4 * 1024 * 1024) throw Error();
      const tree = clientTree(new TextDecoder('utf-8', { fatal: true }).decode(data), name);
      for (const row of rank(tree, name)) findings.push(row);
      parsed++;
    } catch {
      skipped.push(name);
    }
  }
  findings.sort((a, b) => b.weight - a.weight || a.file.localeCompare(b.file) || a.offset - b.offset);
  return {
    parsed,
    skipped,
    findings,
    scope: 'Heuristic review only. Names and scores never approve migration or publication.',
  };
}

function checkedId(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._+-]{0,127}$/i.test(id))
    throw Error('Invalid release ID');
  return id;
}
export function transition(state, action, id, expected) {
  if (state.current !== expected) throw Error('Stale current release');
  if (state.current !== null) checkedId(state.current);
  if (state.previous !== null) checkedId(state.previous);
  if (action === 'rollback') {
    if (state.previous === null || id !== state.previous) throw Error('No matching rollback target');
  } else if (action !== 'promote') throw Error('Expected promote or rollback');
  checkedId(id);
  if (id === state.current) throw Error('Already active');
  return { current: id, previous: state.current };
}
// For single-host deployments. The operator owns the state and immutable releases.
// The private state directory must never be served. Each release has a signed public/ tree.
export async function switchRelease(dir, action, id, expected, trust, health) {
  if (typeof health !== 'function') throw Error('Health probe required');
  const root = await realpath(dir);
  const pinned = await realpath(trust);
  await outside(root, pinned);
  const stateFile = join(root, 'active.json'),
    lock = join(root, '.switch-lock');
  await mkdir(lock, { mode: 0o700 });
  const tmp = join(lock, randomUUID());
  try {
    let state = { current: null, previous: null };
    try {
      if (!(await lstat(stateFile)).isFile()) throw Error('Expected a regular state file');
      state = JSON.parse(await readFile(stateFile, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const next = transition(state, action, id, expected);
    const proof = join(root, 'releases', id),
      assets = join(proof, 'public');
    if ((await realpath(assets)) !== assets) throw Error('Unsafe release path');
    for (const p of ['manifest.json', 'manifest.sig', 'COMPLETE']) {
      if (!(await lstat(join(proof, p))).isFile()) throw Error('Expected a complete signed release');
    }
    const read = await loadSignedAssets(assets, proof, { release: id, trust: pinned });
    if (!read('index.html')?.length || (await health(read, id)) !== true)
      throw Error('Health probe failed');
    await writeFile(tmp, json(next), { mode: 0o600, flag: 'wx', flush: true });
    await rename(tmp, stateFile);
    return next;
  } finally {
    await rm(tmp, { force: true });
    await rm(lock, { recursive: true, force: true });
  }
}

// The caller supplies a deterministic local operation and an assertion callback.
export async function measure(run, check, { count = 100, warmup = 10, budgetMs = 200 } = {}) {
  if (
    typeof run !== 'function' ||
    typeof check !== 'function' ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    count > 10000 ||
    !Number.isSafeInteger(warmup) ||
    warmup < 0 ||
    warmup > 1000 ||
    !Number.isFinite(budgetMs) ||
    budgetMs <= 0
  )
    throw Error('Invalid probe settings');
  const times = [];
  for (let i = -warmup; i < count; i++) {
    const start = performance.now();
    const value = await run();
    const elapsed = performance.now() - start;
    if ((await check(value)) !== true) throw Error('Response mismatch');
    if (i >= 0) times.push(elapsed);
  }
  times.sort((a, b) => a - b);
  const p = (q) => times[Math.ceil(q * times.length) - 1];
  return {
    count,
    p50: p(0.5),
    p95: p(0.95),
    p99: p(0.99),
    max: p(1),
    budgetMs,
    pass: p(0.95) <= budgetMs,
  };
}
export function evaluate(record) {
  if (!record || !Array.isArray(record.results) || record.results.length < 4)
    throw Error('Incomplete trial');
  const pairs = new Map();
  for (const r of record.results) {
    if (typeof r.model !== 'string' || !r.model || !['before', 'after'].includes(r.arm))
      throw Error('Invalid arm');
    const pair = pairs.get(r.model) || {};
    if (pair[r.arm]) throw Error('Duplicate run');
    pair[r.arm] = r;
    pairs.set(r.model, pair);
  }
  const summary = [];
  for (const [model, pair] of pairs) {
    for (const feature of ['numeral', 'triangle', 'quote']) {
      const a = pair.before?.[feature],
        b = pair.after?.[feature];
      if (!a || !b || a.cases !== b.cases || !Number.isSafeInteger(a.cases) || a.cases < 1)
        throw Error('Unpaired cases');
      for (const r of [a, b]) {
        if (!Number.isInteger(r.exact) || r.exact < 0 || r.exact > r.cases || r.invalid !== 0)
          throw Error('Invalid submission or score');
        if (
          feature === 'quote' &&
          (!Number.isInteger(r.within1pct) || r.within1pct < r.exact || r.within1pct > r.cases)
        )
          throw Error('Invalid approximation');
      }
      summary.push({
        model,
        feature,
        cases: b.cases,
        before: a.exact,
        after: b.exact,
        withinOnePercent: b.within1pct,
        dropPoints: (100 * (a.exact - b.exact)) / a.cases,
        baselinePerfect: a.exact === a.cases,
      });
    }
  }
  return summary;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [command, path] = process.argv.slice(2);
  if (command === 'inspect' && path) {
    const result = await inspect(resolve(path));
    console.log(json(result));
    if (!result.parsed || result.skipped.length) process.exitCode = 2;
  } else if (command === 'evidence') {
    const results = JSON.parse(await readFile('bench/historical.json', 'utf8'));
    console.error(results.source);
    console.log(json(evaluate(results)));
  } else throw Error('Use inspect SOURCE_DIR or evidence');
}
