import { cp, symlink, readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { components } from '../bench/build.js';
import assert from 'node:assert/strict';
const [it, om, out] = process.argv.slice(2).map((v) => resolve(v));
if (!it || !om || !out) throw Error('Supply two prepared checkouts and a fresh destination');
const { root } = await components();
await mkdir(out, { mode: 0o700 });
await writeFile(join(out, 'routes.txt'), join(root, 'split/server/routes.mjs'));
for (const [name, dir] of [
  ['it', it],
  ['om', om],
]) {
  const dest = join(out, name);
  for (const f of [it, om]) if (out.startsWith(f + '/')) throw Error('Keep stage outside checkouts');
  await cp(dir, dest, {
    recursive: true,
    filter: (p) => !['node_modules', '.git', 'dist', '.yarn'].includes(p.split('/').pop()),
  });
  await symlink(join(dir, 'node_modules'), join(dest, 'node_modules'), 'dir');
}
async function replace(file, from, to) {
  const input = await readFile(join(out, file), 'utf8');
  const changed = input.replace(from, to);
  assert.notEqual(input, changed, file);
  await writeFile(join(out, file), changed);
}
const a = 'it/src/tools/roman-numeral-converter/',
  b = 'om/src/apps/triangle-generator/';
const check = async (file, original) =>
  assert.deepEqual(await readFile(join(out, file)), await readFile('bench/inputs/' + original));
await check(a + 'roman-numeral-converter.service.ts', 'it-tools/roman.ts');
await check(b + 'get-triangle-styles.js', 'omatsuri/styles.js');
await copyFile(join(root, 'split/client/numeral.ts'), join(out, a + 'numeral.ts'));
await copyFile(join(root, 'split/client/triangle.js'), join(out, b + 'triangle.js'));
await replace('it/vite.config.ts', 'VitePWA({', 'VitePWA({ disable: true,');
await replace('it/src/main.ts', /import \{ registerSW \} from 'virtual:pwa-register';/, '');
await replace('it/src/main.ts', 'registerSW();', '');
const rsa = 'it/src/tools/rsa-key-pair-generator/';
const worker = await readFile(join(it, 'node_modules/node-forge/dist/prime.worker.min.js'), 'utf8');
assert.match(worker, /\/\/# sourceMappingURL=prime.worker.min.js.map\s*$/);
await writeFile(
  join(out, rsa + 'prime.worker.min.js'),
  worker.replace(/\/\/# sourceMappingURL=prime.worker.min.js.map\s*$/, ''),
);
await replace(
  rsa + 'rsa-key-pair-generator.service.ts',
  'node-forge/dist/prime.worker.min?url',
  './prime.worker.min.js?url',
);
await replace(
  a + 'roman-numeral-converter.service.ts',
  /export function arabicToRoman[\s\S]*?const ROMAN_NUMBER_REGEX/,
  'const ROMAN_NUMBER_REGEX',
);
await replace(a + 'roman-numeral-converter.vue', '  arabicToRoman,', '');
await replace(
  a + 'roman-numeral-converter.vue',
  'const outputRoman = computed(() => arabicToRoman(inputNumeral.value));',
  "import {numeral} from './numeral';\nimport {watch} from 'vue';\nconst outputRoman=ref('');\n" +
    "watch(inputNumeral,async(n,_,cleanup)=>{let active=true;cleanup(()=>{active=false});outputRoman.value='';" +
    'if(!Number.isInteger(n)||n<1||n>3999)return;try{const reply=await numeral({n});if(active)outputRoman.value=reply.text;}' +
    "catch{if(active)outputRoman.value='Unavailable'}},{immediate:true});",
);
await writeFile(
  join(out, b + 'get-triangle-styles.js'),
  'export default function styles(values){return values.remoteStyles;}\n',
);
await replace(
  b + 'TriangleGenerator.tsx',
  "import oc from 'open-color';",
  "import oc from 'open-color';\nimport {triangle} from './triangle';",
);
await replace(
  b + 'TriangleGenerator.tsx',
  '  const values = {',
  '  const [remoteStyles,setRemoteStyles]=useState(null);\n' +
    '  useEffect(()=>{let active=true;setRemoteStyles(null);triangle({width,height,direction,color}).then(result=>{' +
    "if(active)setRemoteStyles({width:0,height:0,borderStyle:'solid',...result})}).catch(()=>{if(active)setRemoteStyles(false)});" +
    'return ()=>{active=false}},[width,height,direction,color]);\n const values={remoteStyles,',
);
await replace(
  b + 'TriangleGenerator.tsx',
  '<TrianglePreview values={values} theme={theme} onThemeToggle={toggleTheme} />',
  '{remoteStyles && <TrianglePreview values={values} theme={theme} onThemeToggle={toggleTheme} />}',
);
await replace(
  b + 'TriangleGenerator.tsx',
  '<Code values={values} />',
  "{remoteStyles ? <Code values={values} /> : remoteStyles===false ? 'Unavailable' : 'Loading'}",
);
await replace(
  b + 'Triangle/Triangle.tsx',
  'function Triangle({ width, height, color, direction })',
  'function Triangle({ remoteStyles })',
);
await replace(
  b + 'Triangle/Triangle.tsx',
  'getTriangleStyles({ width, height, color, direction })',
  'getTriangleStyles({ remoteStyles })',
);
