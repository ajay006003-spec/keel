import { chromium } from '../core/node_modules/playwright-core/index.mjs';
import { serve } from './server.js';
import { open } from './store.js';
import assert from 'node:assert/strict';
const db = open(':memory:'),
  keys = db.provision('Paperfield', 'team');
for (let i = 0; i < 12; i++)
  db.record(keys, {
    project: i % 2 ? 'store' : 'studio',
    release: 'r' + i,
    files: 35,
    blockers: i % 3,
    reviews: 1,
    signed: false,
  });
const { origin, server } = await serve(db);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
});
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.goto(origin);
  await page.fill('#token', keys.viewer);
  await page.click('#login button');
  await page.waitForSelector('tbody tr');
  assert.equal(await page.locator('tbody tr').count(), 10);
  await page.click('#more');
  assert.equal(await page.locator('tbody tr').count(), 12);
  await page.selectOption('#project', 'store');
  await page.selectOption('#filter', 'Blocked');
  assert.equal(await page.locator('tbody tr').count(), 4);
  await page.setViewportSize({ width: 375, height: 760 });
  assert.ok(await page.evaluate(() => document.body.scrollWidth <= innerWidth));
  await page.click('#exit');
  assert.equal(await page.locator('tbody tr').count(), 0);
  console.log('Platform browser PASS');
} finally {
  await browser.close();
  server.close();
  db.close();
}
