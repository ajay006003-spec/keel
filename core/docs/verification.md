# Keel verification

## What was tested on the reconstructed code

| Check | Scope |
| --- | --- |
| Core | 14 Node tests for filtering, map provenance, archives, signing, rollback, migration, identity, quotas and endpoint policy, plus a Python WSGI test |
| Portable CLI | Migration, imported generated runtime, quote projection, signing and verification outside the checkout |
| Frameworks | React, Vue, Angular and Next.js production fixtures. Each migrated a direct synchronous calculation in an async caller, rendered 217 after a click and made one successful server call |
| Upstream applications | Full IT-Tools and Omatsuri builds, with five Roman inputs and four triangle presets in Chromium before and after adaptation. Each migrated version made six successful calls including initialization and intermediate events |
| Paperfield | Five orders in each of the signed itemized and total-only modes. Public JS checked for sample terms and missing map |
| Quotas | Two clients on one Redis server. Exactly six of 80 concurrent requests accepted at a limit of six, separate tenant accepted, original tenant accepted after expiry |
| New controls | 312 reference responses matched their migrated versions. QuickJS evaluated 288 known positive and six negative controls |
| REA 7.1.0 | All three client bundles parsed in both conditions. [Local results and bundle digests](rea.json) |

REA saw 688 syntax nodes before and 526 after. Node count measures program structure, not copying difficulty. Its exposure audit reported zero exposures in both conditions, five checks with nothing observed, four unknown and one unassessed. That audit did not distinguish public pricing logic from a proxy. The evidence for protection is the actual change in what ships. A client can still see the route, request fields, response and interface.

## Reproduce locally

Run in core with Node 24, Python 3, Chromium, Git and a disposable Redis service.

    npm ci --ignore-scripts
    npm ci --prefix integration --ignore-scripts
    npm audit --audit-level=high
    npm audit --prefix integration --audit-level=high
    npm run check
    npm run check:browser
    npm run test:redis
    npm run benchmark:store
    npm run benchmark:migration
    npm install --prefix .keel/tools --ignore-scripts --save-exact rea-agents@7.1.0
    npm run benchmark:rea

Set CHROMIUM_PATH if Chromium is outside /usr/bin/chromium. REDIS_URL defaults to redis://127.0.0.1:6379. The latency budget of 200 ms at p95 is a local regression check. Timings vary across machines. The workflow under .github is for a standalone core checkout.

### Upstream browser comparison

The two source modules were restored at the pinned revisions in [third-party notices](../THIRD_PARTY_NOTICES.md). The benchmark checks their SHA-256 digests. For the larger tests, prepare separate checkouts of those entire revisions in a disposable environment. Review their third-party dependencies before building. Use pnpm 9.11.0 with the IT-Tools frozen lockfile, and build with node_modules/.bin/vite build. For Omatsuri the verification environment used npm with legacy peer resolution, scripts disabled, and ajv 8. Its build used NODE_ENV=production node_modules/.bin/webpack --mode production --devtool hidden-source-map. The npm resolution of this older project can change. Keep the two dist directories and installed dependencies. Run

    bash integration/upstream.sh /path/to/it-tools /path/to/omatsuri /path/to/new-stage

The staging tool edits fresh copies, connects proxies to the views, disables IT-Tools PWA registration and removes a stale map directive from a worker copy before hashing. The harness blocks service workers and off-origin requests and uses a temporary test session. These adaptations include manual integration code. The test covers the selected online interactions only. It does not establish offline compatibility, identity-provider integration or whole-site equivalence.

## Historical AI comparison

Only a written summary survived. The old plan digest and aggregate scores are transcribed in [historical.json](../bench/historical.json). The original submissions and hidden cases are unavailable. The evidence command validates the arithmetic and pairing of that table. It cannot authenticate the old trial or replay predictions. No fresh model sessions are represented by the new controls.

Each earlier session received the minified component bundles and eight examples per task. Three models produced 96 exact answers out of 96 for each of the three tasks before migration. The reported after scores were

| OpenAI model | Roman exact | Triangle exact | Price exact | Price within 1% |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.3 Astra | 96 | 72 | 0 | 43 |
| GPT-6.1 Terra | 96 | 84 | 0 | 3 |
| GPT-6.2 Sol | 96 | 72 | 0 | 40 |

The six sessions used one provider and instruction-based separation in a shared workspace. An unavailable GPT-5.5 pair was replaced before scoring. Cases were reused across sessions. This was a component comparison with synthetic total-only pricing and no live query access. A familiar rule remained easy to reproduce. The 86 near matches across 288 prices illustrate the risk of approximation. Never extrapolate these results to all applications or to the reconstructed pricing formula.

## New trials

Run `node bench/study.js prepare MODEL_A MODEL_B` with distinct participant labels. Save the printed digest outside the trial directory before distributing prompts. Give each isolated session only its assigned challenge.json, one session per model and condition. Never share private.json, the study folder or the codebase. Preserve the responses in answer.js.txt in the corresponding packet directories. Use an isolated disposable operating system with no credentials or network, review the code and run `node bench/study.js score TRIAL_DIR DIGEST`. The scorer checks the committed cases and packet hashes, applies execution limits and rejects incomplete comparisons. QuickJS alone is insufficient isolation for hostile code. The harness does not contact any model service.

## Release gate

Keep the candidate private until an owner confirms contributor rights, licensing and notices, monitors a tested vulnerability reporting channel, completes independent security review, signs a release with a controlled key and verifies deployment, rollback and data retention on a real pilot. The local archive checksum detects changes only when compared with a trusted copy.
