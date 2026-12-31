#!/usr/bin/env bash
# Builds the binary, then runs every suite against it on this machine. Run package.sh afterwards.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) platform=macos-arm64 ;;
  Linux:x86_64) platform=linux-x86_64 ;;
  *) printf 'Unsupported release platform\n' >&2; exit 1 ;;
esac
if [[ "$(id -u)" == 0 ]]; then printf 'Run as a non-root user: Chromium cannot sandbox itself as root.\n' >&2; exit 1; fi
unset PWB_BINARY

bash scripts/build.sh
".toolchain/$platform/blood" test --offline
npm ci --ignore-scripts --no-audit --no-fund
if [[ -z "${PWB_CHROMIUM:-}" ]]; then
  node node_modules/playwright-core/cli.js install --only-shell --no-progress chromium
fi

out="results/raw/$platform"
mkdir -p "$out"
node scripts/environment.mjs > "results/$platform-environment.json"
node scripts/sizes.mjs > "results/$platform-sizes.json"
node fixtures/run.mjs smoke --out="$out/smoke"
node fixtures/run.mjs faults --out="$out/faults"
node fixtures/run.mjs acceptance --out="$out/acceptance"
# Timing needs a quiet machine, so the benchmark runs alone and last.
node fixtures/run.mjs benchmark --out="$out/benchmark"
printf 'Verified %s. Next: bash scripts/package.sh\n' "$platform"
