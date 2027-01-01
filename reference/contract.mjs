import { accessSync, constants, closeSync, lstatSync, statSync, fstatSync, openSync, readSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

export const version = '159.0.8154.6';
export const operations = ['goto', 'fill', 'click', 'readText', 'expectVisibleText', 'expectValue', 'screenshot'];
export const slug = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(value);
export const scopedUrl = (url, origin) => typeof url === 'string' && url.startsWith(origin + '/') &&
  !/[\\\0\n\r\t]/.test(url) && Buffer.byteLength(url) <= 2048;

const unreadable = () => Object.assign(new Error('UNREADABLE'), {unreadable: true});
export function boundedJson(path, limit = 262144) {
  let fd;
  try { fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW); } catch { throw unreadable(); }
  try {
    const info = fstatSync(fd);
    if (!info.isFile() || info.size > limit) throw unreadable();
    const buffer = Buffer.alloc(limit + 1);
    let offset = 0;
    for (;;) {
      const count = readSync(fd, buffer, offset, buffer.length - offset);
      if (!count) break;
      offset += count;
      if (offset > limit) throw unreadable();
    }
    const text = new TextDecoder('utf-8', {fatal: true, ignoreBOM: true}).decode(buffer.subarray(0, offset));
    const value = JSON.parse(text);
    const tokens = /"(?:[^"\\]|\\.)*"|[{}[\]:,]|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/gs;
    const stack = [];
    let token;
    while ((token = tokens.exec(text))) {
      const chars = token[0];
      // The contracts contain no nullable, fractional or exponent values.
      if (chars === 'null' || /^-?\d.*[.eE]/.test(chars)) throw new Error('UNSUPPORTED_VALUE');
      if (chars === '{' || chars === '[') {
        if (stack.length === 128) throw new Error('JSON_DEPTH');
        stack.push(chars === '{' ? new Set() : null);
      } else if (chars === '}' || chars === ']') {
        stack.pop();
      } else if (chars.startsWith('"') && stack.at(-1) && /^\s*:/.test(text.slice(tokens.lastIndex))) {
        const key = JSON.parse(chars);
        if (stack.at(-1).has(key)) throw new Error('DUPLICATE_KEY');
        stack.at(-1).add(key);
      }
    }
    return value;
  } finally {
    closeSync(fd);
  }
}

const record = (value, keys) => value !== null && typeof value === 'object' && !Array.isArray(value) &&
  Object.keys(value).every(key => keys.includes(key));
const validTimeout = value => Number.isSafeInteger(value) && value >= 1 && value <= 60000;
const countLike = value => value === undefined || (Number.isSafeInteger(value) && value >= 0);
const bytesFit = (value, max) => typeof value === 'string' && Buffer.byteLength(value) <= max;
const present = (obj, key) => obj[key] != null;

export function validate(plan, config) {
  const {origin, browser, profiles, artifacts, verifier} = config;
  const port = /^http:\/\/127\.0\.0\.1:(\d{1,5})$/.exec(origin);
  if (!port || +port[1] < 1 || +port[1] > 65535) return 'INVALID_ORIGIN';
  if (!isAbsolute(browser) || !isAbsolute(profiles) ||
      (artifacts && !isAbsolute(artifacts)) || (verifier && !isAbsolute(verifier))) return 'INVALID_LOCAL_PATH';
  if (!record(plan, ['schema', 'runId', 'steps', 'verify', 'timeoutMs']) ||
      typeof plan.schema !== 'string' || !Array.isArray(plan.steps) || typeof plan.runId !== 'string' ||
      !countLike(plan.timeoutMs) || plan.steps.some(step => !countLike(step?.timeoutMs))) return 'INVALID_PLAN_JSON';
  if (plan.schema !== 'pwb.plan/1') return 'UNSUPPORTED_SCHEMA';
  if (!slug(plan.runId) || !plan.steps.length || plan.steps.length > 128) return 'INVALID_PLAN';
  if (!validTimeout(plan.timeoutMs === undefined ? 30000 : plan.timeoutMs)) return 'INVALID_TIMEOUT';
  if (plan.steps[0]?.op !== 'goto') return 'GOTO_REQUIRED';
  if (plan.verify != null) {
    const check = plan.verify;
    if (!record(check, ['fixture', 'key', 'count', 'name']) || typeof check.fixture !== 'string' ||
        typeof check.key !== 'string' || !Number.isSafeInteger(check.count)) return 'INVALID_PLAN_JSON';
    if (check.fixture !== 'bookings') return 'UNSUPPORTED_VERIFIER';
    if (check.key !== plan.runId || check.count !== 1 || !verifier ||
        (check.name != null && !bytesFit(check.name, 16384))) return 'INVALID_VERIFIER';
  }
  const names = new Set();
  for (const step of plan.steps) {
    if (!record(step, ['op', 'url', 'css', 'testId', 'value', 'text', 'name', 'waitUntil', 'timeoutMs']) ||
        typeof step.op !== 'string') return 'INVALID_PLAN_JSON';
    if (!validTimeout(step.timeoutMs ?? 5000)) return 'INVALID_TIMEOUT';
    if (!operations.includes(step.op)) return 'UNSUPPORTED_OPERATION';
    const locator = step.op !== 'goto' && step.op !== 'screenshot';
    if (Number(present(step, 'css')) + Number(present(step, 'testId')) !== Number(locator)) return 'INVALID_LOCATOR';
    if (locator) {
      const selector = step.css ?? step.testId;
      if (!bytesFit(selector, 1024) || !selector || selector.includes('\0') || step.css?.includes('>>')) {
        return 'INVALID_LOCATOR';
      }
    }
    if (present(step, 'url') !== (step.op === 'goto') || present(step, 'name') !== (step.op === 'screenshot') ||
        present(step, 'value') !== (step.op === 'fill' || step.op === 'expectValue') ||
        present(step, 'text') !== (step.op === 'expectVisibleText') ||
        (present(step, 'value') && !bytesFit(step.value, 16384)) ||
        (present(step, 'text') && !bytesFit(step.text, 16384))) return 'INVALID_FIELDS';
    if (present(step, 'waitUntil') && (!['goto', 'click'].includes(step.op) ||
        !['commit', 'domcontentloaded', 'load'].includes(step.waitUntil))) return 'INVALID_NAVIGATION_MILESTONE';
    if (step.op === 'goto' && !scopedUrl(step.url, origin)) return 'UNSUPPORTED_URL';
    if (step.op === 'screenshot') {
      if (!artifacts) return 'ARTIFACT_DIRECTORY_REQUIRED';
      if (!slug(step.name)) return 'INVALID_ARTIFACT_NAME';
      if (names.has(step.name)) return 'DUPLICATE_ARTIFACT_NAME';
      names.add(step.name);
    }
  }
  return '';
}

export function ledger(directory, runId) {
  try {
    const value = boundedJson(join(directory, runId + '.json'), 65536);
    if (!record(value, ['schema', 'runId', 'available', 'settled', 'count', 'names']) ||
        value.schema !== 'pwb.bookings/1' || value.runId !== runId ||
        typeof value.available !== 'boolean' || typeof value.settled !== 'boolean' ||
        !Array.isArray(value.names) || value.count !== value.names.length ||
        !value.names.every(name => typeof name === 'string')) return null;
    return value;
  } catch {
    return null;
  }
}

export function fresh(directory, runId) {
  const before = ledger(directory, runId);
  return Boolean(before?.available && !before.settled && before.count === 0);
}

export function artifactProblem(directory, name) {
  const path = join(directory, name + '.png');
  try { lstatSync(path); return 'ARTIFACT_EXISTS'; } catch (e) { if (e.code !== 'ENOENT') return 'ARTIFACT_DIRECTORY_UNAVAILABLE'; }
  try {
    if (!statSync(directory).isDirectory()) throw new Error('NOT_DIRECTORY');
    accessSync(directory, constants.W_OK | constants.X_OK);
    return '';
  } catch { return 'ARTIFACT_DIRECTORY_UNAVAILABLE'; }
}

export function claim(directory, runId) {
  if (!fresh(directory, runId)) return false;
  try {
    writeFileSync(join(directory, runId + '.lease'), 'pwb.bookings/1\n', {flag: 'wx', mode: 0o600});
    return true;
  } catch {
    return false;
  }
}

export const outcome = (result = 'PASS', reason = 'COMPLETE') => ({result, reason});
export const unsupported = reason => reason.startsWith('UNSUPPORTED_');
export function exitCode({result, reason}) {
  const faults = {CLEANUP_FAILED: 9, BROWSER_LOSS: 8, CANCELLED: 7};
  const timeouts = {TIMEOUT: 6, ACTION_TIMEOUT: 6, ASSERTION_TIMEOUT: 6};
  // A check that never came true is a failed test, not a driver timeout.
  return faults[reason] ?? (result === 'FAIL' ? 1 : timeouts[reason]) ??
    ({PASS: 0, INVALID: 2, UNSUPPORTED: 3, UNKNOWN: 4}[result] ?? 5);
}
