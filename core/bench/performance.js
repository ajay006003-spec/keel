import { measure } from '../scripts/release-lab.mjs';
import { migrate } from '../src/migrate.js';
import { mkdir, rm } from 'node:fs/promises';
import { wholesaleQuote } from '../examples/store/pricing.js';
import { start } from '../examples/store/demo.js';
import { resolve } from 'node:path';
await mkdir('.keel', { recursive: true });
if (process.argv[2] === 'store') {
  const order = { atlas: 5, folio: 6, trace: 12, account: 'north', zone: 'west', service: 'standard' };
  const expected = wholesaleQuote(order);
  for (const estimate of [false, true]) {
    const app = await start(estimate);
    try {
      const stats = await measure(
        async () => {
          const r = await fetch(app.origin + '/api/quote', {
            method: 'POST',
            headers: {
              authorization: 'Bearer ' + app.token,
              origin: app.origin,
              'content-type': 'application/json',
            },
            body: JSON.stringify(order),
          });
          if (!r.ok) throw Error('Request failed');
          return r.json();
        },
        (r) => r.total === expected.total && Object.keys(r).length === (estimate ? 1 : 5),
        { count: 40, warmup: 5 },
      );
      console.log(estimate ? 'Estimate' : 'Itemized', stats);
      if (!stats.pass) process.exitCode = 1;
    } finally {
      await app.close();
    }
  }
} else {
  const stats = await measure(
    () => migrate('examples/store', { dryRun: true, out: resolve('.keel/plan') }),
    (plan) => plan.privateFiles.length === 2,
  );
  console.log('Store migration dry run', stats);
  if (!stats.pass) process.exitCode = 1;
}
