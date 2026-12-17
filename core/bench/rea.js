import { components } from './build.js';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { writeFile, readFile } from 'node:fs/promises';
import { json, hash } from '../src/files.js';
const bin = resolve('.keel/tools/node_modules/.bin/rea');
const pkg = JSON.parse(await readFile('.keel/tools/node_modules/rea-agents/package.json', 'utf8'));
if (pkg.version !== '7.1.0') throw Error('Install rea-agents@7.1.0 in .keel/tools');
const { root, assets } = await components();
const report = { tool: pkg.name, version: pkg.version };
for (const arm of ['before', 'after']) {
  const run = (cmd, opts = []) => {
    const body = execFileSync(bin, [cmd, join(root, arm), ...opts, '--json', '--no-retain'], {
      maxBuffer: 64 * 1024 * 1024,
      timeout: 120000,
      encoding: 'utf8',
    });
    return JSON.parse(body).normalized_result;
  };
  const analysis = run('analyze-javascript-application', ['--detail', 'complete']);
  const exposure = run('audit-release-exposure');
  const { visited_ast_nodes, parsed_javascript_files, parse_failures, skipped_javascript_files } =
    analysis.statistics;
  if (parsed_javascript_files !== 3 || parse_failures || skipped_javascript_files)
    throw Error('Incomplete REA coverage');
  report[arm] = {
    sha256: Object.fromEntries(Object.entries(assets[arm]).map(([k, v]) => [k, hash(v)])),
    visited_ast_nodes,
    parsed_javascript_files,
    parse_failures,
    skipped_javascript_files,
    exposure: exposure.summary,
  };
}
await writeFile(join(root, 'rea.json'), json(report));
console.log(root, json(report));
