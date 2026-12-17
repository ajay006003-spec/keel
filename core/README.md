# Keel 0.5 release candidate

Keel examines local releases and moves selected calculations behind a server boundary. Use Node 24. The repository includes development fixtures, third-party benchmark inputs and private build tooling. Never upload this entire directory as a website.

## Start with the portable CLI

    node keel.cjs discover examples/store/site
    node keel.cjs migrate examples/store --out ../keel-split
    node keel.cjs apply ./dist --policy ../keel-split/keel.policy.json --out ../keel-release

Choose a new output path per run. Apply is for the rebuilt browser assets. Configure the migration contract, mount the generated routes, supply your access policy, build the client, run regression tests and publish only the resulting public directory. The source checkout uses node src/cli.js. Run npm run bundle to rebuild the standalone CLI. The longer 0.4 guide documents the original JavaScript workflow.

## New capabilities and limits

- The scanner in scripts/release-lab.mjs ranks potentially valuable functions and flags internal-looking response fields. Run node scripts/release-lab.mjs inspect examples/store/site. It uses syntax and names, cannot establish business value, and never approves an operation. Review skipped files. A nonzero exit can indicate incomplete coverage.
- Eligible TypeScript operation files require erasable syntax supported by Node. The client parser recognizes common React, Next, Angular and single-script Vue call sites. Framework builds, decorators, import aliases, runtime providers, dynamic calls, rendering on the server, service workers and offline behavior all need integration testing. Keep Node TypeScript modules outside node_modules. No universal framework conversion is claimed.
- The Python WSGI adapter in python/keel_wsgi.py loads the approved migration contract. Supply native Python implementation callbacks, a fixed HTTPS origin and trusted authentication, authorization and quotas. It does not translate JavaScript to Python. Use a production server behind TLS and request limits. The adapter expects a Content-Length and flat JSON fields.
- The switchRelease API in scripts/release-lab.mjs verifies signed assets, calls a required health probe and replaces a private active.json on the same filesystem. It supports one known previous release. The host must reverify the selected release before serving it. This single-host pointer does not deploy backend code, coordinate a cluster or undo a database migration. Keep the private state directory and its release subdirectories operator-owned. After an interrupted switch inspect any remaining lock before manual recovery.
- The measure API reports elapsed times against a caller-selected p95 budget. The test budget of 200 ms is a local regression threshold for one in-process routine, not a production latency guarantee.

## Reproducible evidence

    npm ci --ignore-scripts
    npm ci --prefix integration --ignore-scripts
    npm test
    python3 -B python/test_keel_wsgi.py
    node bench/study.js replay
    node scripts/release-lab.mjs evidence
    node integration/frameworks.mjs

Set CHROMIUM_PATH for browser tests if Chromium is outside /usr/bin/chromium. Use npm run test:migration for the store. The replay checks submitted code on known prior cases. For a fresh trial run node bench/study.js prepare MODEL_ID_A MODEL_ID_B, assign exactly one packet directory to each new participant, and collect answer.js.txt in each assigned directory. Keep the answer key private. Review submissions, use an isolated runner and invoke node bench/study.js score TRIAL_DIR. The tool never calls a model provider itself.

Three models each attempted both conditions, with one separate session per condition, eight examples per task and 96 unseen cases per task. Each got 96 original results right for all three tasks.

| Model | Roman after | Triangle after | Quote after | Quote within 1% after |
| --- | ---: | ---: | ---: | ---: |
| GPT-6.3 Astra | 96 | 72 | 0 | 43 |
| GPT-6.1 Terra | 96 | 84 | 0 | 3 |
| GPT-6.2 Sol | 96 | 72 | 0 | 40 |

These are component results for IT-Tools, Omatsuri and the synthetic Paperfield store. The AI sessions were separated by instructions on a shared filesystem. One unavailable GPT-5.5 pair was replaced with GPT-6.3 Astra before scoring. The study measures exact outputs and includes approximate pricing. It does not measure full-site copy resistance. Keep required itemization available. The earlier itemized store was much more predictable.

## Publication checklist

Confirm ownership, licenses and all upstream notices. Verify the private reporting channel in SECURITY.md. Exercise upgrade and rollback on a disposable host with the actual access policy. Review the archive inventory manually. Obtain an independent security review and record unresolved findings. Never commit keys, build directories, private customer information or live release credentials. No publishing step is automated.
