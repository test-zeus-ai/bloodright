import { spawn, execFileSync } from 'node:child_process';
import { accessSync, appendFileSync, chmodSync, constants, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { fixtures } from './server.mjs';
import { booking, core, regressions, variants } from './cases.mjs';
import { exitCode } from '../reference/contract.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const argv = process.argv.slice(2);
const mode = argv[0] ?? 'smoke';
const allowed = {
  smoke: ['engine','out','time-scale','repeats','scenario','workers'], acceptance: ['engine','out','time-scale','repeats','scenario','workers'],
  demo: ['engine','out','time-scale','scenario','workers'], faults: ['engine','out','time-scale'],
  benchmark: ['engine','out','time-scale','measured','warmup','batches'],
};
// Reject anything this mode would otherwise ignore.
if (!Object.hasOwn(allowed, mode)) throw new Error('Expected smoke, acceptance, demo, faults, or benchmark');
for (const arg of argv.slice(1)) {
  const [, name, value] = /^--([a-z-]+)=(.+)$/s.exec(arg) ?? [];
  if (!name || !allowed[mode].includes(name)) throw new Error('Unknown option for ' + mode + ': ' + arg + '. Use --name=value with ' + allowed[mode].join(', ') + '.');
  if (['repeats','workers','measured','batches'].includes(name) && !/^[1-9]\d*$/.test(value)) throw new Error('--' + name + ' must be a positive integer.');
  if (name === 'warmup' && !/^\d+$/.test(value)) throw new Error('--warmup must be zero or a positive integer.');
  if (name === 'engine' && !(mode === 'faults' ? ['blood'] : ['both','blood','playwright']).includes(value)) throw new Error('Unsupported engine for ' + mode + ': ' + value);
}
const option = (name, fallback) => argv.find(arg => arg.startsWith('--' + name + '='))?.slice(name.length + 3) ?? fallback;
const timeScale = Number(option('time-scale', 1));
if (!Number.isFinite(timeScale) || timeScale < 1 || timeScale > 5) throw new Error('Time scale must be between 1 and 5.');
if (mode === 'benchmark' && timeScale !== 1) throw new Error('Benchmarks require unscaled deadlines.');
const scaled = n => Math.ceil(n * timeScale);
const folder = process.platform === 'darwin' ? 'chrome-headless-shell-mac-arm64' : 'chrome-headless-shell-linux64';
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (process.platform === 'darwin'
  ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright'));
const chromium = resolve(process.env.PWB_CHROMIUM ?? join(cache, 'chromium_headless_shell-1255', folder, 'chrome-headless-shell'));
const native = resolve(process.env.PWB_BINARY ?? join(root, 'dist/pwb'));
const choice = option('engine', mode === 'faults' ? 'blood' : 'both');
const drivers = choice === 'both' ? ['blood', 'playwright'] : [choice];
const engines = {
  blood: [native, []],
  playwright: [process.execPath, [join(root, 'reference/playwright.mjs')]],
};
const reportDir = resolve(option('out', join(root, 'results/raw/' + mode)));
mkdirSync(reportDir, {recursive: true, mode: 0o700});
const rawPath = join(reportDir, 'runs.jsonl');
writeFileSync(rawPath, '', {mode: 0o600});
const temporary = mkdtempSync('/tmp/pwb-');
const ledger = join(temporary, 'ledger');
mkdirSync(ledger, {mode: 0o700});
const fixture = await fixtures(ledger);
const rows = [];
const stamp = Date.now().toString(36);
let serial = 0;
let active = new Set();
let stopping = false;
const childSignal = () => {
  stopping = true;
  for (const child of active) child.kill('SIGTERM');
};
process.on('SIGINT', childSignal);
process.on('SIGTERM', childSignal);

function collect(driver, path, env, item, observed) {
  const [program, args] = engines[driver];
  return new Promise(resolveResult => {
    const began = performance.now();
    const child = spawn(program, [...args, 'run', path], {env, stdio: ['ignore', 'pipe', 'pipe']});
    active.add(child);
    let stdout = '', stderr = '', parsed = '', truncated = false, cancelled = false;
    let cancelTimer, hard, spawnError;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      if (stdout.length + chunk.length < 4 * 1024 * 1024) stdout += chunk;
      else { truncated = true; child.kill('SIGTERM'); return; }
      if (!item.cancel || cancelled) return;
      parsed += chunk;
      const lines = parsed.split('\n');
      parsed = lines.pop();
      for (const line of lines) {
        try {
          const event = JSON.parse(line);
          if ([event.phase, event.reason].join(':') === item.cancel) {
            cancelled = true;
            // On a slow machine the page can receive the click well after the driver announces it.
            const giveUp = performance.now() + scaled(2500);
            const cancelWhenReceived = () => {
              if (observed.events.length >= item.events.length || performance.now() > giveUp) {
                cancelTimer = setTimeout(() => child.kill('SIGTERM'), scaled(item.cancelDelay ?? 25));
              } else cancelTimer = setTimeout(cancelWhenReceived, 5);
            };
            cancelWhenReceived();
            break;
          }
        } catch { /* A malformed record is scored below. */ }
      }
    });
    child.stderr.on('data', chunk => { if (stderr.length < 8192) stderr += chunk; });
    child.on('error', error => { spawnError = error.code ?? error.name; });
    const watchdog = setTimeout(() => {
      child.kill('SIGTERM');
      hard = setTimeout(() => child.kill('SIGKILL'), 3000);
    }, scaled(16000));
    child.on('close', (code, signal) => {
      const wallMs = performance.now() - began;
      clearTimeout(watchdog); clearTimeout(cancelTimer); clearTimeout(hard);
      active.delete(child);
      let events = [];
      try { events = stdout.split('\n').filter(Boolean).map(line => JSON.parse(line)); } catch { truncated = true; }
      resolveResult({code, signal, stderr, events, wallMs, truncated, spawnError});
    });
  });
}

async function execute(driver, item, label, batch = 0, pair = 0, warmup = false) {
  const runId = 'run-' + stamp + '-' + ++serial;
  const directory = join(temporary, String(serial));
  const profiles = join(directory, 'profiles');
  const artifacts = join(directory, 'artifacts');
  mkdirSync(directory, {mode: 0o700}); mkdirSync(profiles); mkdirSync(artifacts);
  if (item.occupied) writeFileSync(join(artifacts, item.occupied + '.png'), 'occupied');
  const observed = fixture.add(runId, item.scenario);
  const planPath = join(directory, 'plan.json');
  const plan = {schema: 'pwb.plan/1', runId, timeoutMs: 10000,
    steps: [{op: 'goto', url: fixture.origin + '/cases/' + runId, timeoutMs: 3500}, ...item.steps.map(step => ({...step}))]};
  if (item.verify) plan.verify = {fixture: 'bookings', key: runId, count: 1, name: 'Fixture Customer'};
  item.alter?.(plan);
  if (timeScale !== 1 && !item.invalid) {
    plan.timeoutMs = scaled(plan.timeoutMs);
    for (const step of plan.steps) step.timeoutMs = scaled(step.timeoutMs ?? 5000);
  }
  writeFileSync(planPath, item.raw ?? JSON.stringify(plan), {mode: 0o600});
  const env = {...process.env, PWB_ORIGIN: fixture.origin, PWB_CHROMIUM: item.chromium ?? chromium,
    PWB_PROFILE_ROOT: profiles, PWB_ARTIFACT_DIR: artifacts, PWB_VERIFIER_DIR: ledger};
  const captured = await collect(driver, planPath, env, item, observed);
  if (JSON.stringify(observed.events) !== JSON.stringify(item.events) && !item.invalid) {
    await delay(35);
  }
  const terminal = captured.events.at(-1);
  const issues = [];
  const residue = readdirSync(profiles);
  if (terminal?.phase !== 'terminal' || terminal.result !== item.result ||
      (item.reason && terminal.reason !== item.reason)) issues.push('verdict');
  if (captured.code !== exitCode({result: item.result, reason: item.reason ?? terminal?.reason}) || captured.signal) issues.push('exit');
  if (captured.truncated || captured.spawnError || captured.events.some((event, index) =>
    event.sequence !== index + 1 || event.schema !== 'pwb.event/1' || event.engine !== driver ||
    (event.runId !== runId && !item.invalid) || (index && event.elapsedMs < captured.events[index - 1].elapsedMs))) {
    issues.push('event-contract');
  }
  if (JSON.stringify(observed.events) !== JSON.stringify(item.events)) issues.push('action-receipts');
  if (item.verify && observed.names.length !== item.rows) issues.push('booking-records');
  if (residue.length || (!item.invalid && !captured.events.some(e => e.phase === 'cleanup' && e.result === 'PASS'))) issues.push('cleanup');
  if (item.invalid && (observed.requests || captured.events.some(e => e.phase === 'dispatch'))) issues.push('invalid-executed');
  if (item.verify && !captured.events.some(e => e.phase === 'verify')) issues.push('verifier-missing');
  if (item.evidence && !captured.events.some(e => e.result === 'PASS' && e.evidence === item.evidence)) issues.push('evidence');
  if (item.identical) {
    const [first, second] = item.identical.map(name => join(artifacts, name + '.png'));
    if (!existsSync(first) || !existsSync(second) || !readFileSync(first).equals(readFileSync(second))) issues.push('mask');
  }
  if (item.unclaimed && existsSync(join(ledger, runId + '.lease'))) issues.push('ledger-claimed');
  if (item.redaction) {
    const image = join(artifacts, 'redacted.png');
    if (JSON.stringify(captured.events).includes(item.redaction) || captured.stderr.includes(item.redaction) ||
        !captured.events.some(e => e.evidence === '[redacted]')) issues.push('redaction');
    if (!existsSync(image) || !readFileSync(image).subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) {
      issues.push('screenshot');
    } else {
      writeFileSync(join(reportDir, driver + '-redacted.png'), readFileSync(image));
    }
  }
  const row = {
    runId, driver, label, scenario: item.scenario, batch, pair, warmup, expected: item.result,
    expectedReason: item.reason, result: terminal?.result, reason: terminal?.reason, clean: !residue.length,
    wallMs: captured.wallMs, navigationMs: captured.events.find(e => e.reason === 'NAVIGATION_READY')?.elapsedMs,
    events: [...observed.events], bookingWrites: observed.names.length,
    code: captured.code, signal: captured.signal, issues, diagnostics: captured.events,
    ...(captured.stderr ? {stderr: captured.stderr} : {}), ...(residue.length ? {residue} : {}),
  };
  rows.push(row);
  appendFileSync(rawPath, JSON.stringify(row) + '\n');
  if (issues.length) console.error(JSON.stringify({driver, scenario: item.scenario, label, issues,
    expected: [item.result, item.reason], actual: [terminal?.result, terminal?.reason, captured.code], events: observed.events,
    steps: captured.events.filter(e => e.phase === 'step' || e.phase === 'cleanup').map(e => [e.step,e.result,e.reason,e.evidence]),
    stderr: captured.stderr.slice(0, 220)}));
  rmSync(directory, {force: true, recursive: true});
  return row;
}

async function work(items, workers) {
  let cursor = 0, completed = 0;
  await Promise.all(Array.from({length: Math.min(workers, items.length)}, async () => {
    while (!stopping && cursor < items.length) {
      const job = items[cursor++];
      await execute(...job);
      if (++completed % 60 === 0) console.log('Completed ' + completed + ' of ' + items.length);
    }
  }));
}

function shuffled(items, seed) {
  const values = [...items];
  for (let i = values.length - 1; i > 0; i--) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const j = Math.floor(seed / 4294967296 * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

const invalid = (label, alter, result = 'INVALID', reason) => ({
  scenario:'booking-one', steps:[], result, reason, invalid:true, alter, events:[], label,
});
const invalids = [
  invalid('invalid-operation', p => p.steps.push({op:'hover',css:'#confirm'}), 'UNSUPPORTED', 'UNSUPPORTED_OPERATION'),
  invalid('invalid-scope', p => { p.steps[0].url = 'http://example.invalid/'; }, 'UNSUPPORTED', 'UNSUPPORTED_URL'),
  invalid('invalid-timeout', p => {p.steps[0].timeoutMs = 0;}, 'INVALID', 'INVALID_TIMEOUT'),
  invalid('invalid-selector', p => p.steps.push({op:'click',css:'#['}), 'INVALID', 'INVALID_SELECTOR'),
  invalid('invalid-path', p => p.steps.push({op:'screenshot',name:'../outside'}), 'INVALID', 'INVALID_ARTIFACT_NAME'),
  invalid('invalid-verifier', p => {p.verify = {fixture:'bookings',key:'other',count:1};}, 'INVALID','INVALID_VERIFIER'),
  {...invalid('duplicate-key', () => {}, 'INVALID', 'INVALID_PLAN_JSON'), raw:'{"schema":"pwb.plan/1","runId":"a","runId":"b","steps":[]}'},
];

const percentile = (values, p) => values.toSorted((a, b) => a - b)[Math.ceil(values.length * p) - 1];

function pairedInterval(batch) {
  const pairs = new Map();
  for (const row of rows) {
    if (row.batch !== batch || row.warmup) continue;
    const pair = pairs.get(row.pair) ?? {};
    pair[row.driver] = row.wallMs;
    pairs.set(row.pair, pair);
  }
  const samples = [...pairs.values()];
  if (samples.length < 10 || samples.some(pair => pair.blood === undefined || pair.playwright === undefined)) return;
  let seed = 89173 + batch;
  const ratios = [];
  for (let draw = 0; draw < 2000; draw++) {
    const blood = [], playwright = [];
    for (let index = 0; index < samples.length; index++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const pair = samples[seed % samples.length];
      blood.push(pair.blood);
      playwright.push(pair.playwright);
    }
    ratios.push(percentile(blood, .95) / percentile(playwright, .95));
  }
  return [percentile(ratios, .025), percentile(ratios, .975)];
}
function summarize() {
  const batches = [];
  if (mode === 'benchmark') {
    for (const batch of [...new Set(rows.map(row => row.batch))]) {
      const groups = Object.fromEntries(drivers.map(driver => {
        const group = rows.filter(row => row.driver === driver && row.batch === batch && !row.warmup);
        return [driver, {runs: group.length, passed: group.filter(r => !r.issues.length).length,
          p50Ms: percentile(group.map(r => r.wallMs), .5), p95Ms: percentile(group.map(r => r.wallMs), .95),
          navigationP95Ms: percentile(group.map(r => r.navigationMs).filter(Number.isFinite), .95)}];
      }));
      const ratio = groups.blood && groups.playwright ? groups.blood.p95Ms / groups.playwright.p95Ms : undefined;
      const interval95 = pairedInterval(batch);
      batches.push({batch, ...groups, ratio, interval95,
        gatePassed: ratio <= .75 && interval95?.[1] <= .75 &&
          Object.values(groups).every(g => g.passed === g.runs)});
    }
  }
  return {mode, platform: process.platform, arch: process.arch, timeScale, runs: rows.length, passed: rows.filter(r => !r.issues.length).length,
    failures: rows.filter(r => r.issues.length).length, stopped: stopping,
    verdicts: Object.fromEntries(['PASS','FAIL','UNKNOWN','ERROR','UNSUPPORTED','INVALID'].map(v => [v,rows.filter(r => r.result === v).length])),
    byDriver: Object.fromEntries(drivers.map(driver => [driver,{runs:rows.filter(r=>r.driver===driver).length,
      failed: rows.filter(r=>r.driver===driver&&r.issues.length).length}])), batches};
}

try {
  if (!existsSync(chromium) || (drivers.includes('blood') && !existsSync(native)) || drivers.some(driver => !engines[driver])) {
    throw new Error('Build the native binary and install the pinned Chromium before running this suite.');
  }
  if (mode === 'benchmark') {
    const measured = Number(option('measured', 100)), warm = Number(option('warmup', 10)), batches = Number(option('batches', 3));
    for (let batch = 1; batch <= batches && !stopping; batch++) {
      console.log('Cold-start batch ' + batch + ' of ' + batches);
      for (let pair = 0; pair < warm + measured && !stopping; pair++) {
        const order = shuffled(drivers, (39119 * batch + 7907 * pair) >>> 0);
        for (const driver of order) await execute(driver, booking[1], 'cold-booking', batch, pair, pair < warm);
        if ((pair + 1) % 25 === 0) console.log('Batch ' + batch + ', pairs ' + (pair + 1) + ' of ' + (warm + measured));
      }
    }
  } else {
    let jobs = [];
    if (mode === 'acceptance' || mode === 'smoke') {
      const repeats = Number(option('repeats', mode === 'acceptance' ? 30 : 1));
      const select = option('scenario', '');
      for (let i = 0; i < repeats; i++) {
        jobs.push(...shuffled(core.flatMap(item => drivers.map(driver => [driver, item, 'core-' + i])), 39119 + i));
      }
      jobs.push(...[...variants, ...regressions, ...booking, ...invalids].flatMap(item => drivers.map(driver => [driver, item, item.label ?? 'added-control'])));
      if (select !== '') jobs = jobs.filter(([,item]) => item.scenario === select || item.label === select);
    } else if (mode === 'demo') {
      const select = option('scenario', '');
      jobs = booking.filter(item => !select || item.scenario === select).flatMap(item => drivers.map(driver => [driver, item, 'booking-demo']));
    } else if (mode === 'faults') {
      const executable = join(root, 'fixtures/fake-browser.mjs');
      // A read-only checkout is fine as long as the archive kept the mode.
      try { accessSync(executable, constants.X_OK); } catch { chmodSync(executable, 0o755); }
      const fault = (variant, result, reason) => ({scenario: 'booking-one', steps: [], events: [], result, reason,
        chromium: executable, variant, unclaimed: true, alter: plan => {
          plan.timeoutMs = 700;
          plan.verify = {fixture: 'bookings', key: plan.runId, count: 1};
        }});
      jobs = ['fragmented', 'oversize', 'launch-exit', 'browser-loss', 'hung', 'foreign-session', 'late-reply'].map(variant => ['blood', fault(variant,
        variant === 'fragmented' ? 'UNSUPPORTED' : 'ERROR',
        {fragmented:'UNSUPPORTED_BROWSER_VERSION',oversize:'CDP_FRAME_LIMIT','launch-exit':'BROWSER_LAUNCH_FAILED','browser-loss':'BROWSER_LOSS',hung:'TIMEOUT','foreign-session':'CDP_REPLY_MISMATCH','late-reply':'CDP_COMMAND_FAILED'}[variant]), variant]);
      // Serial isolation keeps each fake browser's environment local to its one command.
      for (const [driver, item, label] of jobs) {
        process.env.PWB_FAULT = item.variant;
        await execute(driver, item, label);
      }
      jobs = [];
    } else throw new Error('Expected smoke, acceptance, demo, faults, or benchmark');
    if (!jobs.length && mode !== 'faults') throw new Error('No scenario matches ' + option('scenario', ''));
    if (jobs.length) await work(jobs, Number(option('workers', mode === 'smoke' ? 2 : 4)));
  }
} finally {
  await fixture.close();
  process.off('SIGINT', childSignal);
  process.off('SIGTERM', childSignal);
  const processes = execFileSync('ps', ['-axo', 'pid,args'], {encoding: 'utf8'}).split('\n').filter(line => line.includes(temporary));
  const report = {...summarize(), chromium: basename(chromium), orphanProcesses: processes.map(line => line.trim().split(/\s+/)[0])};
  writeFileSync(join(reportDir, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
  rmSync(temporary, {force: true, recursive: true});
  console.log(JSON.stringify(report, null, 2));
  if (report.failures || report.stopped || !report.runs || processes.length) process.exitCode = 1;
}
