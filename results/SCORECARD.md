# Bloodright 0.1.0-rc.3 release scorecard

<img src="../assets/bloodright.svg" width="48" height="48" alt="Bloodright B, lightning bolt, and R icon">

The driver in this candidate differs from `0.1.0-rc.2` only in its exit codes: a failed check now exits 1, not 6. It passed every correctness suite and the cold-start performance gate on Linux x86-64 and macOS arm64. Earlier scorecards: [rc.2](rc.2/SCORECARD.md), [rc.1](rc.1/SCORECARD.md).

## Correctness

| Environment | Acceptance | Smoke | Transport faults |
|---|---:|---:|---:|
| Ubuntu 24.04 x86-64 on GitHub Actions, 4 cores | 782/782 | 86/86 | 7/7 |
| Docker on that machine, default and hardened, without `--init` | Not run | 86/86 | 7/7 |
| macOS 27 arm64, Apple M4 Pro, 12 cores | 782/782 | 86/86 | 7/7 |

Acceptance has 720 core runs, with 30 repetitions per fixture family per driver, plus 62 controls. All suites ran with unscaled deadlines. The seven unit tests also passed. In these runs the harness found no unintended fixture actions, false passes or orphan processes.

**One earlier Linux run failed.** It passed 781 of 782 acceptance runs. In the `link-download` control, the Playwright reference gave the right result, but a temporary Chromium folder was left behind after the browser closed. Bloodright passed all 391 of its runs. We changed nothing and ran the whole Linux suite again; the table shows that second run. We then repeated the control 102 times per driver on macOS and nothing was left behind. We have not found the exact cause on Linux.

| Booking control | Clicks per driver | Stored records | Expected and observed verdict |
|---|---:|---:|---|
| UI says Booked, write missing | 1 | 0 | FAIL |
| UI says Booked, write confirmed | 1 | 1 | PASS |
| UI says Booked, duplicate write | 1 | 2 | FAIL |
| UI says Booked, verifier unavailable | 1 | Unavailable to driver | UNKNOWN |

## Cold-start latency

Each platform ran three batches, one job at a time. Each batch had 100 measured jobs and 10 warm-ups per driver. Each job used a fresh process, browser, profile, context and page. The wall time includes the action, independent verification and cleanup.

### Linux x86-64

This was a shared GitHub Actions machine (AMD EPYC 9V74 80-Core Processor, 4 cores available), not the Xeon virtual machine used for rc.2. Don't compare the two.

| Batch | Blood p50 | Playwright p50 | Blood p95 | Playwright p95 | p95 reduction | 95% paired p95 ratio interval |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 198.1 ms | 501.2 ms | 253.9 ms | 517.3 ms | 50.9% | 0.416–0.519 |
| 2 | 197.8 ms | 501.8 ms | 215.1 ms | 514.9 ms | 58.2% | 0.397–0.454 |
| 3 | 202.0 ms | 502.3 ms | 218.3 ms | 548.1 ms | 60.2% | 0.366–0.488 |

### macOS arm64

An Apple M4 Pro laptop with other applications open.

| Batch | Blood p50 | Playwright p50 | Blood p95 | Playwright p95 | p95 reduction | 95% paired p95 ratio interval |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 237.2 ms | 378.1 ms | 269.5 ms | 414.7 ms | 35.0% | 0.581–0.749 |
| 2 | 232.2 ms | 373.2 ms | 254.6 ms | 427.1 ms | 40.4% | 0.572–0.641 |
| 3 | 227.5 ms | 361.1 ms | 242.0 ms | 412.8 ms | 41.4% | 0.570–0.649 |

Blood cleared the 25% p95 reduction threshold in every batch. Quote each figure with its platform, and say that it is a cold start. Playwright is faster when it reuses a browser that is already open; `node fixtures/warm.mjs` measures that.

## Installed size

| Platform | Blood driver | Playwright reference | Shared Chromium | Blood plus Chromium | Playwright plus Chromium |
|---|---:|---:|---:|---:|---:|
| Linux x86-64 | 287,184 B | 13,995,924 B | 293,841,839 B | 294,129,023 B | 307,837,763 B |
| macOS arm64 | 304,672 B | 13,995,924 B | 216,095,742 B | 216,400,414 B | 230,091,666 B |

The Blood driver is 97.9% smaller on Linux and 97.8% smaller on macOS. With the shared browser it is 4.5% and 6.0% smaller. Figures use regular-file bytes and exclude Node.js, which the reference requires.

## Reproduction

Both drivers use Chrome Headless Shell 159.0.8154.6 with Chromium sandboxing enabled. The Linux binary links against glibc 2.34 or newer. Run `bash scripts/verify-release.sh` to repeat every suite, or push a `release/` branch to run the Linux suites in GitHub Actions.

- [Build and test commands](../README.md)
- [Benchmark protocol](../contracts/benchmark.json)
- Environment and build hashes: [Linux](linux-x86_64-environment.json), [macOS](macos-arm64-environment.json)
- Raw evidence: [Linux](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-evidence-linux-x86_64.tar.gz), [macOS](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-evidence-macos-arm64.tar.gz)
