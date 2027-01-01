# Bloodright by TestZeus · QA preview

<img src="assets/bloodright.svg" width="48" height="48" alt="Bloodright B, lightning bolt, and R icon">

**Release candidate** `0.1.0-rc.3` · [What changed](CHANGELOG.md)

## Why it was built

A UI can show “Booked” after a click even when the service saves nothing. Bloodright uses a small native driver written in Blood to run local Chromium steps, then checks the booking service’s independent ledger. The test can distinguish a successful write, a missing or duplicate write, and an unavailable verifier. The Playwright reference runs the same plans and emits the same evidence format.

The [release scorecard](results/SCORECARD.md) describes what was built and measured for this candidate.

## Who should install it

This preview is for SDETs and test automation engineers evaluating deterministic browser fixtures on a development machine or CI runner. It uses a single Chromium page on loopback with a fresh browser profile per run.

| Target | Included package and verification |
|---|---|
| Linux x86-64 | Native archive, verified on Ubuntu and in Docker. The CLI requires glibc 2.34 or newer. |
| macOS arm64 (Apple Silicon) | Native archive for macOS 15 or newer, verified on macOS 27. It is not notarized, so download it with `curl` as shown below. |

Both platforms use **Chrome Headless Shell 159.0.8154.6**, installed separately. The CLI command is `pwb`. Node.js 22 or newer is needed for the fixture harness and the Playwright reference. The [guide](docs/GUIDE.md#install-and-verify) covers browser setup and Linux sandbox prerequisites, and [Docker](docs/GUIDE.md#run-in-docker).

## Try it

Run these commands in one terminal as a non-root user. They get the source, download and check the package, install the pinned browser, then run the four booking controls against both drivers.

```bash
git clone --branch v0.1.0-rc.3 https://github.com/test-zeus-ai/bloodright.git
cd bloodright

case "$(uname -s):$(uname -m)" in
  Darwin:arm64) platform=macos-arm64 ;;
  Linux:x86_64) platform=linux-x86_64 ;;
  *) printf 'Unsupported platform\n' >&2; exit 1 ;;
esac
package="pwb-0.1.0-rc.3-$platform"
release=https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3
mkdir -p dist && cd dist
curl -fsSLO "$release/$package.tar.gz"
curl -fsSLO "$release/$package.tar.gz.sha256"
shasum -a 256 -c "$package.tar.gz.sha256" || exit 1
tar -xzf "$package.tar.gz"
cd ..
export PWB_BINARY="$PWD/dist/$package/pwb"
"$PWB_BINARY" --version

npm ci --ignore-scripts --no-audit --no-fund
node node_modules/playwright-core/cli.js install --only-shell chromium
node fixtures/run.mjs demo --out="$PWD/qa-results/demo"
```

On Ubuntu 23.10 or newer, first [allow the browser sandbox](docs/GUIDE.md#set-up-the-browser-and-test-harness).

Set `PWB_CHROMIUM` to the absolute executable path if your team provisions Chrome Headless Shell outside the default Playwright cache.

Expect **8 runs, 8 matched expectations, 0 harness failures**. The case-level outcomes on each driver are one `PASS`, two `FAIL`, and one `UNKNOWN`. Look for `RECORD_CONTRADICTED` in the missing-write case even though the visible “Booked” assertion passed. Share platform, browser version, scenario, and the relevant sanitized records from `qa-results/demo/runs.jsonl` if anything differs.

## What has passed

| Check | Recorded result |
|---|---|
| Fixture acceptance, on Linux x86-64 and macOS arm64 | 782 of 782 matched expectations on each |
| Smoke suite, on Linux, Docker and macOS | 86 of 86 matched expectations on each |
| Blood transport fault checks | 7 of 7, on Linux, in Docker and on macOS |
| Cold-start booking benchmark | All 600 measured jobs passed on each platform. Against Playwright, cold-start p95 was 51–60% lower on a GitHub Actions Linux machine and 35–41% lower on an Apple M4 Pro. |

## What’s in the repository

- [README](README.md) with the real install and booking GIFs
- [Guide](docs/GUIDE.md) to plans, results, CI and Docker
- [Release scorecard](results/SCORECARD.md)
- [Packages, test evidence and checksums](https://github.com/test-zeus-ai/bloodright/releases/tag/v0.1.0-rc.3) on the release page
- Results for the [previous candidate](results/rc.1/SCORECARD.md)
- Source in `src/`, `native/`, `browser/`, `reference/`, `fixtures/`, `docker/`, and `scripts/`
- [Apache 2.0 license](LICENSE) and [third-party notices](NOTICE)
