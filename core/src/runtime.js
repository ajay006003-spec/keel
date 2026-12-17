import { createHash } from 'node:crypto';
import { createLocalJWKSet, createRemoteJWKSet, jwtVerify } from 'jose';
import { fields, project } from './contract.js';

export function jwtIdentity({
  issuer,
  audience,
  jwks,
  jwksUrl,
  algorithm = 'ES256',
  scope,
  tenantClaim = 'tenant',
  maxAge = 900,
}) {
  const secure = (url) => {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash) throw Error('Expected HTTPS');
    return u;
  };
  secure(issuer);
  if (
    typeof audience !== 'string' ||
    !audience.trim() ||
    !scope ||
    !/^\S+$/.test(scope) ||
    !['RS256', 'ES256', 'EdDSA'].includes(algorithm) ||
    !Number.isSafeInteger(maxAge) ||
    maxAge < 1 ||
    maxAge > 86400 ||
    !!jwks === !!jwksUrl
  )
    throw Error('Invalid JWT policy');
  const keys = jwks
    ? createLocalJWKSet(jwks)
    : createRemoteJWKSet(secure(jwksUrl), { timeoutDuration: 3000 });
  return async (req) => {
    const auth = req.headers.get('authorization') || '';
    const match = auth.length <= 16384 && /^Bearer ([A-Za-z0-9_.-]+)$/i.exec(auth);
    if (!match) return null;
    try {
      const { payload: p } = await jwtVerify(match[1], keys, {
        issuer,
        audience,
        algorithms: [algorithm],
        typ: 'at+jwt',
        maxTokenAge: maxAge,
        requiredClaims: ['sub', 'iat', 'exp', tenantClaim, 'scope'],
        clockTolerance: 2,
      });
      if (
        ![p.sub, p[tenantClaim]].every((v) => typeof v === 'string' && v.trim() && v.length <= 256) ||
        typeof p.scope !== 'string' ||
        !p.scope.split(' ').includes(scope) ||
        p.exp <= p.iat ||
        p.exp - p.iat > maxAge
      )
        return null;
      return Object.freeze({ id: p.sub, tenant: p[tenantClaim], issuer, scope });
    } catch (e) {
      if (e.code === 'ERR_JWKS_TIMEOUT' || e instanceof TypeError) throw e;
      return null;
    }
  };
}
export function redisQuota({ client, operation, limit, windowMs }) {
  if (
    typeof client?.eval !== 'function' ||
    !operation ||
    ![limit, windowMs].every((n) => Number.isSafeInteger(n) && n > 0)
  )
    throw Error('Invalid quota');
  const lua =
    "local n=redis.call('INCR',KEYS[1]); if n==1 or redis.call('PTTL',KEYS[1])<0 then redis.call('PEXPIRE',KEYS[1],ARGV[1]) end; return n";
  return async (actor) => {
    if (!actor?.id || !actor.tenant) return false;
    const key = createHash('sha256')
      .update(JSON.stringify([operation, actor.issuer, actor.tenant, actor.id]))
      .digest('hex');
    const count = await client.eval(lua, { keys: ['keel:quota:' + key], arguments: [String(windowMs)] });
    if (!Number.isSafeInteger(count) || count < 1) throw Error('Invalid quota response');
    return count <= limit;
  };
}
const reply = (status, body = { error: 'Request refused' }) =>
  Response.json(body, {
    status,
    headers: { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' },
  });
export function fetchEndpoint({
  origin,
  maxBytes = 16384,
  authenticate,
  authorize,
  consume,
  execute,
  inputFields,
  outputFields,
}) {
  const site = new URL(origin),
    inputs = fields(inputFields),
    outputs = fields(outputFields);
  if (
    site.origin !== origin ||
    !(
      site.protocol === 'https:' ||
      (site.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(site.hostname))
    ) ||
    ![authenticate, authorize, consume, execute].every((f) => typeof f === 'function') ||
    !Number.isSafeInteger(maxBytes) ||
    maxBytes < 1 ||
    maxBytes > 1048576
  )
    throw Error('Invalid access policy');
  return async (request) => {
    if (request.method !== 'POST') return reply(405);
    if (request.headers.get('origin') !== origin) return reply(403);
    if (
      request.headers.has('content-encoding') ||
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return reply(415);
    if (Number(request.headers.get('content-length')) > maxBytes) return reply(413);
    try {
      let n = 0;
      const chunks = [];
      if (request.body)
        for await (const chunk of request.body) {
          if ((n += chunk.length) > maxBytes) return reply(413);
          chunks.push(chunk);
        }
      const bytes = Buffer.concat(chunks);
      const actor = await authenticate(
        new Request(request.url, { method: 'POST', headers: request.headers, body: bytes }),
      );
      if (typeof actor?.id !== 'string' || !actor.id.trim()) return reply(401);
      if ((await consume(actor)) !== true) return reply(429);
      let input;
      try {
        input = Object.freeze(
          project(JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes)), inputs, true),
        );
      } catch {
        return reply(400);
      }
      if ((await authorize(actor, input)) !== true) return reply(403);
      return reply(200, project(await execute(actor, input), outputs));
    } catch {
      return reply(503);
    }
  };
}
export function nodeEndpoint(opts) {
  const handle = fetchEndpoint(opts);
  return async (req, res) => {
    try {
      if (req.method !== 'POST') {
        res.writeHead(405);
        return res.end();
      }
      const r = await handle(
        new Request(opts.origin + new URL(req.url, opts.origin).pathname, {
          method: 'POST',
          headers: req.headers,
          body: req,
          duplex: 'half',
        }),
      );
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    } catch {
      if (!res.headersSent) res.writeHead(503, { 'cache-control': 'no-store' });
      res.end();
    }
  };
}
