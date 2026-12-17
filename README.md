# Keel

Private recovery workspace for Keel 0.5.0-rc.1. The open-source candidate and commercial prototype are separate packages.

| Directory | Purpose | Distribution |
| --- | --- | --- |
| [core](core) | Offline CLI, migration, access controls, signed releases and checks | MIT for Keel code, third-party exceptions in the notices |
| [platform](platform) | Local release dashboard, workspace credentials, history and plan limits | Private, all rights reserved |
| [recovery](recovery) | Archival notes and code fragments from the interrupted workspace | Private, historical reference only |

## Try it locally

Use Node 24 and npm. In one terminal run

    cd core
    npm ci --ignore-scripts
    npm test
    npm run demo

In another terminal from the repository root run

    cd platform
    npm run demo

Open the loopback links printed by the two processes. Each demo is isolated. For a persistent workspace follow [the platform guide](platform/README.md).

## Release status

This checkout reconstructs the missing implementation from surviving records and upstream inputs. The original repository history, AI submissions and original trial plan were unavailable. See [verification](core/docs/verification.md) for new test results. Do not execute the archived runner against this tree.

The repository stays private. For a future public release extract only the reviewed core directory from a tagged commit into fresh Git history. Never change the visibility of this repository. The paid platform is a local pilot with manual entitlements. There is no online service or payment processing.
