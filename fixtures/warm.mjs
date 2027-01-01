// Times Bloodright from cold against Playwright reusing one open browser, the way most suites run.
// Usage: node fixtures/warm.mjs [--runs=50]. Not part of the release gate.
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { fixtures } from './server.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const mac = process.platform === 'darwin';
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? join(homedir(), mac ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
const executablePath = resolve(process.env.PWB_CHROMIUM ?? join(cache, 'chromium_headless_shell-1255',
  mac ? 'chrome-headless-shell-mac-arm64' : 'chrome-headless-shell-linux64', 'chrome-headless-shell'));
const native = resolve(process.env.PWB_BINARY ?? join(root, 'dist/pwb'));
const [, count] = /^--runs=([1-9]\d*)$/.exec(process.argv[2] ?? '--runs=50') ?? [];
if (!count || process.argv.length > 3) throw new Error('Usage: node fixtures/warm.mjs [--runs=50]');
const runs = Number(count), warmup = 5, name = 'Fixture Customer';

const temporary = mkdtempSync('/tmp/pwb-warm-');
const ledger = join(temporary, 'ledger');
mkdirSync(ledger, {mode: 0o700});
const fixture = await fixtures(ledger);
const saved = id => {
  const {count: rows, names} = JSON.parse(readFileSync(join(ledger, id + '.json')));
  return rows === 1 && names[0] === name;
};

function bloodright(id) {
  const plan = join(temporary, id + '.json');
  writeFileSync(plan, JSON.stringify({schema: 'pwb.plan/1', runId: id, steps: [
    {op: 'goto', url: fixture.origin + '/cases/' + id},
    {op: 'fill', testId: 'booking-name', value: name},
    {op: 'click', testId: 'confirm-now'},
    {op: 'expectVisibleText', css: '#result', text: 'Booked'},
  ], verify: {fixture: 'bookings', key: id, count: 1, name}}));
  const env = {...process.env, PWB_ORIGIN: fixture.origin, PWB_CHROMIUM: executablePath,
    PWB_PROFILE_ROOT: temporary, PWB_VERIFIER_DIR: ledger};
  return new Promise((done, fail) => {
    const child = spawn(native, ['run', plan], {env, stdio: 'ignore'});
    child.on('error', fail);
    child.on('close', code => done(code === 0));
  });
}

async function playwright(browser, id) {
  const context = await browser.newContext({viewport: {width: 1280, height: 720}});
  const page = await context.newPage();
  await page.goto(fixture.origin + '/cases/' + id, {waitUntil: 'domcontentloaded'});
  await page.getByTestId('booking-name').fill(name);
  await page.getByTestId('confirm-now').click();
  await page.locator('#result', {hasText: /^Booked$/}).waitFor();
  const passed = saved(id);
  await context.close();
  return passed;
}

const percentile = (values, p) => Number(values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1].toFixed(1));
const times = {bloodrightCold: [], playwrightOpenBrowser: []};
let browser, failures = 0;
try {
  browser = await chromium.launch({executablePath, chromiumSandbox: true});
  const arms = Object.entries({bloodrightCold: bloodright, playwrightOpenBrowser: id => playwright(browser, id)});
  for (let run = 0; run < warmup + runs; run++) {
    // Take turns going first, so neither driver always follows the other.
    for (const [arm, job] of run % 2 ? arms : arms.toReversed()) {
      const id = arm + '-' + run;
      fixture.add(id, 'booking-one');
      const began = performance.now();
      const passed = await job(id);
      if (!passed) failures++;
      if (run >= warmup) times[arm].push(performance.now() - began);
    }
  }
} finally {
  await browser?.close();
  await fixture.close();
  rmSync(temporary, {force: true, recursive: true});
}
console.log(JSON.stringify({platform: process.platform, arch: process.arch, runs, failures,
  ...Object.fromEntries(Object.entries(times).map(([arm, values]) => [arm, {p50Ms: percentile(values, .5), p95Ms: percentile(values, .95)}]))}, null, 2));
if (failures) process.exitCode = 1;
