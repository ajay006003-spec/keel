#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { join, resolve, dirname, basename } from 'node:path';
import { readFile, lstat, realpath, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { snapshot, outside, json, publish } from './files.js';
import { migrate, discover } from './migrate.js';
import { seal, keygen, verifyProof } from './proof.js';
import { audit, policy, protect } from './release.js';
async function exists(p) {
  try {
    const s = await lstat(p);
    if (s.isSymbolicLink()) throw Error('Symbolic path');
    return s;
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
}
async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  const flags = {
    apply: ['out', 'mode', 'key', 'policy', 'release', 'json'],
    audit: ['policy', 'out', 'json'],
    migrate: ['config', 'out', 'dry-run', 'json'],
    discover: ['json'],
    keygen: [],
    protect: ['key', 'release', 'sri', 'policy', 'json'],
    verify: ['trust', 'release'],
    seal: ['key', 'release', 'policy', 'json'],
  };
  if (!cmd || ['help', '--help', '-h'].includes(cmd))
    return console.log(
      'Keel 0.5 RC · Node 24\n  discover SRC\n  migrate PROJECT [--out NEW] [--dry-run]\n  apply BUILD [--mode web|audit] [--out NEW] [--policy FILE] [--key PRIVATE --release ID]\n  audit INPUT\n  keygen NEW\n  protect BUILD NEW [--sri]\n  seal INPUT NEW --key PRIVATE --release ID\n  verify INPUT PROOF --trust PUBLIC --release ID\nOnly publish the protected public/ tree.',
    );
  if (!Object.hasOwn(flags, cmd)) throw Error('Unknown command');
  const { values: o, positionals: p } = parseArgs({
    args,
    allowPositionals: true,
    options: Object.fromEntries(
      flags[cmd].map((k) => [
        k,
        { type: ['json', 'dry-run', 'sri'].includes(k) ? 'boolean' : 'string' },
      ]),
    ),
  });
  if (
    p.length !== (['protect', 'seal', 'verify'].includes(cmd) ? 2 : 1) ||
    [...p, ...Object.values(o)].some((v) => typeof v === 'string' && !v.trim())
  )
    throw Error('Wrong arguments');
  let input = resolve(p[0]),
    dest = p[1] || o.out;
  if (cmd === 'keygen') return keygen(input);
  if (cmd === 'discover') return console.log(json(await discover(input)).trim());
  if (cmd === 'migrate')
    return console.log(json(await migrate(input, { ...o, dryRun: o['dry-run'] })).trim());
  if (
    (o.key && !o.release) ||
    (cmd === 'seal' && !o.key) ||
    (cmd === 'verify' && (!o.trust || !o.release))
  )
    throw Error('Expected release and key');
  let web = cmd === 'protect';
  if (cmd === 'apply') {
    const root = input;
    if (o.mode && !['audit', 'web'].includes(o.mode)) throw Error('Invalid mode');
    dest ||= join(dirname(root), basename(root) + '.keel-' + randomUUID().slice(0, 10));
    if ((await exists(root))?.isDirectory() && o.mode !== 'audit') {
      const hits = [];
      for (const sub of ['.', 'dist', 'build', 'out', 'www', 'build/client', 'public/build']) {
        const path = join(root, sub);
        if ((await exists(path))?.isDirectory() && (await exists(join(path, 'index.html')))?.isFile())
          hits.push(path);
      }
      if (hits.length > 1) throw Error('Multiple builds. Choose one.');
      if (hits.length === 1) {
        input = hits[0];
        web = true;
        if (
          (await realpath(input)) !== input ||
          (await readdir(input)).some((n) =>
            ['.git', 'server', 'src', 'node_modules', 'package.json'].includes(n),
          )
        )
          throw Error('Expected a clean static build');
      } else throw Error('Build the project first or select --mode audit');
      if (!o.policy && (await exists(join(root, 'keel.policy.json')))?.isFile())
        o.policy = join(root, 'keel.policy.json');
    }
    if (o.mode === 'web' && !web) throw Error('Expected web build');
  }
  for (const path of [dest, o.policy, o.trust, o.key].filter(Boolean))
    await outside(input, path === dest ? path : await realpath(path));
  const { files, dir } = await snapshot(input);
  if (cmd === 'verify') {
    await verifyProof(files, dir, dest, o);
    console.log('Verified pinned signature and exact inventory.');
    return;
  }
  const rules = policy(o.policy ? JSON.parse(await readFile(o.policy, 'utf8')) : {});
  if ((web && !dir) || (!web && (rules.privateSources.length || rules.privateSourceHashes.length)))
    throw Error('Expected web mode for source checks');
  const {
    output = files,
    before,
    after,
    changes = [],
  } = web
    ? await protect(files, rules, { sri: cmd === 'apply' || o.sri })
    : { before: await audit(files, rules) };
  const current = after || before,
    pass = !current.blocked;
  const report = {
    command: cmd,
    mode: web ? 'web' : 'audit',
    release: o.release || 'local',
    before,
    after,
    changes,
    signed: pass && !!o.key,
  };
  if (dest && (pass || cmd === 'audit')) {
    const safe = json(report).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const entries = [
      ['report.json', json(report)],
      [
        'report.html',
        '<!doctype html><meta charset=utf-8><title>Keel release</title><h1>Keel · ' +
          (pass ? 'Pass' : 'Blocked') +
          '</h1><pre>' +
          safe +
          '</pre>',
      ],
    ];
    if (web) {
      for (const [name, f] of output) entries.push(['public/' + name, f.data]);
      entries.push([
        'headers.example.json',
        json({
          'X-Content-Type-Options': 'nosniff',
          'Referrer-Policy': 'no-referrer',
          [rules.scriptFree ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only']:
            rules.scriptFree
              ? "default-src 'none'; img-src 'self'; style-src 'self'; form-action 'self'; frame-ancestors 'none'"
              : "default-src 'self'; object-src 'none'; frame-ancestors 'none'",
        }),
      ]);
    }
    if (cmd !== 'audit') entries.push(...(await seal(output, dir, { ...o, release: report.release })));
    await publish(dest, entries);
  }
  if (o.json) console.log(json(report).trim());
  else {
    console.log(
      pass ? 'PASS' : 'BLOCKED',
      current.stats.files,
      'files',
      current.blocked,
      'blockers',
      report.mode,
    );
    for (const f of current.findings.slice(0, 40)) console.log(f.level, f.code, JSON.stringify(f.path));
    if (pass && dest) console.log('Output', dest, web ? 'Deploy only public/.' : 'Audit only.');
  }
  if (!pass) process.exitCode = 1;
}
main().catch((e) => {
  console.error(
    'Keel stopped ·',
    e.code ||
      (/^(Migration:|Expected |Invalid |Multiple builds|Build the|Signature mismatch|Release or inventory|Output must|Unsafe path|Wrong arguments)/.test(
        e.message,
      )
        ? e.message
        : 'Check inputs and --help'),
  );
  process.exitCode = 2;
});
