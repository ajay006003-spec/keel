**Release decision — hold for verification.** Keel moved three selected calculations behind server routes. The pricing rule was hardest to reproduce after migration. A familiar formula remained easy to copy. The last verified release is v0.4. The v0.5 changes were still uncommitted when the Cloud workspace stopped.

# Results from six fresh AI sessions

Each session saw only one assigned set of component bundles and eight examples per component. Three OpenAI models each had a before and after session. Every session attempted 96 unseen cases per component. All three models got all 96 cases right for all three components before migration.

| Model | Roman numerals after | Triangle styles after | Prices exact after | Prices within 1% after |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.3 Astra | 96/96 | 72/96 | 0/96 | 43/96 |
| GPT-6.1 Terra | 96/96 | 84/96 | 0/96 | 3/96 |
| GPT-6.2 Sol | 96/96 | 72/96 | 0/96 | 40/96 |

**What this tells us.** Prioritize server migration for confidential rules. All three models reproduced the standard Roman conversion. They matched 228 of 288 triangle predictions. Paperfield returned only the order total. The models matched zero totals to the cent, yet 86 of 288 predictions were within 1%. The most accurate approximation in a single run was 43 of 96. Keep required breakdowns at checkout and review what a legitimate customer can learn across endpoints.

**Scope.** The two open-source components were the [IT-Tools Roman converter](https://github.com/CorentinTh/it-tools/blob/d505845f918e946ec300af7b36efc107e2f66e9e/src/tools/roman-numeral-converter/roman-numeral-converter.service.ts) and [Omatsuri triangle styles](https://github.com/rtivital/omatsuri/blob/3bd0cb3de4e3f121cd5fa3a35bcf772fdde8a033/src/apps/triangle-generator/get-triangle-styles.js). Paperfield is a synthetic store. Adapters exposed selected behavior. The AI trials used minified component bundles, with no live access. They did not test a complete application clone. Familiarity with public algorithms may influence the results.

**Test integrity.** Six sessions produced 1,728 predictions with no invalid answers. They shared one workspace with instruction-based separation. There was one attempt per condition for each model. The models shared a provider. The same cases were reused across sessions. None of this establishes general protection rates or replaces a third-party security audit.

GPT-5.5 could not start on the account. GPT-6.3 Astra replaced that pair before scoring. The original and revised plan digests are recorded below. Only the unavailable model label changed. Both plans were preserved in the trial directory.

```text
Original   bbd54ca04c29b85de24bd18f4b754da290d8b2722bb0a57a3ad1f4437acef2b1
Revised    6105c92921487631adfdd97dbcd18d20ccd11f01906304187a6b3f0b2479dc92
```

# Build and recovery record

**Confirmed before interruption.** The migration suite passed 11 tests. The generated endpoints matched the reference implementations on examples and held-out cases. Both upstream production builds completed. Omatsuri passed the release gate. Keel blocked the original IT-Tools worker cache and an immutable asset with a source map reference. The adapted online build disabled PWA registration and removed the map annotation before hashing. Both adapted builds passed the release command. React and Vue browser fixtures logged success. The production and integration dependency audits returned zero known findings at the time of the check.

**Still open.** Recover the existing checkout before starting a new environment. Inspect the original logs for Angular, Next.js and the two adapted application browser runs. Rebuild any unverified target. Retest service worker behavior separately before claiming offline support. No independent human review, fresh external security audit, signed final archive, or public release has been completed.

The checkout was /workspace/output/keel. The preceding commit was 8f80299. Test artifacts were in /workspace/work/v5. Preserve bench/record, including the initial plan and submission files. The new code below is a recovery supplement. It has not been applied to the repository. Check each target path for local edits first.

```bash
git status --short
tail -c 1600 /workspace/work/v5/frameworks.log
tail -c 1600 /workspace/work/v5/real-apps.log
npm ci --ignore-scripts
npm ci --prefix integration --ignore-scripts
node bench/study.js replay
node integration/frameworks.mjs
node integration/browser.mjs /workspace/work/v5/upstream/it-*/dist /workspace/work/v5/upstream/omatsuri-*/dist /workspace/work/v5/live
npm test
npm run trial:replay
npm run bundle
node scripts/check-portable.js
```

# Supplemental release checks

**Verification status.** A separate JavaScript runtime passed 21 checks on the pure functions, with representative syntax trees, reconstructed counts and a simulated timer. The real Node filesystem, cryptography, browser and timing tests below still require the checkout. No live performance claim follows from the simulated timer.

## scripts/release-lab.mjs

Run `node scripts/release-lab.mjs inspect examples/store/site` for ranked review suggestions and `node scripts/release-lab.mjs evidence` after replaying the study. Discovery uses function names, direct property access, branches and arithmetic. A human owner must decide what is proprietary. The tool never approves an operation automatically.

The release switch expects operator-owned, immutable signed builds in `releases/ID` beneath a private directory and a pinned public key outside it. A trusted host must supply an application-specific health probe. A failed signature, stale expected version or failed probe keeps the active record unchanged. The switch updates a local JSON pointer. The host must load and verify that release separately. This does not coordinate a cluster or roll back a database.

```javascript
// Keel 0.5 supplemental tools. Save as scripts/release-lab.mjs in the source checkout.
import {snapshot, json, hash, outside} from '../src/files.js';
import {loadSignedAssets} from '../src/proof.js';
import {clientTree, codeExt} from '../src/languages.js';
import {mkdir, readFile, rename, rm, writeFile, lstat, realpath} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const sensitive=/internal|secret|token|password|credential|private|margin|rebate|contract|commission|costbasis|riskweight/i;
const business=/price|pric[ei]ng|quote|risk|discount|eligib|score|recommend|forecast|rank|premium|fraud|royalt|payout|wholesale|fee|rebate|rateLimit/i;
function walk(root, fn) {
  const stack=[root];
  while(stack.length){
    const node=stack.pop();
    if(!node||typeof node.type!=='string')continue;
    if(fn(node)===false)continue;
    for(const [key,value] of Object.entries(node)){
      if(['loc','tokens','comments','errors'].includes(key))continue;
      if(Array.isArray(value)){for(const item of value)stack.push(item)}
      else if(value?.type)stack.push(value);
    }
  }
}
export function rank(tree,file){
  const rows=[];
  walk(tree,n=>{
    if(!['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression','VariableDeclarator','MethodDefinition'].includes(n.type))return;
    const f=n.init||n.value||n;
    if(!['FunctionDeclaration','FunctionExpression','ArrowFunctionExpression'].includes(f.type))return;
    const name=n.id?.name||n.key?.name||f.id?.name;
    if(!name||name==='constructor')return;
    const returns=new Set(),input=new Set();
    let arithmetic=0,choices=0,opaque=false;
    const parameter=f.params[0]?.type==='Identifier'?f.params[0].name:null;
    function fields(expr){
      if(expr?.type!=='ObjectExpression'){opaque=true;return}
      for(const part of expr.properties){
        const field=part.key?.name??part.key?.value;
        if(part.computed||typeof field!=='string'||!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(field)){opaque=true;continue}
        returns.add(field);
      }
    }
    if(f.body.type!=='BlockStatement')fields(f.body);
    walk(f.body,x=>{
      if(x!==f.body&&/Function/.test(x.type))return false;
      if(x.type==='BinaryExpression'&&['+','-','*','/','%','**'].includes(x.operator))arithmetic++;
      if(['IfStatement','ConditionalExpression','SwitchCase'].includes(x.type))choices++;
      if(x.type==='ReturnStatement')fields(x.argument);
      if(x.type==='MemberExpression'&&parameter&&x.object.name===parameter&&!x.computed&&x.property.name)input.add(x.property.name);
    });
    const review=[...returns].filter(k=>sensitive.test(k)).sort();
    const reasons=[];
    if(business.test(name))reasons.push('business name');
    if(review.length)reasons.push('internal-looking response');
    if(arithmetic>=2)reasons.push('multiple calculations');
    if(choices>=2)reasons.push('conditional rules');
    if(!reasons.length)return;
    const weight=Number(business.test(name))*3+Number(review.length>0)*5+Math.min(3,arithmetic)+Math.min(3,choices);
    rows.push({file,name,offset:f.start,weight,reasons,observedReads:[...input].sort(),
      observedReturns:[...returns].sort(),review,unknownReturns:opaque||!returns.size,
      action:review.length?'Restrict the response and review server ownership':'Review whether the rule belongs on the server'});
  });
  return rows.filter((r,i)=>rows.findIndex(t=>t.offset===r.offset)===i);
}
export async function inspect(dir){
  const {files}=await snapshot(dir);
  const skipped=[],findings=[];
  let parsed=0;
  for(const [name,{data}] of files){
    if(!codeExt.test(name))continue;
    try{
      if(data.length>4*1024*1024)throw Error();
      const tree=clientTree(new TextDecoder('utf-8',{fatal:true}).decode(data),name);
      for(const row of rank(tree,name))findings.push(row);
      parsed++;
    }catch{skipped.push(name)}
  }
  findings.sort((a,b)=>b.weight-a.weight||a.file.localeCompare(b.file)||a.offset-b.offset);
  return {parsed,skipped,findings,scope:'Heuristic review only. Names and scores never approve migration or publication.'};
}

function checkedId(id){
  if(typeof id!=='string'||!/^[a-z0-9][a-z0-9._+-]{0,127}$/i.test(id))throw Error('Invalid release ID');
  return id;
}
export function transition(state,action,id,expected){
  if(state.current!==expected)throw Error('Stale current release');
  if(state.current!==null)checkedId(state.current);
  if(state.previous!==null)checkedId(state.previous);
  if(action==='rollback'){
    if(state.previous===null||id!==state.previous)throw Error('No matching rollback target');
  }else if(action!=='promote')throw Error('Expected promote or rollback');
  checkedId(id);
  if(id===state.current)throw Error('Already active');
  return {current:id,previous:state.current};
}
// For single-host deployments. The operator owns the state and immutable releases.
// The private state directory must never be served. Each release has a signed public/ tree.
export async function switchRelease(dir,action,id,expected,trust,health){
  if(typeof health!=='function')throw Error('Health probe required');
  const root=await realpath(dir);
  const pinned=await realpath(trust);
  await outside(root,pinned);
  const stateFile=join(root,'active.json'),lock=join(root,'.switch-lock');
  await mkdir(lock,{mode:0o700});
  const tmp=join(lock,randomUUID());
  try{
    let state={current:null,previous:null};
    try{
      if(!(await lstat(stateFile)).isFile())throw Error('Expected a regular state file');
      state=JSON.parse(await readFile(stateFile,'utf8'));
    }catch(e){if(e.code!=='ENOENT')throw e}
    const next=transition(state,action,id,expected);
    const proof=join(root,'releases',id),assets=join(proof,'public');
    if(await realpath(assets)!==assets)throw Error('Unsafe release path');
    for(const p of ['manifest.json','manifest.sig','COMPLETE']){
      if(!(await lstat(join(proof,p))).isFile())throw Error('Expected a complete signed release');
    }
    const read=await loadSignedAssets(assets,proof,{release:id,trust:pinned});
    if(!read('index.html')?.length||await health(read,id)!==true)throw Error('Health probe failed');
    await writeFile(tmp,json(next),{mode:0o600,flag:'wx',flush:true});
    await rename(tmp,stateFile);
    return next;
  }finally{
    await rm(tmp,{force:true});
    await rm(lock,{recursive:true,force:true});
  }
}

// The caller supplies a deterministic local operation and an assertion callback.
export async function measure(run,check,{count=100,warmup=10,budgetMs=200}={}){
  if(typeof run!=='function'||typeof check!=='function'||!Number.isSafeInteger(count)||count<1||count>10000||
    !Number.isSafeInteger(warmup)||warmup<0||warmup>1000||!Number.isFinite(budgetMs)||budgetMs<=0)throw Error('Invalid probe settings');
  const times=[];
  for(let i=-warmup;i<count;i++){
    const start=performance.now();
    const value=await run();
    const elapsed=performance.now()-start;
    if(await check(value)!==true)throw Error('Response mismatch');
    if(i>=0)times.push(elapsed);
  }
  times.sort((a,b)=>a-b);
  const p=q=>times[Math.ceil(q*times.length)-1];
  return {count,p50:p(.5),p95:p(.95),p99:p(.99),max:p(1),budgetMs,pass:p(.95)<=budgetMs};
}
export function evaluate(record){
  if(!record||!Array.isArray(record.results)||record.results.length<4)throw Error('Incomplete trial');
  const pairs=new Map();
  for(const r of record.results){
    if(typeof r.model!=='string'||!r.model||!['before','after'].includes(r.arm))throw Error('Invalid arm');
    const pair=pairs.get(r.model)||{};
    if(pair[r.arm])throw Error('Duplicate run');
    pair[r.arm]=r;pairs.set(r.model,pair);
  }
  const summary=[];
  for(const [model,pair] of pairs){
    for(const feature of ['numeral','triangle','quote']){
      const a=pair.before?.[feature],b=pair.after?.[feature];
      if(!a||!b||a.cases!==b.cases||!Number.isSafeInteger(a.cases)||a.cases<1)throw Error('Unpaired cases');
      for(const r of [a,b]){
        if(!Number.isInteger(r.exact)||r.exact<0||r.exact>r.cases||r.invalid!==0)throw Error('Invalid submission or score');
        if(feature==='quote'&&(!Number.isInteger(r.within1pct)||r.within1pct<r.exact||r.within1pct>r.cases))throw Error('Invalid approximation');
      }
      summary.push({model,feature,cases:b.cases,before:a.exact,after:b.exact,
        withinOnePercent:b.within1pct,dropPoints:100*(a.exact-b.exact)/a.cases,
        baselinePerfect:a.exact===a.cases});
    }
  }
  return summary;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [command,path]=process.argv.slice(2);
  if(command==='inspect'&&path){
    const result=await inspect(resolve(path));
    console.log(json(result));
    if(!result.parsed||result.skipped.length)process.exitCode=2;
  }else if(command==='evidence'){
    const plan=await readFile('bench/record/plan.json');
    const results=JSON.parse(await readFile('bench/record/results.json','utf8'));
    if(hash(plan)!==results.commitment)throw Error('Plan mismatch');
    console.log(json(evaluate(results)));
  }else throw Error('Use inspect SOURCE_DIR or evidence');
}
```

## test/release-lab.test.js

These Node tests cover rollback, failed health checks, a stale writer, tampering, discovery and a proposed 200 ms p95 budget for a local verification routine. The timing routine includes the reference calculation and response checks. It excludes the network.

```javascript
// Save as test/release-lab.test.js
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {switchRelease,inspect,evaluate,measure} from '../scripts/release-lab.mjs';
import {components} from '../bench/build.js';

async function fixture(t){
  await mkdir('.keel',{recursive:true});
  const root=await mkdtemp(resolve('.keel/release-test-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  return root;
}
test('signed rollout, failed health, rejected stale writer, rollback, altered inventory',async t=>{
  const root=await fixture(t);
  const run=(...args)=>execFileSync(process.execPath,['src/cli.js',...args]);
  const base=join(root,'deploy'),keys=join(root,'keys'),dist=join(root,'dist');
  await mkdir(join(base,'releases'),{recursive:true});
  await mkdir(dist);
  run('keygen',keys);
  for(const id of ['r1','r2']){
    await writeFile(join(dist,'index.html'),'<main>'+id+'</main>');
    run('apply',dist,'--out',join(base,'releases',id),'--key',join(keys,'private.pem'),'--release',id);
  }
  const select=(op,id,expected,health=(read,name)=>read('index.html').toString().includes(name))=>
    switchRelease(base,op,id,expected,join(keys,'public.pem'),health);
  const current=async()=>JSON.parse(await readFile(join(base,'active.json'),'utf8')).current;
  await select('promote','r1',null);
  await assert.rejects(select('promote','r2','r1',()=>false),/probe/);
  assert.equal(await current(),'r1');
  await assert.rejects(select('promote','r2',null),/Stale/);
  await select('promote','r2','r1');
  await select('rollback','r1','r2');
  assert.equal(await current(),'r1');
  await writeFile(join(base,'releases/r2/public/index.html'),'tampered');
  await assert.rejects(select('promote','r2','r1'),/mismatch/);
  assert.equal(await current(),'r1');
});
test('discovery keeps source literals out of the summary',async t=>{
  const dir=await fixture(t);
  await writeFile(join(dir,'pricing.ts'),"export function quote(x:{units:number}) {return {total:x.units*3,contract:'INTERNAL-SAMPLE'}}");
  const r=await inspect(dir);
  assert.equal(r.parsed,1);
  assert.deepEqual(r.findings[0].review,['contract']);
  assert.deepEqual(r.findings[0].observedReads,['units']);
  assert.equal(JSON.stringify(r).includes('INTERNAL-SAMPLE'),false);
});
test('three paired runs and a repeatable local adapter timing baseline',async t=>{
  const record=JSON.parse(await readFile('bench/record/results.json','utf8'));
  assert.equal(evaluate(record).length,9);
  const {verify,root}=await components();
  t.after(()=>rm(root,{recursive:true,force:true}));
  const stats=await measure(()=>verify('numeral',{n:42}),answer=>answer.text==='XLII');
  assert.equal(stats.count,100);
  assert.ok(stats.p50<=stats.p95&&stats.p95<=stats.max);
  t.diagnostic(JSON.stringify(stats));
  assert.equal(stats.pass,true);
});
```

## .github/workflows/release-evidence.yml

Replay regrades the saved submissions. Fresh model attempts require new packets and participants. Keep the answer sets private until fresh submissions close. Run the workflow on a private branch before enabling it as a required check.

```yaml
name: Release evidence
on: [push, pull_request]
permissions:
  contents: read
jobs:
  verify:
    runs-on: ubuntu-latest
    timeout-minutes: 18
    env:
      NEXT_TELEMETRY_DISABLED: "1"
      NG_CLI_ANALYTICS: "false"
    steps:
      - uses: actions/checkout@v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: "24"
      - run: npm ci --ignore-scripts
      - run: npm ci --prefix integration --ignore-scripts
      - run: npm audit --omit=dev --audit-level=high
      - run: npm audit --prefix integration --audit-level=high
      - run: npm test
      - run: npm run trial:replay
      - run: node bench/study.js replay
      - run: node scripts/release-lab.mjs evidence
      - run: npm run bundle && node scripts/check-portable.js
      - run: node_modules/.bin/playwright-core install --with-deps chromium
      - name: Build, migrate and exercise framework clients
        run: |
          export CHROMIUM_PATH="$(node -p "require('playwright-core').chromium.executablePath()")"
          node integration/frameworks.mjs
          npm run test:migration
          npm run test:migration -- --estimate
```

# Distribution and security review

**Proposed LICENSE for Keel-owned code.** The package metadata was set to MIT. Keep IT-Tools GPLv3 material and Omatsuri MIT notices separate. Retain complete corresponding sources for distributed benchmark derivatives. Review the benchmark packets and their licensing before making them public. Keep signing keys, generated backend source, live assets, credentials and local work directories outside the release archive.

```text
MIT License

Copyright (c) 2026 Keel contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

**Before publication.** Verify contributor ownership and dependency notices. Set up a monitored private vulnerability channel and test it. Ask an independent reviewer to check tenant isolation, quota failures, source-provenance enforcement, trusted keys and concurrent rollback. Verify all cases from a fresh archive on Node 24. Publish measured coverage and limitations alongside the software.
