import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { start } from '../examples/store/demo.js';
import { wholesaleQuote } from '../examples/store/pricing.js';
const estimate = process.argv.includes('--estimate');
const app = await start(estimate);
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' });
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(app.url);
  assert.equal(page.url(), app.origin + '/');
  for (const units of [1, 12, 36, 80, 250]) {
    await page.fill('[name=atlas]', String(units));
    const pending = page.waitForResponse((r) => r.url() === app.origin + '/api/quote');
    await page.click('button');
    const result = await (await pending).json();
    assert.deepEqual(
      Object.keys(result),
      estimate ? ['total'] : ['subtotal', 'discount', 'freight', 'tax', 'total'],
    );
    const { total } = wholesaleQuote({
      account: 'north',
      atlas: units,
      folio: 6,
      trace: 4,
      service: 'standard',
      zone: 'west',
    });
    await page
      .getByText(
        (estimate ? 'Estimated total ' : 'Total ') +
          (total / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' }),
      )
      .waitFor();
  }
  const js = await (await fetch(app.origin + '/app.js')).text();
  assert.doesNotMatch(js, /STUDIO_WHOLESALE|internalRate|rebate|BOOKSHOP/);
  assert.equal((await fetch(app.origin + '/app.js.map')).status, 404);
  console.log('Signed demo, five live JWT quotes and public inventory PASS');
} finally {
  await browser?.close();
  await app.close();
}
