#!/usr/bin/env bash
# Run from core with trusted, dependency-installed upstream checkouts.
set -euo pipefail
it=$(realpath "$1")
om=$(realpath "$2")
stage=$(realpath -m "$3")
test ! -e "$stage"
test -s "$it/dist/index.html" && test -s "$om/dist/index.html" || exit 2
node integration/stage-upstream.mjs "$it" "$om" "$stage"
(cd "$stage/it" && node_modules/.bin/vite build)
(cd "$stage/om" && NODE_ENV=production node_modules/.bin/webpack --mode production --devtool hidden-source-map)
for app in it om; do
  node src/cli.js apply "$stage/$app/dist" --mode web --out "$stage/$app-clean"
done
node integration/browser.mjs "$it/dist" "$om/dist" "$stage"
