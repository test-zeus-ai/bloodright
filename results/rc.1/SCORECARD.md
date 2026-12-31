# Bloodright 0.1.0-rc.1 release scorecard

<img src="../../assets/bloodright.svg" width="48" height="48" alt="Bloodright B, lightning bolt, and R icon">

The release candidate passed the local Chromium correctness gate and the macOS cold-start performance gate. Both drivers independently confirmed exactly one stored record in every measured booking.

## Correctness

| Environment | Fixture runs | Transport faults |
|---|---:|---:|
| macOS 27.0.1 arm64 on Apple M4 Pro | 762/762 | 6/6 |
| Ubuntu 24.04.5 x86-64 in QEMU | 66/66 | 6/6 |

The macOS suite includes 720 core runs, with 30 repetitions per fixture family per driver, plus 42 controls. The Linux smoke used the same fixtures with a 3× deadline multiplier for emulation. The Blood transport also passed two direct unit tests. Across the recorded suites, the harness found zero unintended fixture actions, false passes, or orphan processes.

| Booking control | Clicks per driver | Stored records | Expected and observed verdict |
|---|---:|---:|---|
| UI says Booked, write missing | 1 | 0 | FAIL |
| UI says Booked, write confirmed | 1 | 1 | PASS |
| UI says Booked, duplicate write | 1 | 2 | FAIL |
| UI says Booked, verifier unavailable | 1 | Unavailable to driver | UNKNOWN |

## Cold-start latency

Three batches ran on one Apple M4 Pro host with one active job at a time. Each batch had 100 measured jobs per driver and 10 warm-ups per driver. Each job used a fresh process, browser, profile, context and page. The wall time includes the action, independent verification and cleanup.

| Batch | Blood p50 | Playwright p50 | Blood p95 | Playwright p95 | p95 reduction | 95% paired p95 ratio interval |
|---:|---:|---:|---:|---:|---:|---|
| 1 | 225.3 ms | 349.1 ms | 235.4 ms | 361.6 ms | 34.9% | 0.571–0.692 |
| 2 | 224.9 ms | 349.8 ms | 231.5 ms | 354.9 ms | 34.8% | 0.647–0.657 |
| 3 | 225.9 ms | 350.7 ms | 231.5 ms | 357.1 ms | 35.2% | 0.640–0.652 |

Blood cleared the 25% p95 reduction threshold in all three batches, including the paired bootstrap uncertainty check. The result applies to the verified local booking workload on this macOS host. Linux results establish functional coverage in the VM.

## Installed size

| Platform | Blood driver | Playwright reference | Shared Chromium | Blood plus Chromium | Playwright plus Chromium |
|---|---:|---:|---:|---:|---:|
| macOS arm64 | 287,680 B | 13,991,587 B | 216,095,742 B | 216,383,422 B | 230,087,329 B |
| Linux x86-64 | 297,360 B | 13,991,913 B | 293,841,839 B | 294,139,199 B | 307,833,752 B |

The Blood driver footprint is 97.9% smaller on macOS and 97.9% smaller on Linux. Including the shared browser, the reductions are 6.0% and 4.4%. Figures use regular-file bytes with Node.js excluded from the comparison. The Playwright reference requires Node.js.

## Reproduction

Both drivers use Chrome Headless Shell 159.0.8154.6 with Chromium sandboxing enabled. The Linux verification used a path-specific AppArmor profile to allow the pinned executable to create its user namespace on Ubuntu. The Linux binary links against glibc 2.34 or newer.

The source archive rebuilt the macOS executable byte for byte in a disposable checkout and passed all eight booking demo runs. The runtime packages contain the native executable, dependency pins, contract schemas, license and checksum manifest. Use the source archive for the reference adapter, fixture server and build scripts.

- [Build and test commands](../../README.md)
- [Benchmark protocol](../../contracts/benchmark.json)
- [Benchmark environment and build hashes](benchmark-environment.json)
- [Raw benchmark summary](raw/benchmark/summary.json)
