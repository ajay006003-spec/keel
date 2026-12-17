# Keel Team · private pilot

Use Node 24. SQLite is built in. No cloud service, payment provider or telemetry is configured. A local operator grants a plan. Starter retains the latest 20 reports for one project. Team retains 500 per project for up to 25 projects. The MIT CLI works offline with neither plan.

Run `npm run demo` for a disposable workspace with sample releases. Open the printed link in a local browser. Its fragment contains a temporary viewer credential, removed on load. Keep the link private.

## Persistent workspace

From platform run the following on a private machine.

    node server.js create north starter
    npm start

Store both randomly generated credentials in a password manager. They display once. Paste the viewer credential into the dashboard at the printed loopback address. Supply the writer credential through a secret environment variable named KEEL_WRITER in another terminal. In Bash use `read -rs KEEL_WRITER && export KEEL_WRITER` and paste at the prompt. Then run

    node upload.js ../release/report.json storefront build-42
    unset KEEL_WRITER

For a blocked run, save the JSON printed by core's `apply --json` even when it exits 1. Use a distinct release ID for each run. An identical retry is idempotent while retained. An upload that changes a retained report gets HTTP 409. The uploader sends project, release, file count, blocker count, review count and claimed signing status. Identifiers are visible to viewers, so keep sensitive names out. A writer can misreport results. Only Keel's separate verification step checks the artifact signature.

To upgrade or revoke both credentials run `node server.js rotate north team` while the service is stopped. Choose the current plan to rotate without upgrading. A downgrade retains existing projects, blocks new projects above the cap and prunes history as each project receives new reports. Protect and back up .keel/workspaces.sqlite with the service stopped. Use the same working directory on restart.

## Before offering a paid service

The server and uploader accept loopback only. Accounts use shared role tokens with no automatic expiry. Keep this private. Before hosting, add individual identity and MFA, scoped short-lived CI credentials, audit logging, server-side evidence verification, retention and deletion controls, abuse limits, TLS and tested backups. Validate with pilot teams before setting prices. For billing use a test environment, verify signed provider events, deduplicate retries, reconcile cancellations and issue entitlements server-side. No charges or checkout are implemented.

Run `npm test` after installing the core package dependencies. Run `node browser.js` with Chromium installed for the dashboard smoke test.
