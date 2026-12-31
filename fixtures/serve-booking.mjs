import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fixtures } from './server.mjs';

const mode = process.argv[2] ?? 'one';
if (!['zero','one','two','unavailable'].includes(mode)) throw new Error('Choose zero, one, two, or unavailable.');
const directory = resolve(process.argv[3] ?? 'results/raw/bookings-local');
mkdirSync(directory, {recursive: true, mode: 0o700});
const fixture = await fixtures(directory, 8400);
fixture.add('case-042', 'booking-' + mode);
console.log(JSON.stringify({origin: fixture.origin, verifierDirectory: directory, mode}));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, async () => { await fixture.close(); });
