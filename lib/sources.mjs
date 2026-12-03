import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';

export const feeds = ['account','invoices','events'];
export function fixture(name) {
  if (!feeds.includes(name)) throw new Error('Unknown feed');
  return readFile(new URL('../fixtures/' + name + '.json', import.meta.url),'utf8').then(JSON.parse);
}

// The demo accepts only the known synthetic contract snapshot, including over HTTP.
// A live-source integration would require a separate, reviewed adapter.
export async function loadDataset(settings) {
  const entries = await Promise.all(feeds.map(async name => {
    const reference = await fixture(name);
    let envelope = reference;
    if (settings.mode === 'mock-http') {
      const res = await fetch(new URL('v1/' + name, settings.base), {
        signal: AbortSignal.timeout(3000), redirect:'error'
      });
      if (!res.ok) throw new Error('Source unavailable: ' + name);
      const parts=[]; let length=0;
      for await (const chunk of res.body) {
        length+=chunk.length;
        if (length>65536) throw new Error('Oversized source envelope');
        parts.push(chunk);
      }
      envelope = JSON.parse(Buffer.concat(parts).toString('utf8'));
      if (!isDeepStrictEqual(envelope, reference)) throw new Error('Unexpected synthetic snapshot: ' + name);
    }
    return [name,envelope.payload];
  }));
  return Object.fromEntries(entries);
}
