<p align="center">
  <img src="assets/bloodright-social-preview.png" width="820" alt="Bloodright by TestZeus. Chromium tests with independent outcome checks. The logo is a white B and R split by a blue lightning bolt.">
</p>

<p align="center">
  <a href="#try-it">Try it</a> ·
  <a href="#find-your-way-around">Code tour</a> ·
  <a href="docs/GUIDE.md">Guide</a> ·
  <a href="https://github.com/test-zeus-ai/bloodright/releases">Downloads</a> ·
  <a href="results/SCORECARD.md">Test results</a> ·
  <a href="LICENSE">Apache 2.0</a>
</p>

# Bloodright

<table align="center">
  <tr>
    <td align="center"><h1>2.5× as fast</h1><b>as Playwright from a cold start on Linux</b><br>about 260 ms instead of 650 ms</td>
    <td align="center"><h1>1.5× as fast</h1><b>as Playwright from a cold start on a Mac</b><br>about 240 ms instead of 380 ms</td>
  </tr>
</table>

**Bloodright is a browser test driver that starts cold, runs your test and cleans up much faster than Playwright. It also checks that the click really did something.**

Robin and Claude wrote it in [Blood](https://github.com/anomalyco/blood) for test automation engineers and SDETs.

We timed one full booking test on each driver: open a new browser, fill in the form, click, check the saved record, close everything. We ran it 100 times per driver, then did that twice more. These are the 95th percentile times, so 95 of every 100 runs were at least this quick:

| Machine | Bloodright | Playwright | Time saved |
|---|---:|---:|---:|
| Linux, 4-core Xeon VM | **256–260 ms** | 640–651 ms | **about 60%** |
| Mac, Apple M4 Pro | **236–244 ms** | 365–400 ms | **35–39%** |

We took these times on `0.1.0-rc.2`. The driver in `0.1.0-rc.3` differs only in its exit codes, and the scorecard has its own timings.

That's one local test with a new browser every time. Most Playwright suites keep one browser open and give each test a new context, and then **Playwright is faster**: on an Apple M5 Pro the same test took 97 ms in Playwright and 223 ms in Bloodright (medians of 100 runs). Bloodright can't keep a browser open between tests yet. So it helps most when you run one check at a time, such as in a git hook or a single pipeline step. Time it on your machine with `node fixtures/warm.mjs`.

All the numbers are in the [scorecard](results/SCORECARD.md), and you can [run the benchmark yourself](docs/GUIDE.md#cut-a-release).

The program is about 300 KB, plus the browser. It runs without Node.js.

## The bug it catches

You click **Confirm**. The page says "Booked" and your test goes green, but the booking was never saved.

Bloodright looks at the saved record as well as the page, so that test fails:

| What happened | Page says | Bloodright says |
|---|---|---|
| Saved once | Booked | `PASS` |
| Never saved | Booked | `FAIL` |
| Saved twice | Booked | `FAIL` |
| Can't check the record | Booked | `UNKNOWN` |

![The booking demo running in a terminal. The page check passes, then the record check fails because nothing was saved.](assets/bloodright-booking-tests.gif)

## Try it

You need a Mac with Apple Silicon on macOS 15 or newer, or a 64-bit Intel/AMD Linux machine. The demo also needs Git and Node.js 22 or newer. Run this in a terminal, not as root. It downloads Bloodright, checks the file, gets the test browser and runs the booking demo:

```bash
git clone --branch v0.1.0-rc.3 https://github.com/test-zeus-ai/bloodright.git
cd bloodright

[ "$(uname -s)" = Darwin ] && platform=macos-arm64 || platform=linux-x86_64
package=pwb-0.1.0-rc.3-$platform
curl -fsSLO https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/$package.tar.gz
curl -fsSLO https://github.com/test-zeus-ai/bloodright/releases/download/v0.1.0-rc.3/$package.tar.gz.sha256
shasum -a 256 -c $package.tar.gz.sha256 && tar -xzf $package.tar.gz
export PWB_BINARY="$PWD/$package/pwb"

npm ci --ignore-scripts
node node_modules/playwright-core/cli.js install --only-shell chromium
node fixtures/run.mjs demo --engine=blood
```

You should see `"runs": 4`, `"passed": 4` and `"failures": 0`. A run counts as passed when Bloodright gives the answer in the table above, so the two `FAIL`s and the `UNKNOWN` are what we want to see.

![Checking the download, unpacking Bloodright and printing its version on Linux.](assets/bloodright-install.gif)

- **On a Mac,** stick to the commands above. Apple hasn't notarized the program yet, so macOS may block a copy you download in a web browser.
- **On Ubuntu 23.10 or newer,** the system blocks the test browser's sandbox until you allow it. Run this once from the `bloodright` folder:

  ```bash
  sudo cp linux/bloodright-chromium.apparmor /etc/apparmor.d/bloodright-chromium
  sudo apparmor_parser -r /etc/apparmor.d/bloodright-chromium
  ```

- **If the browser still won't start on Linux,** see [browser setup](docs/GUIDE.md#set-up-the-browser-and-test-harness) or [Docker](docs/GUIDE.md#run-in-docker).

## What a test looks like

You write a small JSON file. There's nothing to compile:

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

The `verify` line says exactly one booking must exist when the test ends. You can also read text, check a field's value, and take screenshots that mask whatever you typed. [Run this one yourself](docs/GUIDE.md#run-the-sample-plan-directly).

## What it can't do yet

This is an early release candidate, so please don't swap out your Playwright suite for it. You can [try one of your own tests](docs/GUIDE.md#coming-from-playwright) next to it.

- It only opens pages on your own machine at `http://127.0.0.1:<port>`. Other addresses, including `http://localhost`, are refused. If a page sends the browser to another address, Bloodright stops the test once that page has opened. It doesn't block the request, or images, scripts and API calls to other addresses.
- It handles one page at a time, in one pinned version of Chromium.
- The saved-record check only works with the booking demo in this repo. It can't connect to your own database or API yet.

## Find your way around

```text
bloodright/
├── src/          The driver, written in Blood
├── browser/      JavaScript that runs inside the page to find and check elements
├── native/       C code that starts and stops the browser
├── reference/    The same test runner built on Playwright, for comparison
├── fixtures/     Test pages, expected results and the script that runs them
├── contracts/    Formats for test files and results, benchmark rules, other licenses
├── scripts/      Build, test and package
├── results/      Scorecards and test records
├── docs/         The full guide
├── assets/       Logo, banner and GIFs
├── docker/       Sandbox settings for Docker
├── linux/        Sandbox settings for Ubuntu 23.10 and newer
└── .github/      Tests that run on GitHub
```

### Follow one test through the code

Reading in this order takes you from the test file to the verdict:

1. [`fixtures/booking.plan.json`](fixtures/booking.plan.json) is the test shown above, ready to run.
2. [`src/cli.blood`](src/cli.blood) reads the file, and [`src/plan.blood`](src/plan.blood) rejects it if anything is wrong.
3. [`src/runtime.blood`](src/runtime.blood) runs the show. It starts the browser through [`native/process.c`](native/process.c), then works through the steps.
4. [`src/actions.blood`](src/actions.blood) does the clicking and typing. It asks [`browser/helper.js`](browser/helper.js) whether the element is ready, and talks to Chromium through [`src/cdp.blood`](src/cdp.blood).
5. [`src/evidence.blood`](src/evidence.blood) compares the saved record with what the test expected and prints each result as a line of JSON.

[`reference/playwright.mjs`](reference/playwright.mjs) runs the same test files with Playwright. [`fixtures/run.mjs`](fixtures/run.mjs) runs both drivers and compares each one with the expected results in [`fixtures/cases.mjs`](fixtures/cases.mjs).

### Fork it and make a change

To build it you need Bash, Clang 16 or newer, Python 3, `curl` and Node.js 22 or newer. Fork the repo on GitHub, then:

```bash
git clone https://github.com/YOUR-USERNAME/bloodright.git
cd bloodright
unset PWB_BINARY
bash scripts/test.sh demo
```

That builds Bloodright, gets the test browser and runs the booking demo on both drivers. You should see 8 runs and 0 failures. The `unset` line makes sure you're testing your own build if you downloaded one earlier. On Ubuntu 23.10 or newer, do the sandbox step from [Try it](#try-it) first.

| To change | Edit |
|---|---|
| A test page, or what we expect from it | `fixtures/server.mjs` and `fixtures/cases.mjs` |
| How a click or typing works | `src/actions.blood` and `browser/helper.js` |
| The steps a test can use | `src/plan.blood`, `src/runtime.blood`, `reference/` and `contracts/pwb.plan-1.schema.json` |

Rebuild after you edit `src/`, `browser/` or `native/`, because the test script won't do it for you. Then try one test page on both drivers:

```bash
bash scripts/build.sh
node fixtures/run.mjs smoke --scenario=overlay
```

Before you open a pull request, run the rest of the checks in [contributing](CONTRIBUTING.md). GitHub runs them again on Linux and Mac.

## Learn more

- [Coming from Playwright](docs/GUIDE.md#coming-from-playwright) shows which tests you can move today and how to try one.
- The [guide](docs/GUIDE.md) covers writing tests, reading results, CI and Docker.
- The [scorecard](results/SCORECARD.md) has the test results. All 782 acceptance runs matched on both Linux and Mac.
- The [changelog](CHANGELOG.md) lists what's new.

Found a bug, or a click it gets wrong? Please [open an issue](https://github.com/test-zeus-ai/bloodright/issues). A small page that shows the problem helps most.

## License

[Apache 2.0](LICENSE). Bloodright includes parts of the Blood standard library, listed in [NOTICE](NOTICE). Chromium and Playwright are downloaded separately under their own licenses.

<p align="center">
  <img src="assets/bloodright.svg" width="48" height="48" alt=""><br>
  Made by <a href="https://www.testzeus.com">TestZeus</a>
</p>
