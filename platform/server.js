import { createServer } from 'node:http';
import { readFileSync, mkdirSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { once } from 'node:events';
import { open, requireThat } from './store.js';
const assets = new Map(
  [
    ['/', 'index.html', 'text/html'],
    ['/app.js', 'app.js', 'text/javascript'],
    ['/style.css', 'style.css', 'text/css'],
  ].map(([route, file, type]) => [route, [type, readFileSync(new URL(file, import.meta.url))]]),
);
export async function serve(store, port = 0, demo = false) {
  const server = createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(data));
    };
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'",
    );
    try {
      requireThat(
        req.headers.host === new URL(origin).host &&
          (!req.headers.origin || req.headers.origin === origin),
        403,
      );
      if (req.method === 'GET' && assets.has(req.url)) {
        const [type, data] = assets.get(req.url);
        res.writeHead(200, { 'content-type': type + '; charset=utf-8' });
        return res.end(data);
      }
      requireThat(req.url === '/api/releases', 404);
      if (req.method === 'GET')
        return send(200, { ...store.list(store.auth(req.headers.authorization, 'view')), demo });
      requireThat(req.method === 'POST', 405);
      requireThat(req.headers['content-type'] === 'application/json', 415);
      store.auth(req.headers.authorization, 'write');
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        requireThat((size += chunk.length) <= 1024, 413);
        chunks.push(chunk);
      }
      const report = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const result = store.record(store.auth(req.headers.authorization, 'write'), report);
      send(result.duplicate ? 200 : 201, result);
    } catch (e) {
      send(e.status || (e instanceof SyntaxError ? 400 : 500), { error: 'Release request rejected' });
    }
  });
  server.listen(port, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { server, origin };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.umask(0o077);
  const [cmd, name, plan] = process.argv.slice(2),
    demo = cmd === 'demo';
  if (!demo) mkdirSync('.keel', { recursive: true, mode: 0o700 });
  const store = open(demo ? ':memory:' : '.keel/workspaces.sqlite');
  if (['create', 'rotate'].includes(cmd)) {
    console.log(JSON.stringify(store.provision(name, plan, cmd), null, 2));
    store.close();
  } else if (demo || cmd === 'serve') {
    let fragment = '';
    if (demo) {
      const keys = store.provision('Paperfield', 'team');
      fragment = '#' + keys.viewer;
      for (let i = 0; i < 24; i++)
        store.record(
          keys,
          {
            project: ['checkout', 'studio', 'catalog'][i % 3],
            release: 'v2.4.' + (120 + i),
            files: 138 + ((i * 71) % 211),
            blockers: i % 7 === 0 ? 2 : 0,
            reviews: i % 4,
            signed: i % 7 !== 0,
          },
          Date.now() - (24 - i) * 2300000,
        );
    }
    const { origin } = await serve(store, Number(process.env.PORT || 4345), demo);
    console.log(origin + '/' + fragment);
  } else throw Error('Use create|rotate NAME starter|team, serve or demo');
}
