**Use only in the original private Keel checkout.** This is an unexecuted Node 24 release runner. It stages a separate candidate, adds the supplemental checks, extracts the archive and runs the release tests there. It does not edit the original checkout, publish anything or make a Git commit.

## Prerequisites

Keep `/workspace/output/keel`, the hidden `.git` directory and `/workspace/work/v5` intact. Keep the two original upstream app checkouts, their installed dependencies and their original `dist` trees. The runner verifies the original and updated study plan digests. If any input is missing or differs, investigate before continuing.

Use a trusted Linux workspace with Node 24, npm, Git, Python 3, Redis, Chromium, the original Keel 0.5 source files and the matching toolchain. Set `CHROMIUM_PATH` and `KEEL_REDIS_SERVER` if necessary. npm needs registry access. Run only after reviewing this code and the checkout, including any untracked files and third-party build scripts. The runner will execute tests from the staged source. Use an isolated environment without production credentials.

## Run

Copy the entire JavaScript block into a file named `keel-review.mjs` **outside the checkout**, for example `/workspace/work/v5/keel-review.mjs`. Then use this command in the original Cloud workspace.

```bash
cd /workspace/output/keel && node /workspace/work/v5/keel-review.mjs
```

Review the private directory printed at startup. The runner stops on failed checks. Its `completed.json` lists completed commands and hashes of their logs. An intermediate `testing.zip` is never a release. The final `keel-0.5.0-rc.zip` filename appears only after passing the local checks. Review the inventory, third-party rights and vulnerability contact before sharing any archive.

## What the checks cover

The runner adds an MIT license for Keel-owned code, separate upstream notices, a security policy, an optional Python WSGI adapter for manually supplied Python handlers, local discovery and rollback utilities, and a CI workflow. It checks the trial commitments, replays the recorded submissions, runs Node and Python tests, checks the portable CLI and Redis adapter, invokes the framework, storefront and REA tests and rebuilds the adapted upstream apps for browser comparisons.

**Current verification** — The standalone JavaScript body parsed. An isolated runtime ran 21 logic checks, 26 archive selection and source round-trip checks, and 11 simulated deployment checks. Those simulations do not verify filesystem behavior, cryptography, Python, npm dependencies or real app behavior. This runner still needs to execute on the original workspace. It cannot replace a third-party audit.

[Previous benchmark and recovery record](https://chatgpt.com/space/page_8197b05ec3d08191857b69aab9a628d0)

## keel-review.mjs

```javascript
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const join=path.join;
const source=fs.realpathSync(process.cwd());
const read=file=>fs.readFileSync(file,'utf8');
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const getJson=file=>JSON.parse(read(file));
const format=x=>JSON.stringify(x,null,2)+'\n';
assert.equal(+process.versions.node.split('.')[0],24,'Use Node 24');
assert.equal(getJson('package.json').name,'keel-release-guard');
assert.equal(getJson('package.json').version,'0.5.0');
const expected='6105c92921487631adfdd97dbcd18d20ccd11f01906304187a6b3f0b2479dc92';
assert.equal(sha('bench/record/plan.json'),expected,'Unknown study plan');
assert.equal(getJson('bench/record/results.json').commitment,expected);
assert.equal(sha('bench/record/plan.initial.json'),'bbd54ca04c29b85de24bd18f4b754da290d8b2722bb0a57a3ad1f4437acef2b1');
const initial=getJson('bench/record/plan.initial.json');
for(const item of Object.values(initial.assignments))if(item.model==='gpt-5.5')item.model='gpt-6.3-astra';
assert.deepEqual(initial,getJson('bench/record/plan.json'));
const root=fs.mkdtempSync(join(path.dirname(source),'keel-review-'));
const stage=join(root,'stage'),test=join(root,'unpacked','keel');
console.log('Private working directory',root);
const env={...process.env,NG_CLI_ANALYTICS:'false',NEXT_TELEMETRY_DISABLED:'1',CI:'true',npm_config_cache:join(root,'cache'),PYTHONDONTWRITEBYTECODE:'1'};
const localRedis=path.resolve(source,'../../work/v3/redis-native/redislite/bin/redis-server');
if(!env.KEEL_REDIS_SERVER && fs.existsSync(localRedis))env.KEEL_REDIS_SERVER=localRedis;
let index=0;
const log=[];
function run(dir,cmd,...args){
  console.log(cmd,...args);
  const file=join(root,String(++index)+'.log');
  const fd=fs.openSync(file,'wx',0o600);
  try{
    execFileSync(cmd,args,{cwd:dir,env,stdio:['ignore',fd,fd],timeout:900000});
  }catch(error){
    console.error('Stopped. Review',file);
    throw error;
  }finally{fs.closeSync(fd)}
  log.push({cmd,args,log:path.basename(file),sha256:sha(file)});
  fs.writeFileSync(join(root,'completed.json'),format(log));
  return file;
}
function safeName(s){
  return typeof s==='string'&&s.length>0&&s.length<=512&&
    !s.split('/').some(part=>!part||part==='.'||part==='..'||part==='node_modules'||part==='.keel'||part==='.git'||part.toLowerCase().startsWith('.env'))&&
    !/[\\:\x00-\x1f]/.test(s)&&!/\.(pem|p12|pfx|key|keystore|jks|log|sqlite|db|p8|ppk|kdbx|der)$/i.test(s)&&
    (/^(src|scripts|test|examples|integration|bench|docs|\.github)\//.test(s)||
    /^(README\.md|package(-lock)?\.json|\.gitignore|\.gitattributes|LICENSE|SECURITY\.md)$/.test(s));
}
function write(rel,body,replace=false){
  const file=join(stage,rel);
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.writeFileSync(file,body,{flag:replace?'w':'wx'});
}
const tracked=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean);
for(const file of tracked){
  if(!safeName(file))throw Error('Review unexpected path '+JSON.stringify(file));
  const actual=join(source,file);
  if(fs.realpathSync(actual)!==actual||!fs.lstatSync(actual).isFile())throw Error('Unexpected link');
  const data=fs.readFileSync(actual);
  if(data.length>33554432||/-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/]{32}/.test(data.toString('latin1')))throw Error('Review '+file);
  write(file,data);
}
const patches={
  "LICENSE":
    "MIT License\n"+
    "\n"+
    "Copyright (c) 2026 Keel contributors\n"+
    "\n"+
    "Permission is hereby granted, free of charge, to any person obtaining a copy\n"+
    "of this software and associated documentation files (the \"Software\"), to deal\n"+
    "in the Software without restriction, including without limitation the rights\n"+
    "to use, copy, modify, merge, publish, distribute, sublicense, and/or sell\n"+
    "copies of the Software, and to permit persons to whom the Software is\n"+
    "furnished to do so, subject to the following conditions:\n"+
    "\n"+
    "The above copyright notice and this permission notice shall be included in all\n"+
    "copies or substantial portions of the Software.\n"+
    "\n"+
    "THE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\n"+
    "IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\n"+
    "FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\n"+
    "AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\n"+
    "LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\n"+
    "OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\n"+
    "SOFTWARE.\n",
  "SECURITY.md":
    "# Security policy\n"+
    "\n"+
    "Keel 0.5 is a release candidate. It has not undergone an independent professional audit. Use only with trusted local inputs and review generated code before enabling it.\n"+
    "\n"+
    "Before public launch the maintainer must enable GitHub private vulnerability reporting, test it and identify who will monitor it. Until that channel is available, keep sensitive details out of public issues. For a public repository with private reporting enabled, use Security → Report a vulnerability. Include the release, minimal synthetic reproduction, observed impact and expected result. Never attach secrets, private customer data, deployed tokens or private source maps.\n"+
    "\n"+
    "## Trust boundaries\n"+
    "\n"+
    "- Treat the build host, user-owned configuration, source checkout, signing key, access policy callbacks and deployment directory as trusted. Never run migration output from an untrusted repository on a privileged host.\n"+
    "- Use pinned verification keys stored outside both release and proof trees. Restrict writes to deployment state to the release operator. Revalidate the selected release when loading it.\n"+
    "- Do not serve a generated project root. Serve only the verified public assets. Enforce authentication, tenant membership, per-operation authorization, strict input bounds, quotas and request deadlines at the backend.\n"+
    "- Server execution can reduce disclosure of source. A user can still infer logic through outputs. Never remove mandatory itemization, accessibility information or disclosures.\n"+
    "- Run newly submitted AI code in disposable operating-system isolation. The included replay is for the reviewed benchmark submissions only.\n",
  "THIRD_PARTY_NOTICES.md":
    "# Third-party materials\n"+
    "\n"+
    "Keel-owned code is offered under the MIT license in LICENSE. This does not change the terms of any external work.\n"+
    "\n"+
    "## Separately licensed benchmark inputs and records\n"+
    "\n"+
    "- IT-Tools by Corentin Thomasset, GNU GPLv3. The unmodified TypeScript service is under bench/inputs/it-tools with its license. Source at https://github.com/CorentinTh/it-tools/blob/d505845f918e946ec300af7b36efc107e2f66e9e/src/tools/roman-numeral-converter/roman-numeral-converter.service.ts\n"+
    "- Omatsuri by Vitaly Rtishchev, MIT. The original styles module is under bench/inputs/omatsuri with its license. Source at https://github.com/rtivital/omatsuri/blob/3bd0cb3de4e3f121cd5fa3a35bcf772fdde8a033/src/apps/triangle-generator/get-triangle-styles.js\n"+
    "- The trial packets in bench/record include bundled or transformed inputs. Keep the GPLv3 terms and Omatsuri attribution with these materials. Preserve bench/inputs, bench/entries, bench/build.js, bench/study.js, the demo sources and dependency lockfiles for the corresponding source and build instructions. Do not relicense third-party code as Keel code. Review the benchmark corpus and rights to redistribute generated submissions before publication.\n"+
    "- Earlier comparison records include tool output and synthetic applications. Verify any additional notice obligations before distributing them. REA is an optional external test utility.\n"+
    "- The portable CLI includes third-party notices inline. Installed dependencies retain their own licenses.\n",
  "scripts/release-lab.mjs":
    "// Keel 0.5 supplemental tools. Save as scripts/release-lab.mjs in the source checkout.\n"+
    "import {snapshot, json, hash, outside} from '../src/files.js';\n"+
    "import {loadSignedAssets} from '../src/proof.js';\n"+
    "import {clientTree, codeExt} from '../src/languages.js';\n"+
    "import {mkdir, readFile, rename, rm, writeFile, lstat, realpath} from 'node:fs/promises';\n"+
    "import {join, resolve} from 'node:path';\n"+
    "import {randomUUID} from 'node:crypto';\n"+
    "import {pathToFileURL} from 'node:url';\n"+
    "\n"+
    "const sensitive=/internal|secret|token|password|credential|private|margin|rebate|contract|commission|costbasis|riskweight/i;\n"+
    "const business=/price|pric[ei]ng|quote|risk|discount|eligib|score|recommend|forecast|rank|premium|fraud|royalt|payout|wholesale|fee|rebate|rateLimit/i;\n"+
    "function walk(root, fn) {\n"+
    "  const stack=[root];\n"+
    "  while(stack.length){\n"+
    "    const node=stack.pop();\n"+
    "    if(!node||typeof node.type!=='string')continue;\n"+
    "    if(fn(node)===false)continue;\n"+
    "    for(const [key,value] of Object.entries(node)){\n"+
    "      if(['loc','tokens','comments','errors'].includes(key))continue;\n"+
    "      if(Array.isArray(value)){for(const item of value)stack.push(item)}\n"+
    "      else if(value?.type)stack.push(value);\n"+
    "    }\n"+
    "  }\n"+
    "}\n"+
    "export function rank(tree,file){\n"+
    "  const rows=[];\n"+
    "  walk(tree,n=>{\n"+
    "    if(!['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','VariableDeclarator','MethodDefinition'].includes(n.type))return;\n"+
    "    const f=n.init||n.value||n;\n"+
    "    if(!['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(f.type))return;\n"+
    "    const name=n.id?.name||n.key?.name||f.id?.name;\n"+
    "    if(!name||name==='constructor')return;\n"+
    "    const returns=new Set(),input=new Set();\n"+
    "    let arithmetic=0,choices=0,opaque=false;\n"+
    "    const parameter=f.params[0]?.type==='Identifier'?f.params[0].name:null;\n"+
    "    function fields(expr){\n"+
    "      if(expr?.type!=='ObjectExpression'){opaque=true;return}\n"+
    "      for(const part of expr.properties){\n"+
    "        const field=part.key?.name??part.key?.value;\n"+
    "        if(part.computed||typeof field!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)){opaque=true;continue}\n"+
    "        returns.add(field);\n"+
    "      }\n"+
    "    }\n"+
    "    if(f.body.type!=='BlockStatement')fields(f.body);\n"+
    "    walk(f.body,x=>{\n"+
    "      if(x!==f.body&&/Function/.test(x.type))return false;\n"+
    "      if(x.type==='BinaryExpression'&&['+','-','*','/','%','**'].includes(x.operator))arithmetic++;\n"+
    "      if(['IfStatement','ConditionalExpression','SwitchCase'].includes(x.type))choices++;\n"+
    "      if(x.type==='ReturnStatement')fields(x.argument);\n"+
    "      if(x.type==='MemberExpression'&&parameter&&x.object.name===parameter&&!x.computed&&x.property.name)input.add(x.property.name);\n"+
    "    });\n"+
    "    const review=[...returns].filter(k=>sensitive.test(k)).sort();\n"+
    "    const reasons=[];\n"+
    "    if(business.test(name))reasons.push('business name');\n"+
    "    if(review.length)reasons.push('internal-looking response');\n"+
    "    if(arithmetic>=2)reasons.push('multiple calculations');\n"+
    "    if(choices>=2)reasons.push('conditional rules');\n"+
    "    if(!reasons.length)return;\n"+
    "    const weight=Number(business.test(name))*3+Number(review.length>0)*5+Math.min(3,arithmetic)+Math.min(3,choices);\n"+
    "    rows.push({file,name,offset:f.start,weight,reasons,observedReads:[...input].sort(),\n"+
    "      observedReturns:[...returns].sort(),review,unknownReturns:opaque||!returns.size,\n"+
    "      action:review.length?'Restrict the response and review server ownership':'Review whether the rule belongs on the server'});\n"+
    "  });\n"+
    "  return rows.filter((r,i)=>rows.findIndex(t=>t.offset===r.offset)===i);\n"+
    "}\n"+
    "export async function inspect(dir){\n"+
    "  const {files}=await snapshot(dir);\n"+
    "  const skipped=[],findings=[];\n"+
    "  let parsed=0;\n"+
    "  for(const [name,{data}] of files){\n"+
    "    if(!codeExt.test(name))continue;\n"+
    "    try{\n"+
    "      if(data.length>4*1024*1024)throw Error();\n"+
    "      const tree=clientTree(new TextDecoder('utf-8',{fatal:true}).decode(data),name);\n"+
    "      for(const row of rank(tree,name))findings.push(row);\n"+
    "      parsed++;\n"+
    "    }catch{skipped.push(name)}\n"+
    "  }\n"+
    "  findings.sort((a,b)=>b.weight-a.weight||a.file.localeCompare(b.file)||a.offset-b.offset);\n"+
    "  return {parsed,skipped,findings,scope:'Heuristic review only. Names and scores never approve migration or publication.'};\n"+
    "}\n"+
    "\n"+
    "function checkedId(id){\n"+
    "  if(typeof id!=='string'||!/^[a-z0-9][a-z0-9._+-]{0,127}$/i.test(id))throw Error('Invalid release ID');\n"+
    "  return id;\n"+
    "}\n"+
    "export function transition(state,action,id,expected){\n"+
    "  if(state.current!==expected)throw Error('Stale current release');\n"+
    "  if(state.current!==null)checkedId(state.current);\n"+
    "  if(state.previous!==null)checkedId(state.previous);\n"+
    "  if(action==='rollback'){\n"+
    "    if(state.previous===null||id!==state.previous)throw Error('No matching rollback target');\n"+
    "  }else if(action!=='promote')throw Error('Expected promote or rollback');\n"+
    "  checkedId(id);\n"+
    "  if(id===state.current)throw Error('Already active');\n"+
    "  return {current:id,previous:state.current};\n"+
    "}\n"+
    "// For single-host deployments. The operator owns the state and immutable releases.\n"+
    "// The private state directory must never be served. Each release has a signed public/ tree.\n"+
    "export async function switchRelease(dir,action,id,expected,trust,health){\n"+
    "  if(typeof health!=='function')throw Error('Health probe required');\n"+
    "  const root=await realpath(dir);\n"+
    "  const pinned=await realpath(trust);\n"+
    "  await outside(root,pinned);\n"+
    "  const stateFile=join(root,'active.json'),lock=join(root,'.switch-lock');\n"+
    "  await mkdir(lock,{mode:0o700});\n"+
    "  const tmp=join(lock,randomUUID());\n"+
    "  try{\n"+
    "    let state={current:null,previous:null};\n"+
    "    try{\n"+
    "      if(!(await lstat(stateFile)).isFile())throw Error('Expected a regular state file');\n"+
    "      state=JSON.parse(await readFile(stateFile,'utf8'));\n"+
    "    }catch(e){if(e.code!=='ENOENT')throw e}\n"+
    "    const next=transition(state,action,id,expected);\n"+
    "    const proof=join(root,'releases',id),assets=join(proof,'public');\n"+
    "    if(await realpath(assets)!==assets)throw Error('Unsafe release path');\n"+
    "    for(const p of ['manifest.json','manifest.sig','COMPLETE']){\n"+
    "      if(!(await lstat(join(proof,p))).isFile())throw Error('Expected a complete signed release');\n"+
    "    }\n"+
    "    const read=await loadSignedAssets(assets,proof,{release:id,trust:pinned});\n"+
    "    if(!read('index.html')?.length||await health(read,id)!==true)throw Error('Health probe failed');\n"+
    "    await writeFile(tmp,json(next),{mode:0o600,flag:'wx',flush:true});\n"+
    "    await rename(tmp,stateFile);\n"+
    "    return next;\n"+
    "  }finally{\n"+
    "    await rm(tmp,{force:true});\n"+
    "    await rm(lock,{recursive:true,force:true});\n"+
    "  }\n"+
    "}\n"+
    "\n"+
    "// The caller supplies a deterministic local operation and an assertion callback.\n"+
    "export async function measure(run,check,{count=100,warmup=10,budgetMs=200}={}){\n"+
    "  if(typeof run!=='function'||typeof check!=='function'||!Number.isSafeInteger(count)||count<1||count>10000||\n"+
    "    !Number.isSafeInteger(warmup)||warmup<0||warmup>1000||!Number.isFinite(budgetMs)||budgetMs<=0)throw Error('Invalid probe settings');\n"+
    "  const times=[];\n"+
    "  for(let i=-warmup;i<count;i++){\n"+
    "    const start=performance.now();\n"+
    "    const value=await run();\n"+
    "    const elapsed=performance.now()-start;\n"+
    "    if(await check(value)!==true)throw Error('Response mismatch');\n"+
    "    if(i>=0)times.push(elapsed);\n"+
    "  }\n"+
    "  times.sort((a,b)=>a-b);\n"+
    "  const p=q=>times[Math.ceil(q*times.length)-1];\n"+
    "  return {count,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1),budgetMs,pass:p(.95)<=budgetMs};\n"+
    "}\n"+
    "export function evaluate(record){\n"+
    "  if(!record||!Array.isArray(record.results)||record.results.length<4)throw Error('Incomplete trial');\n"+
    "  const pairs=new Map();\n"+
    "  for(const r of record.results){\n"+
    "    if(typeof r.model!=='string'||!r.model||!['before','after'].includes(r.arm))throw Error('Invalid arm');\n"+
    "    const pair=pairs.get(r.model)||{};\n"+
    "    if(pair[r.arm])throw Error('Duplicate run');\n"+
    "    pair[r.arm]=r;pairs.set(r.model,pair);\n"+
    "  }\n"+
    "  const summary=[];\n"+
    "  for(const [model,pair] of pairs){\n"+
    "    for(const feature of ['numeral','triangle','quote']){\n"+
    "      const a=pair.before?.[feature],b=pair.after?.[feature];\n"+
    "      if(!a||!b||a.cases!==b.cases||!Number.isSafeInteger(a.cases)||a.cases<1)throw Error('Unpaired cases');\n"+
    "      for(const r of [a,b]){\n"+
    "        if(!Number.isInteger(r.exact)||r.exact<0||r.exact>r.cases||r.invalid!==0)throw Error('Invalid submission or score');\n"+
    "        if(feature==='quote'&&(!Number.isInteger(r.within1pct)||r.within1pct<r.exact||r.within1pct>r.cases))throw Error('Invalid approximation');\n"+
    "      }\n"+
    "      summary.push({model,feature,cases:b.cases,before:a.exact,after:b.exact,\n"+
    "        withinOnePercent:b.within1pct,dropPoints:100*(a.exact-b.exact)/a.cases,\n"+
    "        baselinePerfect:a.exact===a.cases});\n"+
    "    }\n"+
    "  }\n"+
    "  return summary;\n"+
    "}\n"+
    "if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){\n"+
    "  const [command,path]=process.argv.slice(2);\n"+
    "  if(command==='inspect'&&path){\n"+
    "    const result=await inspect(resolve(path));\n"+
    "    console.log(json(result));\n"+
    "    if(!result.parsed||result.skipped.length)process.exitCode=2;\n"+
    "  }else if(command==='evidence'){\n"+
    "    const plan=await readFile('bench/record/plan.json');\n"+
    "    const results=JSON.parse(await readFile('bench/record/results.json','utf8'));\n"+
    "    if(hash(plan)!==results.commitment)throw Error('Plan mismatch');\n"+
    "    console.log(json(evaluate(results)));\n"+
    "  }else throw Error('Use inspect SOURCE_DIR or evidence');\n"+
    "}\n",
  "test/release-lab.test.js":
    "// Save as test/release-lab.test.js\n"+
    "import {test} from 'node:test';\n"+
    "import assert from 'node:assert/strict';\n"+
    "import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';\n"+
    "import {join,resolve} from 'node:path';\n"+
    "import {execFileSync} from 'node:child_process';\n"+
    "import {switchRelease,inspect,evaluate,measure} from '../scripts/release-lab.mjs';\n"+
    "import {components} from '../bench/build.js';\n"+
    "\n"+
    "async function fixture(t){\n"+
    "  await mkdir('.keel',{recursive:true});\n"+
    "  const root=await mkdtemp(resolve('.keel/release-test-'));\n"+
    "  t.after(()=>rm(root,{recursive:true,force:true}));\n"+
    "  return root;\n"+
    "}\n"+
    "test('signed rollout, failed health, rejected stale writer, rollback, altered inventory',async t=>{\n"+
    "  const root=await fixture(t);\n"+
    "  const run=(...args)=>execFileSync(process.execPath,['src/cli.js',...args]);\n"+
    "  const base=join(root,'deploy'),keys=join(root,'keys'),dist=join(root,'dist');\n"+
    "  await mkdir(join(base,'releases'),{recursive:true});\n"+
    "  await mkdir(dist);\n"+
    "  run('keygen',keys);\n"+
    "  for(const id of ['r1','r2']){\n"+
    "    await writeFile(join(dist,'index.html'),'<main>'+id+'</main>');\n"+
    "    run('apply',dist,'--out',join(base,'releases',id),'--key',join(keys,'private.pem'),'--release',id);\n"+
    "  }\n"+
    "  const select=(op,id,expected,health=(read,name)=>read('index.html').toString().includes(name))=>\n"+
    "    switchRelease(base,op,id,expected,join(keys,'public.pem'),health);\n"+
    "  const current=async()=>JSON.parse(await readFile(join(base,'active.json'),'utf8')).current;\n"+
    "  await select('promote','r1',null);\n"+
    "  await assert.rejects(select('promote','r2','r1',()=>false),/probe/);\n"+
    "  assert.equal(await current(),'r1');\n"+
    "  await assert.rejects(select('promote','r2',null),/Stale/);\n"+
    "  await select('promote','r2','r1');\n"+
    "  await select('rollback','r1','r2');\n"+
    "  assert.equal(await current(),'r1');\n"+
    "  await writeFile(join(base,'releases/r2/public/index.html'),'tampered');\n"+
    "  await assert.rejects(select('promote','r2','r1'),/mismatch/);\n"+
    "  assert.equal(await current(),'r1');\n"+
    "});\n"+
    "test('discovery keeps source literals out of the summary',async t=>{\n"+
    "  const dir=await fixture(t);\n"+
    "  await writeFile(join(dir,'pricing.ts'),\"export function quote(x:{units:number}) {return {total:x.units*3,contract:'INTERNAL-SAMPLE'}}\");\n"+
    "  const r=await inspect(dir);\n"+
    "  assert.equal(r.parsed,1);\n"+
    "  assert.deepEqual(r.findings[0].review,['contract']);\n"+
    "  assert.deepEqual(r.findings[0].observedReads,['units']);\n"+
    "  assert.equal(JSON.stringify(r).includes('INTERNAL-SAMPLE'),false);\n"+
    "});\n"+
    "test('three paired runs and a repeatable local adapter timing baseline',async t=>{\n"+
    "  const record=JSON.parse(await readFile('bench/record/results.json','utf8'));\n"+
    "  assert.equal(evaluate(record).length,9);\n"+
    "  const {verify,root}=await components();\n"+
    "  t.after(()=>rm(root,{recursive:true,force:true}));\n"+
    "  const stats=await measure(()=>verify('numeral',{n:42}),answer=>answer.text==='XLII');\n"+
    "  assert.equal(stats.count,100);\n"+
    "  assert.ok(stats.p50<=stats.p95&&stats.p95<=stats.max);\n"+
    "  t.diagnostic(JSON.stringify(stats));\n"+
    "  assert.equal(stats.pass,true);\n"+
    "});\n",
  ".github/workflows/release-evidence.yml":
    "name: Release evidence\n"+
    "on: [push, pull_request]\n"+
    "permissions:\n"+
    "  contents: read\n"+
    "jobs:\n"+
    "  verify:\n"+
    "    runs-on: ubuntu-latest\n"+
    "    timeout-minutes: 18\n"+
    "    env:\n"+
    "      NEXT_TELEMETRY_DISABLED: \"1\"\n"+
    "      NG_CLI_ANALYTICS: \"false\"\n"+
    "    steps:\n"+
    "      - uses: actions/checkout@v4\n"+
    "        with:\n"+
    "          persist-credentials: false\n"+
    "      - uses: actions/setup-node@v4\n"+
    "        with:\n"+
    "          node-version: \"24\"\n"+
    "      - run: npm ci --ignore-scripts\n"+
    "      - run: npm ci --prefix integration --ignore-scripts\n"+
    "      - run: npm audit --omit=dev --audit-level=high\n"+
    "      - run: npm audit --prefix integration --audit-level=high\n"+
    "      - run: python3 -B python/test_keel_wsgi.py\n"+
    "      - run: npm test\n"+
    "      - run: npm run trial:replay\n"+
    "      - run: node bench/study.js replay\n"+
    "      - run: node scripts/release-lab.mjs evidence\n"+
    "      - run: npm run bundle && node scripts/check-portable.js\n"+
    "      - run: node_modules/.bin/playwright-core install --with-deps chromium\n"+
    "      - name: Build, migrate and exercise framework clients\n"+
    "        run: |\n"+
    "          export CHROMIUM_PATH=\"$(node -p \"require('playwright-core').chromium.executablePath()\")\"\n"+
    "          node integration/frameworks.mjs\n"+
    "          npm run test:migration\n"+
    "          npm run test:migration -- --estimate\n",
  "python/keel_wsgi.py":
    "\"\"\"WSGI adapter for trusted Python implementations of a Keel migration contract.\"\"\"\n"+
    "import json\n"+
    "import math\n"+
    "import re\n"+
    "from urllib.parse import urlsplit\n"+
    "from pathlib import Path\n"+
    "\n"+
    "\n"+
    "def scalar(value):\n"+
    "    if value is None or isinstance(value, (str, bool)):\n"+
    "        return True\n"+
    "    if type(value) is int:\n"+
    "        return abs(value) <= 9007199254740991\n"+
    "    return type(value) is float and math.isfinite(value)\n"+
    "\n"+
    "\n"+
    "def unique(pairs):\n"+
    "    result = dict(pairs)\n"+
    "    if len(result) != len(pairs):\n"+
    "        raise ValueError('Duplicate key')\n"+
    "    return result\n"+
    "\n"+
    "\n"+
    "def create_app(manifest, origin, handlers, authenticate, authorize, consume, limit=16384):\n"+
    "    \"\"\"Callbacks are synchronous. Run behind trusted TLS, Host checks and timeouts.\"\"\"\n"+
    "    u = urlsplit(origin)\n"+
    "    if (u.scheme != 'https' or not u.hostname or u.username is not None\n"+
    "            or origin != 'https://' + u.netloc or not 1 <= limit <= 1048576):\n"+
    "        raise ValueError('Expected a fixed HTTPS origin and bounded request size')\n"+
    "    spec = json.loads(Path(manifest).read_text(encoding='utf8'), object_pairs_hook=unique)\n"+
    "    if spec.get('schema') != 'keel-migration/v1' or not spec.get('operations'):\n"+
    "        raise ValueError('Expected migration.json')\n"+
    "    routes = {}\n"+
    "    for item in spec['operations']:\n"+
    "        path = item['route']\n"+
    "        if (not re.fullmatch('/api/[a-z0-9_-]+(?:/[a-z0-9_-]+)*', path)\n"+
    "                or path in routes or not callable(handlers.get(path))\n"+
    "                or item['auth'] not in ('session', 'bearer')):\n"+
    "            raise ValueError('Check operation bindings')\n"+
    "        for field in ('inputFields', 'outputFields'):\n"+
    "            keys = item[field]\n"+
    "            if (not isinstance(keys, list) or not keys or len(set(keys)) != len(keys)\n"+
    "                    or not all(re.fullmatch('[A-Za-z][A-Za-z0-9_]{0,63}', k) for k in keys)):\n"+
    "                raise ValueError('Invalid contract')\n"+
    "        if 'tenantField' in item and item['tenantField'] not in item['inputFields']:\n"+
    "            raise ValueError('Invalid tenant binding')\n"+
    "        routes[path] = (item, handlers[path])\n"+
    "    if not all(map(callable, (authenticate, authorize, consume))):\n"+
    "        raise ValueError('Missing access policy')\n"+
    "\n"+
    "    def app(env, start_response):\n"+
    "        def send(status, encoded=b'{\"error\":\"Request refused\"}'):\n"+
    "            start_response(status, [('Content-Type', 'application/json'),\n"+
    "                                    ('Cache-Control', 'private, no-store'),\n"+
    "                                    ('X-Content-Type-Options', 'nosniff'),\n"+
    "                                    ('Content-Length', str(len(encoded)))])\n"+
    "            return [encoded]\n"+
    "\n"+
    "        path = env.get('PATH_INFO', '')\n"+
    "        if path not in routes:\n"+
    "            return send('404 Not Found')\n"+
    "        op, execute = routes[path]\n"+
    "        if env.get('REQUEST_METHOD') != 'POST':\n"+
    "            return send('405 Method Not Allowed')\n"+
    "        if env.get('HTTP_ORIGIN') != origin:\n"+
    "            return send('403 Forbidden')\n"+
    "        if (env.get('HTTP_CONTENT_ENCODING') or\n"+
    "                env.get('CONTENT_TYPE', '').split(';')[0].strip().lower() != 'application/json'):\n"+
    "            return send('415 Unsupported Media Type')\n"+
    "        size = env.get('CONTENT_LENGTH', '')\n"+
    "        if not re.fullmatch('[0-9]{1,10}', size) or env.get('HTTP_TRANSFER_ENCODING'):\n"+
    "            return send('411 Length Required')\n"+
    "        if int(size) > limit:\n"+
    "            return send('413 Payload Too Large')\n"+
    "        if op['auth'] == 'bearer' and not re.fullmatch(\n"+
    "                r'Bearer [^\\s]+', env.get('HTTP_AUTHORIZATION', ''), re.I):\n"+
    "            return send('401 Unauthorized')\n"+
    "        try:\n"+
    "            actor = authenticate(env, path, op['auth'])\n"+
    "            if not actor or not isinstance(actor.get('id'), str) or not actor['id'].strip():\n"+
    "                return send('401 Unauthorized')\n"+
    "            if consume(actor, path) is not True:\n"+
    "                return send('429 Too Many Requests')\n"+
    "            try:\n"+
    "                raw = env['wsgi.input'].read(int(size))\n"+
    "                if len(raw) != int(size):\n"+
    "                    raise ValueError()\n"+
    "                data = json.loads(raw.decode('utf-8'), object_pairs_hook=unique)\n"+
    "                if (not isinstance(data, dict) or set(data) != set(op['inputFields'])\n"+
    "                        or not all(map(scalar, data.values()))):\n"+
    "                    raise ValueError()\n"+
    "            except (ValueError, RecursionError):\n"+
    "                return send('400 Bad Request')\n"+
    "            tenant = op.get('tenantField')\n"+
    "            if tenant and (not isinstance(actor.get('tenant'), str)\n"+
    "                           or not actor['tenant'] or actor['tenant'] != data[tenant]):\n"+
    "                return send('403 Forbidden')\n"+
    "            if authorize(actor, data.copy(), path) is not True:\n"+
    "                return send('403 Forbidden')\n"+
    "            result = execute(actor, data)\n"+
    "            output = {k: result[k] for k in op['outputFields']}\n"+
    "            if not all(map(scalar, output.values())):\n"+
    "                raise ValueError()\n"+
    "            encoded = json.dumps(output, allow_nan=False, separators=(',', ':')).encode('utf-8')\n"+
    "        except Exception:\n"+
    "            return send('503 Service Unavailable')\n"+
    "        return send('200 OK', encoded)\n"+
    "    return app\n",
  "python/test_keel_wsgi.py":
    "from keel_wsgi import create_app\n"+
    "from io import BytesIO\n"+
    "from pathlib import Path\n"+
    "from tempfile import TemporaryDirectory\n"+
    "import json\n"+
    "import unittest\n"+
    "\n"+
    "\n"+
    "class Tests(unittest.TestCase):\n"+
    "    def test_policy(self):\n"+
    "        with TemporaryDirectory() as root:\n"+
    "            path = '/api/fee'\n"+
    "            origin = 'https://shop.example'\n"+
    "            op = dict(route=path, inputFields=['units', 'account'], outputFields=['fee'],\n"+
    "                      tenantField='account', auth='bearer')\n"+
    "            manifest = Path(root) / 'migration.json'\n"+
    "            manifest.write_text(json.dumps({'schema': 'keel-migration/v1', 'operations': [op]}))\n"+
    "            calls = []\n"+
    "            def execute(actor, data):\n"+
    "                calls.append(1)\n"+
    "                return {'fee': data['units'] * 3, 'internal': 19}\n"+
    "            def request(body=b'{\"units\":2,\"account\":\"north\"}', quota=True, **kwargs):\n"+
    "                app = create_app(manifest, origin, {path: execute},\n"+
    "                                 lambda env, *_: {'id': 'a', 'tenant': 'north'}\n"+
    "                                 if env.get('HTTP_AUTHORIZATION') == 'Bearer fixture' else None,\n"+
    "                                 lambda actor, data, route: type(data['units']) is int and 0 < data['units'] <= 10,\n"+
    "                                 lambda *_: quota)\n"+
    "                env = {'PATH_INFO': path, 'HTTP_ORIGIN': origin, 'CONTENT_TYPE': 'application/json',\n"+
    "                       'CONTENT_LENGTH': str(len(body)), 'HTTP_AUTHORIZATION': 'Bearer fixture',\n"+
    "                       'wsgi.input': BytesIO(body), 'REQUEST_METHOD': 'POST'}\n"+
    "                env.update(kwargs)\n"+
    "                codes = []\n"+
    "                result = app(env, lambda status, headers: codes.append(int(status.split()[0])))\n"+
    "                return codes[0], json.loads(result[0])\n"+
    "            self.assertEqual(request(), (200, {'fee': 6}))\n"+
    "            self.assertEqual(request(HTTP_AUTHORIZATION='Bearer wrong')[0], 401)\n"+
    "            self.assertEqual(request(HTTP_ORIGIN='https://other.example')[0], 403)\n"+
    "            self.assertEqual(request(CONTENT_LENGTH='999999')[0], 413)\n"+
    "            self.assertEqual(request(quota=False)[0], 429)\n"+
    "            self.assertEqual(request(b'{\"units\":2,\"account\":\"south\"}')[0], 403)\n"+
    "            self.assertEqual(request(b'{\"units\":1,\"units\":2,\"account\":\"north\"}')[0], 400)\n"+
    "            self.assertEqual(request(b'{\"units\":2,\"account\":\"north\",\"extra\":3}')[0], 400)\n"+
    "            self.assertEqual(request(b'{\"units\":99,\"account\":\"north\"}')[0], 403)\n"+
    "            self.assertEqual(len(calls), 1)\n"+
    "\n"+
    "\n"+
    "if __name__ == '__main__':\n"+
    "    unittest.main()\n"
};
for(const [rel,body] of Object.entries(patches)){
  const dest=join(stage,rel);
  if(fs.existsSync(dest))assert.equal(read(dest).trim(),body.trim(),'Existing content differs in '+rel);
  else write(rel,body.trim()+'\n');
}
write('README-legacy.md',read(join(stage,'README.md')));
write('README.md',"# Keel 0.5 release candidate\n"+
    "\n"+
    "Keel examines local releases and moves selected calculations behind a server boundary. Use Node 24. The repository includes development fixtures, third-party benchmark inputs and private build tooling. Never upload this entire directory as a website.\n"+
    "\n"+
    "## Start with the portable CLI\n"+
    "\n"+
    "    node keel.cjs discover examples/store/site\n"+
    "    node keel.cjs migrate examples/store --out ../keel-split\n"+
    "    node keel.cjs apply ./dist --policy ../keel-split/keel.policy.json --out ../keel-release\n"+
    "\n"+
    "Choose a new output path per run. Apply is for the rebuilt browser assets. Configure the migration contract, mount the generated routes, supply your access policy, build the client, run regression tests and publish only the resulting public directory. The source checkout uses node src/cli.js. Run npm run bundle to rebuild the standalone CLI. The longer 0.4 guide documents the original JavaScript workflow.\n"+
    "\n"+
    "## New capabilities and limits\n"+
    "\n"+
    "- The scanner in scripts/release-lab.mjs ranks potentially valuable functions and flags internal-looking response fields. Run node scripts/release-lab.mjs inspect examples/store/site. It uses syntax and names, cannot establish business value, and never approves an operation. Review skipped files. A nonzero exit can indicate incomplete coverage.\n"+
    "- Eligible TypeScript operation files require erasable syntax supported by Node. The client parser recognizes common React, Next, Angular and single-script Vue call sites. Framework builds, decorators, import aliases, runtime providers, dynamic calls, rendering on the server, service workers and offline behavior all need integration testing. Keep Node TypeScript modules outside node_modules. No universal framework conversion is claimed.\n"+
    "- The Python WSGI adapter in python/keel_wsgi.py loads the approved migration contract. Supply native Python implementation callbacks, a fixed HTTPS origin and trusted authentication, authorization and quotas. It does not translate JavaScript to Python. Use a production server behind TLS and request limits. The adapter expects a Content-Length and flat JSON fields.\n"+
    "- The switchRelease API in scripts/release-lab.mjs verifies signed assets, calls a required health probe and replaces a private active.json on the same filesystem. It supports one known previous release. The host must reverify the selected release before serving it. This single-host pointer does not deploy backend code, coordinate a cluster or undo a database migration. Keep the private state directory and its release subdirectories operator-owned. After an interrupted switch inspect any remaining lock before manual recovery.\n"+
    "- The measure API reports elapsed times against a caller-selected p95 budget. The test budget of 200 ms is a local regression threshold for one in-process routine, not a production latency guarantee.\n"+
    "\n"+
    "## Reproducible evidence\n"+
    "\n"+
    "    npm ci --ignore-scripts\n"+
    "    npm ci --prefix integration --ignore-scripts\n"+
    "    npm test\n"+
    "    python3 -B python/test_keel_wsgi.py\n"+
    "    node bench/study.js replay\n"+
    "    node scripts/release-lab.mjs evidence\n"+
    "    node integration/frameworks.mjs\n"+
    "\n"+
    "Set CHROMIUM_PATH for browser tests if Chromium is outside /usr/bin/chromium. Use npm run test:migration for the store. The replay checks submitted code on known prior cases. For a fresh trial run node bench/study.js prepare MODEL_ID_A MODEL_ID_B, assign exactly one packet directory to each new participant, and collect answer.js.txt in each assigned directory. Keep the answer key private. Review submissions, use an isolated runner and invoke node bench/study.js score TRIAL_DIR. The tool never calls a model provider itself.\n"+
    "\n"+
    "Three models each attempted both conditions, with one separate session per condition, eight examples per task and 96 unseen cases per task. Each got 96 original results right for all three tasks.\n"+
    "\n"+
    "| Model | Roman after | Triangle after | Quote after | Quote within 1% after |\n"+
    "| --- | ---: | ---: | ---: | ---: |\n"+
    "| GPT-6.3 Astra | 96 | 72 | 0 | 43 |\n"+
    "| GPT-6.1 Terra | 96 | 84 | 0 | 3 |\n"+
    "| GPT-6.2 Sol | 96 | 72 | 0 | 40 |\n"+
    "\n"+
    "These are component results for IT-Tools, Omatsuri and the synthetic Paperfield store. The AI sessions were separated by instructions on a shared filesystem. One unavailable GPT-5.5 pair was replaced with GPT-6.3 Astra before scoring. The study measures exact outputs and includes approximate pricing. It does not measure full-site copy resistance. Keep required itemization available. The earlier itemized store was much more predictable.\n"+
    "\n"+
    "## Publication checklist\n"+
    "\n"+
    "Confirm ownership, licenses and all upstream notices. Verify the private reporting channel in SECURITY.md. Exercise upgrade and rollback on a disposable host with the actual access policy. Review the archive inventory manually. Obtain an independent security review and record unresolved findings. Never commit keys, build directories, private customer information or live release credentials. No publishing step is automated.\n",true);
const cliText=read(join(stage,'src/cli.js'));
write('src/cli.js',cliText.replace('Keel 0.4 ·','Keel 0.5 ·'),true);
fs.chmodSync(join(stage,'src/cli.js'),0o755);
const pkg=getJson(join(stage,'package.json'));
Object.assign(pkg.scripts,{'test:frameworks':'node integration/frameworks.mjs','test:python':'python3 -B python/test_keel_wsgi.py','study:replay':'node bench/study.js replay','review:source':'node scripts/release-lab.mjs inspect'});
write('package.json',format(pkg),true);
write('.gitattributes',read(join(stage,'.gitattributes'))+'\nbench/record/** -text\nbench/inputs/** -text\n',true);
const cli=join(stage,'.keel/portable/keel.cjs');
run(stage,'npm','ci','--ignore-scripts','--no-fund','--no-audit');
run(stage,'npm','run','bundle');
write('keel.cjs',fs.readFileSync(cli));
fs.chmodSync(join(stage,'keel.cjs'),0o755);
const sourceList=[...tracked,...Object.keys(patches),'README-legacy.md','keel.cjs'];
const list=[...new Set(sourceList)].sort();
fs.writeFileSync(join(root,'inventory.json'),format(list.map(file=>({file,sha256:sha(join(stage,file))}))));
run(root,'python3','-c',[
'import json,zipfile,pathlib',
'files=json.loads(pathlib.Path("inventory.json").read_text())',
'with zipfile.ZipFile("testing.zip","x",zipfile.ZIP_DEFLATED) as z:',
'    for item in files:',
'        name=item["file"]',
'        z.write("stage/"+name,"keel/"+name)',
'with zipfile.ZipFile("testing.zip") as z:',
'    if z.testzip() is not None: raise ValueError("broken archive")',
'    z.extractall("unpacked")'].join('\n'));
for(const file of list)assert.equal(sha(join(stage,file)),sha(join(test,file)));
const node=(...args)=>run(test,process.execPath,...args);
node('scripts/check-portable.js','./keel.cjs');
run(test,'npm','ci','--ignore-scripts','--no-fund','--no-audit');
run(test,'npm','ci','--prefix','integration','--ignore-scripts','--no-fund','--no-audit');
run(test,'npm','audit','--audit-level=high');
run(test,'npm','audit','--prefix','integration','--audit-level=high');
run(test,'npm','test');
run(test,'npm','run','test:python');
run(test,'npm','run','trial:replay');
run(test,'npm','run','study:replay');
node('scripts/release-lab.mjs','evidence');
node('scripts/release-lab.mjs','inspect','examples/store/site');
run(test,'npm','run','bundle');
assert.equal(sha(join(test,'keel.cjs')),sha(join(test,'.keel/portable/keel.cjs')));
run(test,'npm','run','test:redis');
run(test,'npm','run','test:frameworks');
run(test,'npm','run','test:browser');
run(test,'npm','run','test:migration');
run(test,'npm','run','test:migration','--','--estimate');
run(test,'npm','install','--prefix','.keel/tools','--ignore-scripts','--no-audit','--no-fund','--save-exact','rea-agents@7.1.0');
for(const script of ['benchmark:rea','benchmark:store','benchmark:migration'])run(test,'npm','run',script);
const lab=path.resolve(source,'../../work/v5');
const it=join(lab,'upstream/it-tools-d505845f918e946ec300af7b36efc107e2f66e9e');
const om=join(lab,'upstream/omatsuri-3bd0cb3de4e3f121cd5fa3a35bcf772fdde8a033');
const live=join(root,'adapted');
node('integration/stage-upstream.mjs',it,om,live);
run(join(live,'it'),'node_modules/.bin/vite','build');
run(join(live,'om'),'env','NODE_ENV=production','node_modules/.bin/webpack','--mode','production','--devtool','hidden-source-map');
for(const app of ['it','om'])node('keel.cjs','apply',join(live,app,'dist'),'--out',join(live,app+'-clean'));
node('integration/browser.mjs',join(it,'dist'),join(om,'dist'),live);
const zip='keel-0.5.0-rc.zip';
for(const file of list)assert.equal(sha(join(stage,file)),sha(join(test,file)),'Modified release file '+file);
fs.renameSync(join(root,'testing.zip'),join(root,zip));
fs.writeFileSync(join(root,zip+'.sha256'),sha(join(root,zip))+'  '+zip+'\n',{flag:'wx'});
console.log('Ready for private review',join(root,zip));
console.log('No changes published. Review licenses, reporting channel and independent audit before public release.');
```
