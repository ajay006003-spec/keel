import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdir, mkdtemp, writeFile, rm, readFile } from 'node:fs/promises';
import { resolve, join, extname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { SignJWT, generateKeyPair, exportJWK } from 'jose';
import { build } from 'esbuild';
import { migrate } from '../../src/migrate.js';
import { nodeEndpoint, jwtIdentity } from '../../src/runtime.js';
import { loadSignedAssets, keygen } from '../../src/proof.js';
import { valid } from './pricing.js';
export async function start(estimate = false) {
  await mkdir('.keel', { recursive: true });
  const root = await mkdtemp(resolve('.keel/store-')),
    out = join(root, 'split'),
    dist = join(root, 'dist'),
    release = join(root, 'release');
  const spec = JSON.parse(await readFile('examples/store/keel.migrate.json'));
  if (estimate) spec.operations[0].outputFields = ['total'];
  const config = join(root, 'config.json');
  await writeFile(config, JSON.stringify(spec));
  await migrate('examples/store', { out, config });
  const { outputFiles } = await build({
    entryPoints: [join(out, 'client/app.js')],
    bundle: true,
    format: 'esm',
    write: false,
    outdir: dist,
    sourcemap: 'external',
    minify: true,
  });
  await mkdir(dist);
  for (const f of outputFiles) await writeFile(join(dist, basename(f.path)), f.contents);
  const { copyFile } = await import('node:fs/promises');
  for (const f of ['index.html', 'shop.css']) await copyFile(join(out, 'client', f), join(dist, f));
  const keys = join(root, 'keys');
  await keygen(keys);
  execFileSync(process.execPath, [
    'src/cli.js',
    'apply',
    dist,
    '--out',
    release,
    '--policy',
    join(out, 'keel.policy.json'),
    '--key',
    join(keys, 'private.pem'),
    '--release',
    'paperfield-demo',
  ]);
  const read = await loadSignedAssets(join(release, 'public'), release, {
    trust: join(keys, 'public.pem'),
    release: 'paperfield-demo',
  });
  const { createRoutes } = await import(pathToFileURL(join(out, 'server/routes.mjs')));
  const { privateKey, publicKey } = await generateKeyPair('ES256');
  const issuer = 'https://identity.example',
    audience = 'paperfield',
    scope = 'quote:read';
  const token = await new SignJWT({ tenant: 'north', scope })
    .setProtectedHeader({ alg: 'ES256', typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject('demo')
    .setIssuedAt()
    .setExpirationTime('15m')
    .sign(privateKey);
  let routes;
  const server = createServer((req, res) => {
    res.setHeader('cache-control', 'no-store');
    res.setHeader(
      'content-security-policy',
      "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
    );
    if (req.headers.host !== new URL(origin).host) {
      res.writeHead(403);
      return res.end();
    }
    if (routes.has(req.url)) return routes.get(req.url)(req, res);
    const file = req.url === '/' ? 'index.html' : req.url.slice(1),
      data = read(file);
    if (req.method !== 'GET' || !data) {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      'content-type':
        { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' }[extname(file)] +
        '; charset=utf-8',
    });
    res.end(data);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  let remaining = 60;
  routes = createRoutes(nodeEndpoint, {
    origin,
    authenticate: jwtIdentity({ issuer, audience, scope, jwks: { keys: [await exportJWK(publicKey)] } }),
    consume: () => remaining-- > 0,
    authorize: (_, order) => valid(order),
  });
  return {
    origin,
    token,
    url: origin + '/#' + token,
    close: async () => {
      server.close();
      server.closeAllConnections();
      await rm(root, { recursive: true, force: true });
    },
  };
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const app = await start(process.argv.includes('--estimate'));
  console.log('Temporary local demo link (15 minutes)\n' + app.url);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
}
