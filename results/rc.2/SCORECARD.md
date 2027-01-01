# Bloodright 0.1.0-rc.2 release scorecard

<img src="../../assets/bloodright.svg" width="48" height="48" alt="Bloodright B, lightning bolt, and R icon">

On Linux x86-64 and macOS arm64 this candidate passed every correctness suite and the cold-start performance gate. The [previous scorecard](../rc.1/SCORECARD.md) covers `0.1.0-rc.1`.

## Correctness

| Environment | Acceptance | Smoke | Transport faults |
|---|---:|---:|---:|
| Ubuntu 24.04.5 x86-64, 4 cores | 782/782 | 86/86 | 7/7 |
| Docker, default and hardened, without `--init` | Not run | 86/86 | 7/7 |
| macOS 27.0.1 arm64, Apple M4 Pro, 12 cores | 782/782 | 86/86 | 7/7 |

Acceptance has 720 core runs, with 30 repetitions per fixture family per driver, plus 62 controls. All suites ran with unscaled deadlines. The six unit tests also passed. The harness found no unintended fixture actions, false passes or orphan processes.

| Booking control | Clicks per driver | Stored records | Expected and observed verdict |
|---|---:|---:|---|
| UI says Booked, write missing | 1 | 0 | FAIL |
| UI says Booked, write confirmed | 1 | 1 | PASS |
| UI says Booked, duplicate write | 1 | 2 | FAIL |
| UI says Booked, verifier unavailable | 1 | Unavailable to driver | UNKNOWN |

## Cold-start latency

### Linux x86-64

Three batches ran on a 4-core Intel Xeon virtual machine at 2.10 GHz, one job at a time. Each batch had 100 measured jobs and 10 warm-ups per driver. Each job used a fresh process, browser, profile, context and page. The wall time includes the action, independent verification and cleanup.

| Batch | Blood p50 | Playwright p50 | Blood p95 | Playwright p95 | p95 reduction | 95% paired p95 ratio interval |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 238.7 ms | 611.8 ms | 260.0 ms | 650.6 ms | 60.0% | 0.391–0.418 |
| 2 | 234.9 ms | 609.9 ms | 256.4 ms | 650.2 ms | 60.6% | 0.381–0.405 |
| 3 | 235.7 ms | 611.8 ms | 256.7 ms | 640.1 ms | 59.9% | 0.388–0.407 |

Blood cleared the 25% p95 reduction threshold in all three batches. The result applies to the verified local booking workload on this host. Do not compare it with the rc.1 figures, which came from a different machine.

### macOS arm64

The same three batches ran on an Apple M4 Pro laptop, one job at a time. Other applications were open.

| Batch | Blood p50 | Playwright p50 | Blood p95 | Playwright p95 | p95 reduction | 95% paired p95 ratio interval |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 228.9 ms | 365.9 ms | 244.1 ms | 400.1 ms | 39.0% | 0.593–0.641 |
| 2 | 226.6 ms | 357.6 ms | 237.4 ms | 381.2 ms | 37.7% | 0.590–0.639 |
| 3 | 225.7 ms | 355.1 ms | 236.3 ms | 365.0 ms | 35.3% | 0.625–0.655 |

Blood cleared the 25% threshold in all three batches. The reduction is smaller than on the Linux host, so quote each figure with its platform.

## Installed size

| Platform | Blood driver | Playwright reference | Shared Chromium | Blood plus Chromium | Playwright plus Chromium |
|---|---:|---:|---:|---:|---:|
| Linux x86-64 | 287,120 B | 13,995,686 B | 293,841,839 B | 294,128,959 B | 307,837,525 B |
| macOS arm64 | 304,672 B | 13,995,686 B | 216,095,742 B | 216,400,414 B | 230,091,428 B |

The Blood driver is 97.9% smaller on Linux and 97.8% smaller on macOS. With the shared browser it is 4.5% and 6.0% smaller. Figures use regular-file bytes and exclude Node.js, which the reference requires.

## Reproduction

Both drivers use Chrome Headless Shell 159.0.8154.6 with Chromium sandboxing enabled. The Linux binary links against glibc 2.34 or newer. Run `bash scripts/verify-release.sh` to repeat every suite.

- [Build and test commands](../../README.md)
- [Benchmark protocol](../../contracts/benchmark.json)
- Environment and build hashes: [Linux](linux-x86_64-environment.json), [macOS](macos-arm64-environment.json)
- Raw evidence: [Linux](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.2/pwb-0.1.0-rc.2-evidence-linux-x86_64.tar.gz), [macOS](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.2/pwb-0.1.0-rc.2-evidence-macos-arm64.tar.gz)
