// Usage: node scripts/check-evidence.mjs <platform> <binary>. Fails unless this exact binary passed every suite.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const [platform, binary] = process.argv.slice(2);
const read = path => {
  try { return JSON.parse(readFileSync(path)); }
  catch { console.error('Missing ' + path + '. Run scripts/verify-release.sh first.'); process.exit(1); }
};
const problems = [];
const {version} = read('package.json');
const environment = read('results/' + platform + '-environment.json');
if (environment.version !== version) problems.push('evidence is for ' + environment.version + ', not ' + version);
if (environment.binarySha256 !== createHash('sha256').update(readFileSync(binary)).digest('hex')) problems.push('the binary is not the one that was verified');
const least = {smoke: 86, faults: 7, acceptance: 782, benchmark: 660};
for (const [suite, runs] of Object.entries(least)) {
  const summary = read('results/raw/' + platform + '/' + suite + '/summary.json');
  if (summary.failures || summary.stopped || summary.runs < runs || summary.passed !== summary.runs || summary.orphanProcesses.length) problems.push(suite + ' did not pass in full');
  if (suite === 'benchmark' && !(summary.batches.length >= 3 && summary.batches.every(batch => batch.gatePassed))) problems.push('the benchmark gate did not pass');
}
if (problems.length) { console.error('Not packaged: ' + problems.join('; ') + '.'); process.exit(1); }
