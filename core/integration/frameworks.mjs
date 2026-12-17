import { transformAsync } from '@babel/core';
import linker from '@angular/compiler-cli/linker/babel';
import { build } from 'esbuild';
import { compileScript, parse } from '@vue/compiler-sfc';
import { mkdir, writeFile, readFile, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { migrate } from '../src/migrate.js';
import { exercise } from './harness.mjs';
import { snapshot } from '../src/files.js';
import { protect, policy } from '../src/release.js';
const react =
  "'use client';import {useState} from 'react';import {compute} from './compute';export default function App(){const [value,set]=useState(0);async function run(){set(compute({units:7}).total)}return <button onClick={run}>Value {value}</button>}";
const vue =
  "<script setup lang=\"ts\">\nimport {ref} from 'vue';import {compute} from './compute';const value=ref(0);async function run(){value.value=compute({units:7}).total}\n</script><template><button @click='run'>Value {{ value }}</button></template>";
const angular =
  "import {Component,signal} from '@angular/core';import {bootstrapApplication} from '@angular/platform-browser';import {compute} from './compute';@Component({standalone:true,selector:'app-root',template:'<button (click)=\"run()\">Value {{value()}}</button>'}) export class App{value=signal(0);async run(){this.value.set(compute({units:7}).total)}}bootstrapApplication(App);";
await mkdir('integration/.keel', { recursive: true });
for (const [name, file, source] of [
  ['React', 'page.tsx', react],
  ['Vue', 'App.vue', vue],
  ['Angular', 'main.ts', angular],
  ['Next', 'page.tsx', react],
]) {
  const root = await mkdtemp(resolve('integration/.keel/' + name)),
    project = join(root, 'input'),
    out = join(root, 'split'),
    client = join(out, 'client');
  await mkdir(join(project, 'src'), { recursive: true });
  await writeFile(join(project, 'src', file), source);
  await writeFile(
    join(project, 'src/compute.ts'),
    "export function compute(order:{units:number}) { return {total:order.units*31,internal:'PRIVATE_ONE'} }",
  );
  await writeFile(
    join(project, 'keel.migrate.json'),
    JSON.stringify({
      clientRoot: 'src',
      operations: [
        {
          module: 'compute.ts',
          name: 'compute',
          inputFields: ['units'],
          outputFields: ['total'],
          auth: 'session',
          route: '/api/compute',
        },
      ],
    }),
  );
  const plan = await migrate(project, { out });
  assert.equal(plan.rewrites[0]?.calls, 1);
  const run = (cmd, args) =>
    execFileSync(resolve('integration/node_modules/.bin', cmd), args, {
      cwd: client,
      stdio: 'inherit',
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    });
  const put = (path, text) => writeFile(join(client, path), text);
  let dist = join(root, 'dist');
  if (name === 'Next') {
    await mkdir(join(client, 'app'));
    await put('app/page.tsx', "export {default} from '../page'");
    await put(
      'app/layout.tsx',
      "export default function Layout({children}:{children:React.ReactNode}){return <html lang='en'><body>{children}</body></html>}",
    );
    await put('package.json', '{"name":"next-test","private":true}');
    await put('next.config.mjs', "export default {output:'export',experimental:{cpus:1}}");
    run('next', ['build', '--webpack']);
    dist = join(client, 'out');
  } else {
    let entry = 'main.js';
    if (name === 'React')
      await put(
        entry,
        "import {createRoot} from 'react-dom/client';import App from './page';import {createElement} from 'react';createRoot(document.querySelector('app-root')).render(createElement(App));",
      );
    if (name === 'Vue') {
      const { descriptor, errors } = parse(await readFile(join(client, file), 'utf8'));
      assert.deepEqual(errors, []);
      await put('view.ts', compileScript(descriptor, { id: 'fixture', inlineTemplate: true }).content);
      await put(
        entry,
        "import {createApp} from 'vue';import App from './view';createApp(App).mount('app-root');",
      );
    }
    if (name === 'Angular') {
      await put(
        'tsconfig.json',
        JSON.stringify({
          compilerOptions: {
            target: 'ES2022',
            module: 'ESNext',
            moduleResolution: 'bundler',
            experimentalDecorators: true,
            outDir: 'compiled',
            strict: true,
            skipLibCheck: true,
          },
          files: ['main.ts'],
        }),
      );
      run('ngc', ['-p', 'tsconfig.json']);
      entry = 'compiled/main.js';
    }
    const plugins =
      name === 'Angular'
        ? [
            {
              name: 'angular-linker',
              setup(builder) {
                builder.onLoad({ filter: /@angular.*\.mjs$/ }, async ({ path }) => {
                  const source = await readFile(path, 'utf8');
                  if (!source.includes('ɵɵngDeclare')) return;
                  const result = await transformAsync(source, {
                    filename: path,
                    babelrc: false,
                    configFile: false,
                    plugins: [linker],
                  });
                  return { contents: result.code, loader: 'js' };
                });
              },
            },
          ]
        : [];
    await build({
      plugins,
      bundle: true,
      jsx: 'automatic',
      minify: true,
      define: { 'process.env.NODE_ENV': '"production"', ngDevMode: 'false' },
      entryPoints: [join(client, entry)],
      outfile: join(dist, 'bundle.js'),
    });
    await writeFile(join(dist, 'index.html'), '<app-root></app-root><script src="/bundle.js"></script>');
  }
  const { files } = await snapshot(dist);
  const { after } = await protect(files, policy({ markers: ['PRIVATE_ONE'] }));
  assert.equal(after.blocked, 0, JSON.stringify(after.findings.slice(0, 5)));
  const calls = await exercise(dist, join(out, 'server/routes.mjs'), async (page, origin) => {
    await page.goto(origin);
    await page.getByRole('button', { name: 'Value 0' }).click();
    await page.getByRole('button', { name: 'Value 217' }).waitFor();
  });
  assert.equal(calls, 1);
  console.log(name, 'PASS');
  await rm(root, { recursive: true, force: true });
}
