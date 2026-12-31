#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ ! -x dist/pwb ]]; then bash scripts/build.sh; fi
if [[ ! -d node_modules/playwright-core ]]; then npm ci --ignore-scripts --no-audit --no-fund; fi
if [[ -z "${PWB_CHROMIUM:-}" ]]; then
  node node_modules/playwright-core/cli.js install --only-shell --no-progress chromium
fi
node fixtures/run.mjs "${@:-smoke}"
