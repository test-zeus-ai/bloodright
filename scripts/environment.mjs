// Records the host and the exact inputs of a verification run. package.sh refuses to ship any other binary.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import os from 'node:os';
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const {version} = JSON.parse(readFileSync('package.json'));
const {version: playwrightCore} = JSON.parse(readFileSync('node_modules/playwright-core/package.json'));
console.log(JSON.stringify({
  version, startedAtUtc: new Date().toISOString(),
  host: {os: process.platform + ' ' + os.release(), arch: os.arch(), cpu: os.cpus()[0]?.model, cores: os.cpus().length},
  node: process.version, blood: '0.0.27', playwrightCore, chromium: '159.0.8154.6',
  binarySha256: sha('dist/pwb'), helperSha256: sha('browser/helper.js'),
  lockfileSha256: sha('package-lock.json'), benchmarkManifestSha256: sha('contracts/benchmark.json'),
}, null, 2));
