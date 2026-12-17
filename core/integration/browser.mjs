import { exercise } from './harness.mjs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
const [it, om, stage] = process.argv.slice(2);
if (!stage) throw Error('Supply original IT-Tools dist, original Omatsuri dist and stage');
const routes = await readFile(join(stage, 'routes.txt'), 'utf8');
for (const protectedBuild of [false, true]) {
  for (const app of ['it', 'om']) {
    const dir = protectedBuild ? join(stage, app + '-clean/public') : app === 'it' ? it : om;
    const count = await exercise(dir, protectedBuild && routes, async (page, origin) => {
      if (app === 'it') {
        await page.goto(origin + '/roman-numeral-converter');
        const field = page.locator('.n-input-number input').first();
        for (const [n, text] of [
          [9, 'IX'],
          [54, 'LIV'],
          [999, 'CMXCIX'],
          [2026, 'MMXXVI'],
          [3999, 'MMMCMXCIX'],
        ]) {
          await field.fill(String(n));
          await field.press('Tab');
          await page.getByText(text, { exact: true }).first().waitFor();
        }
      } else {
        await page.goto(origin + '/triangle-generator');
        for (const [size, css] of [
          ['sm', '6px 5px 0 5px'],
          ['md', '12px 11px 0 11px'],
          ['xl', '94px 64px 0 64px'],
          ['lg', '36px 27px 0 27px'],
        ]) {
          await page
            .getByRole('button', { name: new RegExp('^' + size + '$', 'i') })
            .first()
            .click();
          await page.waitForFunction(
            (css) => document.body.innerText.includes('border-width: ' + css),
            css,
          );
        }
      }
    });
    assert.ok(protectedBuild ? count >= (app === 'it' ? 5 : 4) : count === 0);
    console.log(app, protectedBuild ? 'after' : 'before', 'PASS', count, 'successful API calls');
  }
}
