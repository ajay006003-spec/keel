import { build } from 'esbuild';
import { mkdir, writeFile, readFile, readdir, chmod } from 'node:fs/promises';
import { join } from 'node:path';
async function bundle(entry, format, define = {}) {
  const result = await build({
    entryPoints: [entry],
    format,
    bundle: true,
    platform: 'node',
    target: 'node24',
    write: false,
    metafile: true,
    legalComments: 'inline',
    define,
    keepNames: false,
  });
  const vendors = new Set();
  for (const file of Object.keys(result.metafile.inputs)) {
    const match = file.match(/^((?:.*\/)?node_modules\/(?:@[^/]+\/)?[^/]+)\//);
    if (match) vendors.add(match[1]);
  }
  let data = result.outputFiles[0].text;
  for (const root of [...vendors].sort()) {
    const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
    const name = (await readdir(root)).find((n) => /^licen[cs]e(?:\.\w+)?$/i.test(n));
    if (!name) throw Error('Missing license for ' + pkg.name);
    data +=
      '\n/*! ' +
      pkg.name +
      ' ' +
      pkg.version +
      '\n' +
      (await readFile(join(root, name), 'utf8')).replaceAll('*/', '* /') +
      '\n*/\n';
  }
  return data;
}
await mkdir('.keel/portable', { recursive: true });
const runtime = await bundle('src/runtime.js', 'esm');
const file = '.keel/portable/keel.cjs';
await writeFile(
  file,
  await bundle('src/cli.js', 'cjs', { KEEL_PORTABLE_RUNTIME: JSON.stringify(runtime) }),
);
await chmod(file, 0o755);
console.log('Standalone CLI and runtime', file);
