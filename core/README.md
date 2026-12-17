# Keel 0.5.0-rc.1

Keel checks what a web build ships and moves selected business rules to a backend you control. It runs locally. The CLI has no account requirement and sends no reports. Use Node 24 on Linux. This release candidate needs independent review before production use.

## Start here

From a source checkout run

    npm ci --ignore-scripts
    npm run demo

Open the temporary loopback link. Paperfield is a synthetic wholesale store. Its browser sends quantities to a signed-in server route. The route checks the account and returns five approved amounts. The rebate schedule and internal contract identifier stay on the server. The demo signs a fresh build, verifies it before serving and issues one local token valid for 15 minutes. Use `npm run demo -- --estimate` to see a total-only estimate. Preserve legally required itemization at checkout.

## Check a website

Build the website with its normal toolchain. For a clean static output directory with an index.html run

    node src/cli.js apply /path/to/dist --mode web --out ../release

A passing build produces a new directory. Publish **only release/public/**. Keep report.json, report.html, the manifest and all keys private. Review headers.example.json before configuring your host. Run your regression suite on the result. The command never overwrites an existing destination. Exit 0 means the configured checks passed, 1 means blocked, and 2 means invalid input or an incomplete run. Use `--json` to capture blocked checks.

The command removes recognized version 3 source maps and their JS/CSS comments, adds SHA-384 integrity to supported local HTML references and checks the result again. It refuses several unsafe changes, including edits to assets that look content-addressed. Resolve these in the bundler before generating hashes. Dynamic imports, runtime-loaded resources, remote assets and offline caches need separate review. Service workers with common filenames are blocked. Remote tags can generate review findings without blocking.

For another application or build artifact use `node src/cli.js audit PATH --json`. This scans files and supported ZIP-family containers with bounded expansion. It can flag exposed source, maps, key patterns, debug information and opaque formats. It cannot establish that a native binary is secure. No APK, executable or vendor signature is rewritten.

## Keep a rule private

1. Run `node scripts/release-lab.mjs inspect examples/store` to rank candidates by syntax. Use `node src/cli.js discover examples/store/site` to check basic eligibility. Review skipped files.
2. Approve the request, response, route, authentication mode and optional tenant field in [keel.migrate.json](examples/store/keel.migrate.json). Select only trusted, side-effect-free calculations. Never send a customer-controlled price to a payment system as authoritative.
3. Run `node src/cli.js migrate examples/store --dry-run`, then `node src/cli.js migrate examples/store --out ../split`. Review migration.json and the generated diff.
4. Build split/client in your normal toolchain. Mount split/server/routes.mjs in a Node 24 ESM backend. The [store integration](examples/store/demo.js) supplies authentication, a fixed origin, input validation and a demo quota. Replace demo credentials and quotas with your identity and authorization policies. Keep split/server, source maps and the policy out of your public tree.
5. Generate separate external maps with original sourcesContent, without public map links. Run `node src/cli.js apply /path/to/dist --mode web --out ../release-v2 --policy ../split/keel.policy.json`. This checks every JS file for adjacent map evidence and compares normalized original source hashes. Missing evidence blocks the release. Transformed, copied or incorrectly mapped code can escape matching. Review the actual bytes and test your application.

Migration supports selected JS and erasable TypeScript modules, explicit relative imports and direct calls in supported async contexts. Synchronous operations need a safe async caller. Existing async callers must already supply a token for bearer mode. Unsupported import patterns, shared private dependencies and cycles can require manual refactoring. Type checking, build aliases, templates, race conditions, offline behavior and security decisions remain the application owner's responsibility. The tool is a source transformer for trusted projects. It is unsafe to run generated code from untrusted inputs.

At runtime use the Node or Fetch adapters in [runtime.js](src/runtime.js). The JWT helper supports pinned issuer, audience, access-token type, algorithm, scope, tenant and expiry checks. The Redis helper implements a per-operation fixed window for each issuer, tenant and user. Provide a strict business validator and per-resource authorization callback. The [Python WSGI adapter](python/keel_wsgi.py) needs native Python implementations and separately supplied security callbacks.

## Sign and verify

Keep signing material on a trusted build host. Distribute the public key independently. For a demo with a new key directory run

    node src/cli.js keygen ../keys
    node src/cli.js apply /path/to/dist --mode web --out ../signed --release r1 --key ../keys/private.pem
    node src/cli.js verify ../signed/public ../signed --trust ../keys/public.pem --release r1

Verify a release ID selected by the operator. Verification covers files, byte lengths, executable flags and hashes. For single-host deployments the switchRelease API in [release-lab.mjs](scripts/release-lab.mjs) checks the signature, current release ID and health probe, then atomically updates a private active.json pointer. It supports one previous version. Reverify when loading. Database and backend rollback are separate. Investigate stale locks before manual recovery.

## Distribution and testing

Run `npm run bundle` to create .keel/portable/keel.cjs with embedded dependency notices. From the candidate ZIP use `node keel.cjs --help` without installing dependencies. A portable migration also writes server/keel-runtime.mjs. Use `python3 scripts/package.py ../candidate` in a clean Git checkout after installation to assemble a private ZIP and checksum. Never deploy the archive itself.

See [verification and evidence](docs/verification.md), [security policy](SECURITY.md), [MIT license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). The build scanner cannot prevent visual copying, protect code the browser receives, or guarantee a rule cannot be inferred from its outputs.
