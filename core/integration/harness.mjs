import { chromium } from 'playwright-core';
import { nodeEndpoint } from '../src/runtime.js';
import { snapshot } from '../src/files.js';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { extname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import assert from 'node:assert/strict';

export async function exercise(dir, api, run) {
  const { files } = await snapshot(resolve(dir));
  const types = {
    '.html': 'text/html',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.svg': 'image/svg+xml',
    '.json': 'application/json',
    '.wasm': 'application/wasm',
  };
  const hits = [],
    errors = [];
  let routes;
  const server = createServer((req, res) => {
    const path = new URL(req.url, origin).pathname;
    if (routes?.has(path)) {
      res.on('finish', () => hits.push([path, res.statusCode]));
      return routes.get(path)(req, res);
    }
    const file = files.get(path.slice(1)) || (!extname(path) && files.get('index.html'));
    if (!file) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      'content-type':
        types[extname(path)] || (!extname(path) ? types['.html'] : 'application/octet-stream'),
    });
    res.end(file.data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port,
    token = randomUUID();
  let browser;
  try {
    if (api)
      routes = (await import(pathToFileURL(api))).createRoutes(nodeEndpoint, {
        origin,
        authenticate: (req) =>
          req.headers
            .get('cookie')
            ?.split('; ')
            .includes('session=' + token)
            ? { id: 'tester', tenant: 'demo' }
            : null,
        authorize: () => true,
        consume: () => hits.length < 100,
      });
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
    });
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page
      .context()
      .addCookies([{ name: 'session', value: token, url: origin, httpOnly: true, sameSite: 'Strict' }]);
    await page.route('**/*', (r) =>
      r
        .request()
        .url()
        .startsWith(origin + '/')
        ? r.continue()
        : r.abort(),
    );
    page.setDefaultTimeout(6500);
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 180)));
    try {
      await run(page, origin);
    } catch (e) {
      console.error(
        errors.slice(0, 4),
        hits.slice(-8),
        (await page.locator('body').innerText()).slice(-650),
      );
      throw e;
    }
    assert.ok(!api || hits.length > 0);
    assert.ok(
      hits.every(([, status]) => status === 200),
      JSON.stringify(hits),
    );
    return hits.length;
  } finally {
    await browser?.close();
    server.closeAllConnections();
    server.close();
  }
}
