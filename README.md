<p align="center">
  <img src="assets/bloodright-social-preview.png" width="820" alt="Bloodright by TestZeus. Chromium tests with independent outcome checks. The logo is a white B and R split by a blue lightning bolt.">
</p>

<p align="center">
  <a href="#try-it">Try it</a> ·
  <a href="docs/GUIDE.md">Guide</a> ·
  <a href="https://github.com/test-zeus-ai/bloodright/releases">Downloads</a> ·
  <a href="results/SCORECARD.md">Test results</a> ·
  <a href="LICENSE">Apache 2.0</a>
</p>

# Bloodright

**A browser test driver that is much faster than Playwright from a cold start, and checks that the action really happened.**

Written in [Blood](https://github.com/anomalyco/blood) by Robin and Claude, for test automation engineers and SDETs.

## Why you might like it

You click **Confirm**. The page says "Booked". Your test goes green. But the booking was never saved.

Bloodright catches that. After the click, it looks at the saved record as well as the page:

| What happened | Page says | Bloodright says |
|---|---|---|
| Saved once | Booked | `PASS` |
| Never saved | Booked | `FAIL` |
| Saved twice | Booked | `FAIL` |
| Can't check the record | Booked | `UNKNOWN` |

![The booking demo running in a terminal. The page check passes, then the record check fails because nothing was saved.](assets/bloodright-booking-tests.gif)

## How much faster?

We timed one complete booking test: start a new browser, fill the form, click, check the record and clean up. Each number is the 95th percentile, across three batches of 100 runs per driver.

| Machine | Bloodright | Playwright | Time saved |
|---|---:|---:|---:|
| Linux, 4-core Xeon VM | 256–260 ms | 640–651 ms | **about 60%** |
| Mac, Apple M4 Pro | 236–244 ms | 365–400 ms | **35–39%** |

These numbers are for one local test with a new browser each time. We haven't compared this version with Playwright reusing an open browser. The [scorecard](results/SCORECARD.md) has the details, and you can [run the benchmark yourself](docs/GUIDE.md#cut-a-release).

The program is about 300 KB, plus the browser, and it doesn't need Node.js to run.

## Try it

You need a Mac with Apple Silicon on macOS 15 or newer, or a 64-bit Intel/AMD Linux machine, plus Git and Node.js 22 or newer for the demo. Run this in a terminal, not as root:

```bash
git clone --branch v0.1.0-rc.2 https://github.com/test-zeus-ai/bloodright.git
cd bloodright

# Download Bloodright and check the file
[ "$(uname -s)" = Darwin ] && platform=macos-arm64 || platform=linux-x86_64
package=pwb-0.1.0-rc.2-$platform
curl -fsSLO https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.2/$package.tar.gz
curl -fsSLO https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.2/$package.tar.gz.sha256
shasum -a 256 -c $package.tar.gz.sha256 && tar -xzf $package.tar.gz
export PWB_BINARY="$PWD/$package/pwb"

# Get the test browser, then run the booking demo
npm ci --ignore-scripts
node node_modules/playwright-core/cli.js install --only-shell chromium
node fixtures/run.mjs demo --engine=blood
```

You should see `"runs": 4`, `"passed": 4` and `"failures": 0`. The demo passes when Bloodright gives the right answer for all four rows in the first table, including the two `FAIL`s.

![Checking the download, unpacking Bloodright and printing its version on Linux.](assets/bloodright-install.gif)

- **On a Mac,** use the commands above rather than downloading in a web browser. The program isn't notarized by Apple yet, so macOS may block a browser download.
- **On Ubuntu 23.10 or newer,** the system blocks the test browser's sandbox until you allow it. Run this once from the `bloodright` folder:

  ```bash
  sudo cp linux/bloodright-chromium.apparmor /etc/apparmor.d/bloodright-chromium
  sudo apparmor_parser -r /etc/apparmor.d/bloodright-chromium
  ```

- **If the browser still won't start on Linux,** see [browser setup](docs/GUIDE.md#set-up-the-browser-and-test-harness) or [Docker](docs/GUIDE.md#run-in-docker).

## What a test looks like

A test is a small JSON file. There is no code to compile:

```json
{
  "schema": "pwb.plan/1",
  "runId": "case-042",
  "steps": [
    {"op": "goto", "url": "http://127.0.0.1:8400/booking"},
    {"op": "fill", "css": "#name", "value": "Robin"},
    {"op": "click", "css": "#confirm"},
    {"op": "expectVisibleText", "css": "#result", "text": "Booked"}
  ],
  "verify": {"fixture": "bookings", "key": "case-042", "count": 1}
}
```

The `verify` line is the part that matters: exactly one booking must exist. You can also read text, check a field's value and take screenshots with typed values masked. [Run this one yourself](docs/GUIDE.md#run-the-sample-plan-directly).

## What it can't do yet

This is an early release candidate, so please don't replace your Playwright suite with it:

- It tests pages on your own machine (`localhost`), one page at a time, in one pinned version of Chromium.
- The saved-record check works with the included booking demo. It doesn't connect to your own database or API yet.

## Learn more

- [Guide](docs/GUIDE.md): writing tests, reading results, CI, Docker and building from source
- [Test results](results/SCORECARD.md): 782 of 782 acceptance runs matched on both Linux and Mac
- [Changelog](CHANGELOG.md)

Found a bug, or a click it gets wrong? Please [open an issue](https://github.com/test-zeus-ai/bloodright/issues). A small page that shows the problem helps most. To send a fix, see [contributing](CONTRIBUTING.md).

## License

[Apache 2.0](LICENSE). Bloodright includes parts of the Blood standard library, listed in [NOTICE](NOTICE). Chromium and Playwright are downloaded separately under their own licenses.

<p align="center">
  <img src="assets/bloodright.svg" width="48" height="48" alt=""><br>
  Made by <a href="https://www.testzeus.com">TestZeus</a>
</p>
