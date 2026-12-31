#!/usr/bin/env node
import { createReadStream, createWriteStream } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const incoming = createReadStream(null, {fd: 3});
const outgoing = createWriteStream(null, {fd: 4});
outgoing.on('error', () => process.exit(0));
const kind = process.env.PWB_FAULT;
let remaining = '';
for await (const data of incoming) {
  remaining += data.toString();
  const messages = remaining.split('\0');
  remaining = messages.pop();
  for (const raw of messages) {
    const {id, method} = JSON.parse(raw);
    if (method === 'Browser.close') {
      outgoing.end(JSON.stringify({id, result: {}}) + '\0');
      break;
    }
    if (kind === 'launch-exit') { console.error('[0:ERROR:fixture.cc(1)] Fixture refuses to start'); process.kill(process.pid, 'SIGKILL'); }
    if (kind === 'browser-loss') {
      if (id > 1) process.kill(process.pid, 'SIGKILL');
      outgoing.write(JSON.stringify({id, result: {product: 'HeadlessChrome/159.0.8154.6'}}) + '\0');
      continue;
    }
    if (kind === 'hung') await delay(30000);
    if (kind === 'foreign-session') {
      outgoing.write(JSON.stringify({id, sessionId: 'foreign', result: {}}) + '\0');
      continue;
    }
    if (kind === 'late-reply') {
      if (id === 1) outgoing.write(JSON.stringify({id, result: {product: 'HeadlessChrome/159.0.8154.6'}}) + '\0');
      else outgoing.write(JSON.stringify({id: id - 1, result: {}}) + '\0' +
        JSON.stringify({id, error: {code: -32000, message: 'Fixture refusal'}}) + '\0');
      continue;
    }
    if (kind === 'oversize') {
      outgoing.write(Buffer.alloc(17 * 1024 * 1024, 65));
      continue;
    }
    const event = Buffer.from(JSON.stringify({method:'Test.receipt',params:{text:'秘密🎯'}}) + '\0');
    const split = event.indexOf(Buffer.from('🎯')) + 2;
    outgoing.write(event.subarray(0, split));
    await delay(12);
    const response = Buffer.from(JSON.stringify({id,result:{product:'Chrome/0.0.0.0'}}) + '\0');
    outgoing.write(Buffer.concat([event.subarray(split), response]));
  }
}
