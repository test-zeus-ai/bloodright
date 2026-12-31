import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
const mac = process.platform === 'darwin';
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH ?? (mac
  ? join(homedir(), 'Library/Caches/ms-playwright') : join(homedir(), '.cache/ms-playwright'));
const browser = process.env.PWB_CHROMIUM ?? join(cache, 'chromium_headless_shell-1255',
  mac ? 'chrome-headless-shell-mac-arm64' : 'chrome-headless-shell-linux64', 'chrome-headless-shell');
function bytes(path) {
  const stat = lstatSync(path);
  if (stat.isDirectory()) return readdirSync(path).reduce((sum, name) => sum + bytes(join(path, name)), 0);
  return stat.isFile() ? stat.size : 0;
}
const bloodBytes = bytes(resolve('dist/pwb'));
const referenceBytes = bytes(resolve('node_modules/playwright-core')) + bytes(resolve('reference'));
const browserBytes = bytes(dirname(browser));
const {version} = JSON.parse(readFileSync('node_modules/playwright-core/package.json'));
console.log(JSON.stringify({
  platform: process.platform, arch: process.arch, browser: '159.0.8154.6', unit: 'logical bytes of regular files',
  bloodBytes, referenceBytes, playwrightCore: version, browserBytes, nodeExecutableBytes: bytes(process.execPath),
  bloodWithSharedBrowserBytes: bloodBytes + browserBytes,
  referenceWithSharedBrowserBytes: referenceBytes + browserBytes,
}, null, 2));
