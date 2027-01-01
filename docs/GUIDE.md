# Bloodright guide

<img src="../assets/bloodright.svg" width="64" height="64" alt="Bloodright icon with a white B and R separated by a blue lightning bolt">

New here? Start with the [README](../README.md).

Bloodright by TestZeus is a Blood-based browser driver for local Chromium test fixtures. It verifies the result of an action independently of the UI. In the booking fixture, a click and a visible “Booked” message are followed by a check that the service saved exactly one record. A Playwright reference adapter runs the same plans and emits the same evidence format. The CLI in `0.1.0-rc.3` is `pwb`. The [changelog](../CHANGELOG.md) lists what changed.

## Contents

1. [What Bloodright tests](#what-bloodright-tests)
2. [Install and verify](#install-and-verify)
3. [Run your first booking test](#run-your-first-booking-test)
4. [Write a test plan](#write-a-test-plan)
5. [Coming from Playwright](#coming-from-playwright)
6. [Interpret results and troubleshoot](#interpret-results-and-troubleshoot)
7. [Run suites locally and in CI](#run-suites-locally-and-in-ci)
8. [Run in Docker](#run-in-docker)
9. [Review release evidence](#review-release-evidence)
10. [Cut a release](#cut-a-release)

## What Bloodright tests

This release candidate drives one page at `http://127.0.0.1:<port>` with a fresh Chromium profile and browser context per run. Use it for repeatable browser fixtures where the test can check both a UI assertion and a service outcome. The supported outcome verifier reads the booking fixture’s private ledger. The CLI exposes the version, supported operations, and plan runner through `--version`, `capabilities`, and `run`.

## Install and verify

`0.1.0-rc.3` is a release candidate with packages for Linux x86-64 and macOS arm64 (Apple Silicon, macOS 15 or newer). Both passed the full suite. Both platforms use **Chrome Headless Shell 159.0.8154.6**. The native executable runs without Node.js. Install Node.js 22 or newer for the Playwright reference, fixture harness, or browser setup commands below.

[Linux x86-64](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-linux-x86_64.tar.gz) · [macOS arm64](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-macos-arm64.tar.gz) · [Checksums](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/SHA256SUMS) · [Release page](https://github.com/test-zeus-ai/bloodright/releases/tag/v0.1.0-rc.3)

![Bloodright terminal recording of archive verification, installation, and a capability check](../assets/bloodright-install.gif)

### Use a prebuilt binary

This downloads the package for your platform, checks it, and unpacks it into the current directory.

```bash
case "$(uname -s):$(uname -m)" in
  Darwin:arm64) platform=macos-arm64 ;;
  Linux:x86_64) platform=linux-x86_64 ;;
  *) printf 'Unsupported platform\n' >&2; exit 1 ;;
esac

package="pwb-0.1.0-rc.3-$platform"
release=https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3
curl -fsSLO "$release/$package.tar.gz"
curl -fsSLO "$release/$package.tar.gz.sha256"
shasum -a 256 -c "$package.tar.gz.sha256" || exit 1
tar -xzf "$package.tar.gz"
export PWB_BINARY="$PWD/$package/pwb"

"$PWB_BINARY" --version
"$PWB_BINARY" capabilities
```

On Linux, `sha256sum -c` also works. The macOS binary is not signed with an Apple Developer ID or notarized, so macOS may block a copy downloaded in a web browser. Use the `curl` commands above, or [build from source](#build-from-source).

The install GIF uses a Headless Shell already in the local cache. If your environment also provisions the pinned browser, set `PWB_CHROMIUM` to its absolute executable path. Otherwise, use the next block to install it.

### Set up the browser and test harness

The package holds the driver only. The test harness and fixtures are in this repository:

```bash
git clone --branch v0.1.0-rc.3 https://github.com/test-zeus-ai/bloodright.git
cd bloodright
```

Run the next block from that folder, the source workspace. The lockfile pins Playwright Core and the installer selects the matching browser revision. Playwright's installer also deletes cached browser builds that no Playwright install on your machine still uses. To leave your cache alone, set `PLAYWRIGHT_BROWSERS_PATH` to a new folder first.

```bash
npm ci --ignore-scripts --no-audit --no-fund

case "$(uname -s):$(uname -m)" in
  Darwin:arm64)
    browser_cache="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/Library/Caches/ms-playwright}"
    browser_folder=chrome-headless-shell-mac-arm64
    ;;
  Linux:x86_64)
    browser_cache="${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"
    browser_folder=chrome-headless-shell-linux64
    ;;
  *) printf 'Unsupported platform\n' >&2; exit 1 ;;
esac

export PLAYWRIGHT_BROWSERS_PATH="$browser_cache"
node node_modules/playwright-core/cli.js install --only-shell chromium
export PWB_CHROMIUM="$browser_cache/chromium_headless_shell-1255/$browser_folder/chrome-headless-shell"
"$PWB_CHROMIUM" --version
```

The browser version output should include `159.0.8154.6`. On Linux, use `node node_modules/playwright-core/cli.js install-deps --dry-run chromium-headless-shell` to check for missing browser system packages. The Linux binary requires glibc 2.34 or newer. Keep Chromium sandboxing enabled and run as a non-root user: Chromium refuses to start its sandbox as root. On Ubuntu 23.10 or newer, AppArmor stops Chromium from creating its sandbox and the run ends in `BROWSER_LAUNCH_FAILED`. The supplied [profile](../linux/bloodright-chromium.apparmor) allows it for the pinned browser in the default Playwright cache only. If you keep the browser elsewhere, edit the path in the profile first.

```bash
sudo cp linux/bloodright-chromium.apparmor /etc/apparmor.d/bloodright-chromium
sudo apparmor_parser -r /etc/apparmor.d/bloodright-chromium
```

### Build from source

Use Bash, Clang 16 or newer, Python 3, `curl`, `tar`, and `shasum`. The build script fetches Blood 0.0.27 when needed, checks its SHA-256, and builds the native release executable. Ubuntu 22.04 ships an older Clang. Install a newer one and set `BLOOD_CC` to its path.

```bash
bash scripts/build.sh
export PWB_BINARY="$PWD/dist/pwb"
"$PWB_BINARY" --version
```

## Run your first booking test

Run the four booking controls on Blood. Omit `--engine=blood` to run the same controls on both drivers.

```bash
out="$(mktemp -d)"
node fixtures/run.mjs demo --engine=blood --out="$out"
cat "$out/summary.json"
```

The harness should report **4 runs, 4 passed, 0 harness failures**. It checks each scenario against its expected verdict. Read `summary.json` for suite status and `runs.jsonl` for the per-case result, actual write count, and ordered event diagnostics.

![Bloodright terminal recording of the four booking controls and the evidence for a missing write](../assets/bloodright-booking-tests.gif)

To inspect the cases and the missing-write evidence as shown in the GIF, use `jq`:

```bash
jq -sr 'sort_by(.scenario)[] | [.scenario, .result, .reason] | @tsv' \
  "$out/runs.jsonl"

jq -r 'select(.scenario == "booking-zero") | .diagnostics[]
  | select(.phase == "verify" or (.step == 4 and .phase == "step" and .result == "PASS"))
  | [.phase, .result, .reason, .evidence] | @tsv' "$out/runs.jsonl"
```

### Run the sample plan directly

In terminal 1, start the fixture on port 8400 from the source workspace. Pick a fresh ledger directory for each run of the example.

```bash
node fixtures/serve-booking.mjs one "$PWD/results/raw/booking-confirmed"
```

In terminal 2, use the same workspace and set `PWB_CHROMIUM` as in the install instructions. The server prints the ledger directory as `verifierDirectory`.

```bash
export PWB_VERIFIER_DIR="$PWD/results/raw/booking-confirmed"
mkdir -p results/raw
"${PWB_BINARY:-$PWD/dist/pwb}" run "$PWD/fixtures/booking.plan.json" \
  > results/raw/booking-confirmed.jsonl
tail -n 1 results/raw/booking-confirmed.jsonl
```

Expect a terminal `PASS` and exit code `0`. To reproduce the missing-write case directly, stop the first fixture with Ctrl+C, start a new fixture with `zero` and a different ledger directory, then update `PWB_VERIFIER_DIR` and run the same plan again. Expect `FAIL`, reason `RECORD_CONTRADICTED`, and exit code `1`. To run the reference adapter directly, use `node reference/playwright.mjs run "$PWD/fixtures/booking.plan.json"` with a separately provisioned fixture and ledger directory.

## Write a test plan

This is the supplied [booking plan](../fixtures/booking.plan.json). It navigates to the fixture, fills the name, clicks Confirm, asserts exact visible text, and checks the stored record count.

```json
{
  "schema": "pwb.plan/1",
  "runId": "case-042",
  "steps": [
    {"op": "goto", "url": "http://127.0.0.1:8400/booking"},
    {"op": "fill", "css": "#name", "value": "Robin"},
    {"op": "click", "css": "#confirm", "timeoutMs": 5000},
    {"op": "expectVisibleText", "css": "#result", "text": "Booked"}
  ],
  "verify": {"fixture": "bookings", "key": "case-042", "count": 1}
}
```

- **Identity and origin** — Put `goto` first and use the configured loopback origin. For booking verification, match `verify.key` to `runId`. The sample server provisions `case-042`. The verifier claims that ID once the browser has started and the selectors parse, so rerunning the example requires a fresh ledger directory. A failed launch does not use up the ledger.
- **Locators and assertions** — Supply a strict `css` locator or an exact `testId` for each locator step. A selector matching multiple elements fails. `expectVisibleText` matches exact rendered text, `expectValue` checks a field value, and `readText` returns DOM text. `fill` supports text inputs and textareas and checks the value after input.
- **Navigation and timing** — Use `waitUntil` with `commit`, `domcontentloaded`, or `load` on a navigation step. Declare a milestone on a click that triggers navigation when the destination matters. The default step budget is 5 seconds and the default run budget is 30 seconds. Each budget is configurable from 1 millisecond to 60 seconds with `timeoutMs`. Cleanup has a separate bounded window. A click without `waitUntil` waits only for a navigation that the click itself starts. Links that download a file or return 204 do not fail the click. Before closing the browser, the driver waits up to 500 ms for the server to answer writes the page has already sent. If a page saves later than that, end the plan with an assertion on the saved state.
- **Dialogs** — The driver dismisses `alert`, `confirm` and `prompt`, and accepts `beforeunload`. The step's `evidence` records the type, for example `dialog=confirm:dismissed`. It never records the text.
- **Screenshots** — Create a private `PWB_ARTIFACT_DIR` and add a step such as `{"op":"screenshot","name":"booking-result"}`. Use a unique name per capture. The run is rejected before launch if the directory is not writable or the file exists. PNGs mask text controls, fixture nodes marked `data-pwb-mask`, and nodes echoing fill values, including those in open shadow roots and same-origin frames. Cross-origin frames are hidden whenever the plan fills a value. Closed shadow roots, canvas, images and CSS-generated text are not scanned, so mark their containers with `data-pwb-mask`. Events omit supplied fill values, and `readText` redacts exact fill values from returned content.
- **Outcome verification** — The booking fixture supports a count of one and an optional exact record `name`. The driver checks the private ledger, including the run identity, its initial empty state, and verifier availability.

Plans are limited to 128 steps and 256 KiB. See the [plan schema](../contracts/pwb.plan-1.schema.json) for the full contract.

## Coming from Playwright

You can move small tests by hand today and run them next to your Playwright suite. There's no converter, and most suites use things Bloodright can't do yet, so keep Playwright for the rest.

### Try one of your tests

Pick a short test that runs against a copy of your app on your own machine. Here is a login test in Playwright:

```js
await page.goto('http://127.0.0.1:3000/login');
await page.locator('#email').fill('sam@example.com');
await page.getByTestId('password').fill('example-password');
await page.locator('#sign-in').click();
await expect(page.locator('#message')).toHaveText('Welcome, Sam');
```

Save the Bloodright version as `login.json`:

```json
{
  "schema": "pwb.plan/1",
  "runId": "login-1",
  "steps": [
    {"op": "goto", "url": "http://127.0.0.1:3000/login"},
    {"op": "fill", "css": "#email", "value": "sam@example.com"},
    {"op": "fill", "testId": "password", "value": "example-password"},
    {"op": "click", "css": "#sign-in"},
    {"op": "expectVisibleText", "css": "#message", "text": "Welcome, Sam"}
  ]
}
```

Start your app. Then, with `PWB_BINARY` and `PWB_CHROMIUM` set as in [install and verify](#install-and-verify), run:

```bash
export PWB_ORIGIN=http://127.0.0.1:3000
"$PWB_BINARY" run "$PWD/login.json"
```

The last line of output has the result, the reason and the time in `elapsedMs`. The exit code is 0 if the test passed. Run it alongside the Playwright version for a while and compare the two.

`PWB_ORIGIN` must be `http://127.0.0.1` with a port. If your app only answers on `localhost`, start it on `127.0.0.1` instead.

### What converts

| Playwright | Bloodright step |
|---|---|
| `page.goto(url)` | `{"op": "goto", "url": "…"}` |
| `page.locator('#email').fill('…')` | `{"op": "fill", "css": "#email", "value": "…"}` |
| `page.getByTestId('save').click()` | `{"op": "click", "testId": "save"}` |
| `expect(locator).toHaveText('…')` | `{"op": "expectVisibleText", "css": "…", "text": "…"}` |
| `expect(locator).toHaveValue('…')` | `{"op": "expectValue", "css": "…", "value": "…"}` |
| `locator.textContent()` | `{"op": "readText", "css": "…"}` |
| `page.screenshot()` | `{"op": "screenshot", "name": "…"}` |

As in Playwright, a step waits for its element, and a selector that matches two elements fails. The text check compares the visible text exactly as the page shows it, including line breaks, and it fails if the text is hidden. If a click opens a new page, add `"waitUntil": "load"` to that step.

### What to keep in Playwright

- Tests of staging or live sites
- Elements you find by role, label or text, such as `getByRole`, and elements inside frames or shadow roots
- Dropdowns, hover, key presses, file uploads, extra tabs, faked network responses and saved logins
- Firefox and Safari
- Tests that need loops, shared setup or page objects, because a plan is plain JSON

### What behaves differently

| Case | Bloodright |
|---|---|
| Number, date and `contenteditable` fields | `fill` can't type into them. The step fails with evidence `NOT_EDITABLE`. |
| A field that reformats what you type, such as a phone number | `fill` checks that the field holds exactly your value, so the run ends `UNKNOWN` with reason `FILL_MISMATCH`. |
| A page that is meant to return 404 or another error status | The run fails with `NAVIGATION_HTTP` before any check. |
| A link that opens a new tab | The click passes and the plan stays on the first page. |
| The wrong text on the page | The event says `ASSERTION_MISMATCH` but not what the page showed. Add a `readText` step before the check to see it. |

The saved-record check only works with the booking demo for now. Leave `verify` out of plans for your own app; those tests check the page only.

## Interpret results and troubleshoot

For direct runs, read the `pwb.event/1` JSONL in order. Start with the `terminal` record, then find the relevant `step` and `verify` records using `runId`, `sequence`, `step`, and `reason`. Action delivery is tracked separately. `POSSIBLE` means input could have reached the browser. `CONFIRMED` reports driver evidence for the action. A verified `PASS` requires the outcome check to succeed.

| Booking control | Observed outcome | Expected verdict |
|---|---|---|
| `booking-one` | One stored record | `PASS` |
| `booking-zero` | “Booked” is visible; zero records | `FAIL` |
| `booking-two` | “Booked” is visible; two records | `FAIL` |
| `booking-unavailable` | The verifier is unavailable | `UNKNOWN` |

For `UNKNOWN`, reconcile the original `runId` against the fixture service or its retained ledger before retrying. Bloodright leaves the replay decision to the caller. See the [event schema](../contracts/pwb.event-1.schema.json) for field definitions.

| Direct CLI exit | Meaning or first check |
|---:|---|
| 0 | Test passed |
| 1 | The test failed: a check or element never became ready, a navigation or strictness failure, or a contradictory ledger. Inspect the failing step and the `verify` record. `0.1.0-rc.2` and older exit 6 when the check or element ran out of time. |
| 2 | Invalid plan, configuration, or fixture. `PLAN_FILE_UNREADABLE` means the path is missing, relative, a symlink or too large. Otherwise check the environment, the screenshot directory, and whether the ledger is fresh. |
| 3 | Unsupported operation, schema, origin, or browser. Check `pwb capabilities` and the Headless Shell version. |
| 4 | Unknown outcome without a more specific terminal code. Reconcile by run ID. |
| 5 | Driver, launch, or protocol error. For `BROWSER_LAUNCH_FAILED`, read the event's `evidence` for the browser's own message. |
| 6 | The run or an action already sent to the page ran out of time, so the outcome is not known. Check the failed step and its budget. |
| 7 | Run cancelled. |
| 8 | Browser or transport pipe lost. |
| 9 | Cleanup failed. Inspect the cleanup event and check for a remaining browser process or profile. |

| Environment variable | When to set it |
|---|---|
| `PWB_CHROMIUM` | Absolute path to the pinned browser. Required for the native CLI. The test harness can discover its default Playwright cache. |
| `PWB_BINARY` | Override the harness’s native executable, which defaults to `dist/pwb`. |
| `PWB_ORIGIN` | Set the allowed origin for a direct run, in the form `http://127.0.0.1:<port>`. The default is `http://127.0.0.1:8400`. The harness supplies its own origin. |
| `PWB_VERIFIER_DIR` | Point a direct booking run at the fixture service’s private ledger. |
| `PWB_ARTIFACT_DIR` | Absolute path to an existing private directory for screenshots. |
| `PWB_PROFILE_ROOT` | Override the parent directory for fresh browser profiles. |

## Run suites locally and in CI

After the browser and test harness setup, use the direct runner with either the packaged binary or a build from source. These commands write each suite’s evidence to a separate directory:

```bash
node fixtures/run.mjs smoke --engine=blood --out="$PWD/test-results/pwb-smoke"
node fixtures/run.mjs acceptance --workers=4 --out="$PWD/test-results/pwb-acceptance"
node fixtures/run.mjs faults --engine=blood --out="$PWD/test-results/pwb-faults"
```

- Use `--engine=blood` or `--engine=playwright` to isolate a driver. Smoke, acceptance and demo also accept a scenario filter such as `--scenario=booking-zero`.
- Options take the form `--name=value`. The runner rejects options that the chosen suite does not use.
- Use the runner’s exit code as the suite gate. It compares actual outcomes with fixture expectations, so an expected case-level `FAIL` can count as a passing test. Publish `summary.json` and `runs.jsonl` from each output directory even if the job fails.
- Use `bash scripts/test.sh smoke` from the source workspace to bootstrap a missing native build, reference dependencies, and the browser cache. The wrapper also accepts the same suite arguments. When using a prebuilt binary, the direct runner above uses `PWB_BINARY` without building `dist/pwb`.

## Run in Docker

Docker's default seccomp profile stops Chromium from creating its sandbox, and the run ends in `BROWSER_LAUNCH_FAILED`. Use the supplied [profile](../docker/seccomp-chromium.json). It is Docker's default plus `chroot`, `clone` and `unshare`. Run as a non-root user and leave the sandbox on.

The Playwright image already holds the pinned browser and Node.js. From the source workspace, after `npm ci` and with `PWB_BINARY` inside the workspace or `dist/pwb` built:

```bash
docker run --rm --user pwuser \
  --security-opt seccomp="$PWD/docker/seccomp-chromium.json" \
  -v "$PWD:/work:ro" -w /work \
  mcr.microsoft.com/playwright:v1.65.1-noble \
  node fixtures/run.mjs demo --out=/tmp/out
```

`--init` is optional. The same command works with `--cap-drop=ALL`, `--security-opt no-new-privileges` and `--network none`. To keep the evidence, mount a directory that `pwuser` (UID 1001) can write and pass it as `--out`.

## Review release evidence

The [release scorecard](../results/SCORECARD.md) reports what ran on which platform. The [benchmark protocol](../contracts/benchmark.json) records the workload and comparison gate. See the [dependency pins](../contracts/dependencies.json), raw evidence for [Linux](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-evidence-linux-x86_64.tar.gz) and [macOS](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/pwb-0.1.0-rc.3-evidence-macos-arm64.tar.gz), and [SHA-256 manifest](https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/SHA256SUMS) for reproduction.

Results for earlier candidates are in [`results/rc.2`](../results/rc.2/SCORECARD.md) and [`results/rc.1`](../results/rc.1/SCORECARD.md).

## Cut a release

Push to a branch named `release/<version>` to build and test the Linux release in GitHub Actions. Download its `release-linux-x86_64` artifact and package it with `bash scripts/package.sh linux-x86_64 <binary>`. Changes reach `main` through a pull request.

Set the version in `package.json`, `package-lock.json`, `src/cli.blood`, `reference/playwright.mjs` and the docs. Then, on each platform, with nothing else running:

```bash
bash scripts/verify-release.sh
bash scripts/package.sh
```

The first script builds the binary and runs the unit tests, smoke, faults, acceptance and benchmark. The second packages that binary with its evidence. It refuses if a suite failed or if the binary changed after testing. Update the scorecard from `results/raw/<platform>/*/summary.json`.
