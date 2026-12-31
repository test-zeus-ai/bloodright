import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { artifactProblem, boundedJson, claim, exitCode, fresh, ledger, operations, outcome, scopedUrl, unsupported, validate, version } from './contract.mjs';

const start = performance.now();
const config = {
  origin: process.env.PWB_ORIGIN ?? 'http://127.0.0.1:8400',
  browser: process.env.PWB_CHROMIUM ?? '',
  profiles: process.env.PWB_PROFILE_ROOT ?? tmpdir(),
  artifacts: process.env.PWB_ARTIFACT_DIR ?? '',
  verifier: process.env.PWB_VERIFIER_DIR ?? '',
};
let runId = '', sequence = 0, stepNumber = 0, delivery = 'NONE', cancelled = false;
let browser, context, disconnected = false, possible = false, launchNote = '';
let dialogs = [];
const takeDialogs = () => { const seen = dialogs.join(';'); dialogs = []; return seen; };
const emit = (phase, result, reason, evidence = '') => {
  process.stdout.write(JSON.stringify({
    schema: 'pwb.event/1', engine: 'playwright', runId, sequence: ++sequence, step: stepNumber,
    phase, elapsedMs: Math.floor(performance.now() - start), delivery, attempt: 1, result, reason, evidence,
  }) + '\n');
};
const terminal = (final, evidence = '') => { emit('terminal', final.result, final.reason, evidence); process.exitCode = exitCode(final); };
const status = reason => unsupported(reason) ? 'UNSUPPORTED' : 'INVALID';
const error = reason => Object.assign(new Error(reason), {pwbReason: reason});
function remaining(end) {
  if (cancelled) throw error('CANCELLED');
  const time = Math.ceil(end - performance.now());
  if (time < 1) throw error('TIMEOUT');
  return time;
}
const onSignal = () => {
  cancelled = true;
  void browser?.close().catch(() => {});
};

const cssValue = text => [...text].map(char => {
  const cp = char.codePointAt(0);
  return char === '"' || char === '\\' || cp < 32 || cp === 127 ? '\\' + cp.toString(16) + ' ' : char;
}).join('');
const locatorFor = (page, s) => page.locator('css:light=' + (s.css ?? '[data-testid="' + cssValue(s.testId) + '"]'));
// Longest first, so a shorter value cannot split a longer one.
const scrub = (text, secrets) => secrets.toSorted((a, b) => b.length - a.length).reduce((v, secret) => v.replaceAll(secret, '[redacted]'), text);

async function verify(plan, end) {
  const check = plan.verify;
  const stop = Math.min(end, performance.now() + 500);
  do {
    const observed = ledger(config.verifier, check.key);
    if (observed?.available === false) break;
    if (observed?.settled) {
      const same = observed.count === check.count && (check.name == null || observed.names[0] === check.name);
      emit('verify', same ? 'PASS' : 'FAIL', same ? 'RECORD_CONFIRMED' : 'RECORD_CONTRADICTED',
        'count=' + observed.count + ';expected=' + check.count);
      return same ? outcome() : outcome('FAIL', 'RECORD_CONTRADICTED');
    }
    if (cancelled || performance.now() >= stop) break;
    await delay(10);
  } while (true);
  emit('verify', 'UNKNOWN', 'VERIFIER_UNAVAILABLE');
  return outcome('UNKNOWN', 'VERIFIER_UNAVAILABLE');
}

async function assertion(locator, step, end) {
  let last = 'NOT_FOUND';
  while (performance.now() < end) {
    remaining(end);
    const count = await locator.count();
    if (count > 1) return 'STRICT_LOCATOR';
    if (count === 1) {
      if (step.op === 'expectVisibleText' && !await locator.isVisible()) last = 'NOT_VISIBLE';
      else {
        const options = {timeout: remaining(end)};
        const actual = step.op === 'expectValue' ? await locator.inputValue(options) : await locator.innerText(options);
        if (actual === (step.text ?? step.value)) return 'READY';
        last = 'ASSERTION_MISMATCH';
      }
    }
    await delay(Math.min(20, Math.max(1, end - performance.now())));
  }
  return last;
}

function reasonOf(e, action, end) {
  if (cancelled) return 'CANCELLED';
  if (disconnected) return 'BROWSER_LOSS';
  if (e.pwbReason === 'TIMEOUT' && ['expectVisibleText', 'expectValue'].includes(action)) return 'ASSERTION_TIMEOUT';
  if (e.pwbReason) return e.pwbReason;
  if (/strict mode violation/.test(e.message)) return 'STRICT_LOCATOR';
  if (/net::ERR_|NS_ERROR_/.test(e.message)) return 'NAVIGATION_NETWORK';
  if (e.name === 'TimeoutError' || performance.now() >= end) {
    if (action === 'fill' || action === 'click') return 'ACTION_TIMEOUT';
    if (action === 'expectVisibleText' || action === 'expectValue') return 'ASSERTION_TIMEOUT';
    return 'TIMEOUT';
  }
  return 'PLAYWRIGHT_DRIVER_ERROR';
}

async function run(plan) {
  const end = start + (plan.timeoutMs ?? 30000);
  const secrets = plan.steps.filter(s => s.op === 'fill' && s.value).map(s => s.value);
  const { chromium } = await import('playwright-core');
  try { browser = await chromium.launch({
    executablePath: config.browser, chromiumSandbox: true, headless: true, timeout: remaining(end),
    handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false,
    env: {...process.env, TMPDIR: config.profiles},
  }); } catch (e) {
    if (cancelled || e.name === 'TimeoutError') throw e;
    const lines = e.message.replace(/\u001b\[[0-9;]*m/g, '');
    launchNote = (/(?:FATAL|ERROR):.*/.exec(lines) ?? /.*(?:spawn |exist|ENOENT|EACCES).*/.exec(lines) ?? /.*/.exec(lines))[0]
      .replace(/[^\x20-\x7e]/g, '?').slice(0, 300);
    throw error('BROWSER_LAUNCH_FAILED');
  }
  browser.on('disconnected', () => { disconnected = true; });
  if (browser.version() !== version) return outcome('UNSUPPORTED', 'UNSUPPORTED_BROWSER_VERSION');
  context = await browser.newContext({viewport: {width: 1280, height: 720}, deviceScaleFactor: 1});
  let signal = 0;
  await context.exposeBinding('pwbReferenceInput', ({frame, page}) => { if (frame === page.mainFrame()) signal++; });
  await context.addInitScript(() => {
    for (const type of ['pointerdown', 'beforeinput', 'input', 'click']) {
      window.addEventListener(type, event => {
        if (event.isTrusted) void globalThis.pwbReferenceInput().catch(() => {});
      }, {capture: true});
    }
  });
  const page = await context.newPage();
  page.on('dialog', dialog => {
    const accept = dialog.type() === 'beforeunload';
    if (dialogs.length < 8) dialogs.push('dialog=' + dialog.type() + ':' + (accept ? 'accepted' : 'dismissed'));
    void (accept ? dialog.accept() : dialog.dismiss()).catch(() => {});
  });
  const validCss = await page.evaluate(selectors => {
    try { selectors.forEach(css => document.querySelectorAll(css)); return true; } catch { return false; }
  }, plan.steps.flatMap(s => s.css == null ? [] : [s.css]));
  if (!validCss) return outcome('INVALID', 'INVALID_SELECTOR');
  if (plan.verify && !claim(config.verifier, runId)) return outcome('INVALID', 'FIXTURE_NOT_FRESH');
  let mainResponse;
  page.on('response', response => {
    const request = response.request();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) mainResponse = response;
  });
  for (const step of plan.steps) {
    stepNumber++;
    delivery = 'NONE';
    emit('step', 'STARTED', step.op);
    const stop = Math.min(end, performance.now() + (step.timeoutMs ?? 5000));
    const action = step.op === 'click' || step.op === 'fill';
    const beforeInput = signal;
    try {
      const options = {timeout: remaining(stop)};
      if (step.op !== 'goto' && !scopedUrl(page.url(), config.origin)) throw error('UNSUPPORTED_REDIRECT');
      if (step.op === 'goto') {
        const response = await page.goto(step.url, {...options, waitUntil: step.waitUntil ?? 'domcontentloaded'});
        if (!scopedUrl(page.url(), config.origin)) throw error('UNSUPPORTED_REDIRECT');
        if (response && response.status() >= 400) throw error('NAVIGATION_HTTP');
      } else if (step.op === 'screenshot') {
        const hide = await page.evaluate(async values => {
          const nodes = new Set(), roots = [];
          const echoes = node => values.some(value => node.textContent.includes(value));
          const scan = root => {
            if (root.documentElement?.style) roots.push(root.documentElement);
            if (root.host && echoes(root) && ![...root.children].some(echoes)) nodes.add(root.host);
            for (const node of root.querySelectorAll('*')) {
              if (node.matches('input,textarea,[contenteditable],[data-pwb-mask]')) nodes.add(node);
              else if (!node.matches('html,head,head *,script,style') && echoes(node) && ![...node.children].some(echoes)) nodes.add(node);
              if (node.shadowRoot) scan(node.shadowRoot);
              if (node.matches('iframe,frame')) {
                if (node.contentDocument) scan(node.contentDocument); else if (values.length) nodes.add(node);
              }
            }
          };
          scan(document);
          const previous = [...new Set([...nodes, ...roots])].filter(node => node?.style).map(node => [node, node.getAttribute('style')]);
          // Glyphs can overhang the area Chromium repaints. A new layer redraws each document in full.
          for (const root of roots) root.style.setProperty('will-change', 'opacity', 'important');
          for (const node of nodes) {
            if (!node?.style) continue;
            for (const [key, value] of [['transition', 'none'], ['animation', 'none'], ['opacity', '0']]) {
              node.style.setProperty(key, value, 'important');
            }
          }
          globalThis.pwbMaskNodes = previous;
          for (let i = 0; i < 2; i++) await new Promise(resolve => requestAnimationFrame(resolve));
          return previous.length;
        }, secrets);
        if (!Number.isInteger(hide)) throw error('MASK_FAILED');
        const png = await page.screenshot({type: 'png', animations: 'allow', timeout: remaining(stop)});
        await page.evaluate(() => {
          for (const [node, style] of globalThis.pwbMaskNodes ?? []) {
            if (style === null) node.removeAttribute('style');
            else node.setAttribute('style', style);
          }
          delete globalThis.pwbMaskNodes;
        });
        writeFileSync(join(config.artifacts, step.name + '.png'), png, {flag: 'wx', mode: 0o600});
      } else if (action) {
        const locator = locatorFor(page, step);
        delivery = 'POSSIBLE';
        emit('dispatch', 'STARTED', step.op);
        if (step.op === 'fill') {
          // The plan contract covers text inputs and textareas only.
          for (;;) {
            if (await locator.evaluate(node => node instanceof HTMLTextAreaElement || (node instanceof HTMLInputElement &&
                ['text', 'search', 'url', 'tel', 'email', 'password'].includes(node.type)), undefined, {timeout: remaining(stop)})) break;
            await delay(20);
            // Check after the wait, which can overrun on a busy machine. Nothing has been typed yet.
            if (stop - performance.now() < 25) throw Object.assign(error('ACTION_TIMEOUT'), {beforeInput: true});
          }
          await locator.fill(step.value, options);
          possible = true;
          if (await locator.inputValue({timeout: remaining(stop)}) !== step.value) throw error('FILL_MISMATCH');
        } else {
          const navigated = step.waitUntil && page.waitForEvent('framenavigated', {
            predicate: frame => frame === page.mainFrame(), timeout: remaining(stop),
          });
          if (navigated) void navigated.catch(() => {});
          await locator.click(options);
          possible = true;
          if (navigated) {
            await navigated;
            if (step.waitUntil !== 'commit') await page.waitForLoadState(step.waitUntil, {timeout: remaining(stop)});
            if (!scopedUrl(page.url(), config.origin)) throw error('UNSUPPORTED_REDIRECT');
            if (mainResponse && mainResponse.url() === page.url() && mainResponse.status() >= 400) throw error('NAVIGATION_HTTP');
          }
        }
        delivery = 'CONFIRMED';
      } else if (step.op === 'readText') {
        const text = await locatorFor(page, step).textContent(options);
        emit('step', 'PASS', 'STEP_COMPLETE', scrub(text ?? '', secrets));
        continue;
      } else {
        const state = await assertion(locatorFor(page, step), step, stop);
        if (state !== 'READY') {
          const reason = state === 'STRICT_LOCATOR' ? state : 'ASSERTION_TIMEOUT';
          emit('step', 'FAIL', reason, state);
          return outcome('FAIL', reason);
        }
      }
      emit('step', 'PASS', step.op === 'goto' ? 'NAVIGATION_READY' : step.op === 'screenshot' ? 'PNG_SAVED' : 'STEP_COMPLETE',
        step.op === 'screenshot' ? step.name + '.png' : takeDialogs());
    } catch (e) {
      const reason = reasonOf(e, step.op, stop);
      const definitelyBefore = reason === 'STRICT_LOCATOR' || e.beforeInput ||
        (reason === 'ACTION_TIMEOUT' && !disconnected && signal === beforeInput && /\"click\"|locator\.(click|fill|evaluate)/.test(e.message));
      const possiblySent = action && !definitelyBefore;
      possible ||= possiblySent;
      if (!possiblySent) delivery = 'NONE';
      const result = possiblySent ? 'UNKNOWN' : unsupported(reason) ? 'UNSUPPORTED' :
        ['NAVIGATION_HTTP', 'NAVIGATION_NETWORK', 'ACTION_TIMEOUT', 'ASSERTION_TIMEOUT', 'STRICT_LOCATOR'].includes(reason)
          ? 'FAIL' : 'ERROR';
      emit('step', result, reason);
      return outcome(result, reason);
    }
  }
  return outcome();
}

async function main() {
  const [command, path, ...extra] = process.argv.slice(2);
  if (command === '--version') { console.log('pwb reference 0.1.0-rc.2 (Playwright 1.65.1)'); return; }
  if (command === 'capabilities') {
    console.log(JSON.stringify({engine: 'playwright', plan: 'pwb.plan/1', events: 'pwb.event/1',
      browser: version, scope: 'loopback-chromium', ops: operations}));
    return;
  }
  if (command !== 'run' || !path || extra.length) { process.exitCode = 2; return; }
  let plan;
  try {
    if (!isAbsolute(path)) throw Object.assign(error('PLAN_FILE_UNREADABLE'), {unreadable: true});
    plan = boundedJson(path);
  } catch (e) { terminal(outcome('INVALID', e.unreadable ? 'PLAN_FILE_UNREADABLE' : 'INVALID_PLAN_JSON')); return; }
  runId = typeof plan?.runId === 'string' ? plan.runId : '';
  const invalid = validate(plan, config);
  if (invalid) { terminal(outcome(status(invalid), invalid)); return; }
  for (const step of plan.steps) {
    const problem = step.op === 'screenshot' && artifactProblem(config.artifacts, step.name);
    if (problem) { terminal(outcome('INVALID', problem), step.name + '.png'); return; }
  }
  if (plan.verify && !fresh(config.verifier, runId)) { terminal(outcome('INVALID', 'FIXTURE_NOT_FRESH')); return; }
  process.on('SIGTERM', onSignal);
  process.on('SIGINT', onSignal);
  process.on('SIGHUP', onSignal);
  process.env.TMPDIR = config.profiles;
  emit('run', 'STARTED', 'ENGINE_SELECTED', version);
  let final;
  try { final = await run(plan); }
  catch (e) { final = outcome(cancelled && possible ? 'UNKNOWN' : 'ERROR', reasonOf(e, '', Infinity)); }
  if (possible && plan.verify) {
    const verified = await verify(plan, start + (plan.timeoutMs ?? 30000));
    if (final.result === 'PASS' || (final.result === 'UNKNOWN' && verified.result === 'FAIL' &&
        !['CANCELLED', 'BROWSER_LOSS', 'TIMEOUT'].includes(final.reason))) final = verified;
  } else if (final.result === 'PASS' && plan.verify) {
    final = outcome('FAIL', 'NO_MUTATION_OBSERVED');
  }
  const close = (async () => {
    if (context && !disconnected) await context.close().catch(() => {});
    if (browser) await browser.close();
    return true;
  })().catch(() => false);
  const timer = new AbortController();
  const timedOut = delay(2300, false, {signal: timer.signal}).catch(() => false);
  const clean = await Promise.race([close, timedOut]);
  timer.abort();
  emit('cleanup', clean ? 'PASS' : 'ERROR', clean ? 'RESOURCES_CLOSED' : 'CLEANUP_FAILED');
  if (!clean) final = outcome('ERROR', 'CLEANUP_FAILED');
  else if (cancelled && final.result === 'PASS') final = outcome(possible ? 'UNKNOWN' : 'ERROR', 'CANCELLED');
  process.off('SIGTERM', onSignal);
  process.off('SIGINT', onSignal);
  process.off('SIGHUP', onSignal);
  terminal(final, final.reason === 'BROWSER_LAUNCH_FAILED' ? launchNote : '');
  if (!clean) process.stdout.write('', () => process.exit(9));
}

await main();
