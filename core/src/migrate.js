import { lstat, readFile, realpath } from 'node:fs/promises';
import { join, resolve, dirname, basename, posix } from 'node:path';
import { randomUUID } from 'node:crypto';
import { parse } from 'acorn';
import { analyze } from 'eslint-scope';
import { fields } from './contract.js';
import { serverJS, typed, clientTree, resolveClient, codeExt, serverExt } from './languages.js';
import { json, hash, MiB, checkName, outside, snapshot, publish } from './files.js';
import { sourceHash } from './source-policy.js';

const fail = (s) => {
  throw Error('Migration: ' + s);
};
const globals = new Set(
  'Array Boolean Error Infinity JSON Math NaN Number Object RangeError String TypeError isFinite isNaN parseFloat parseInt undefined'.split(
    ' ',
  ),
);
function pathName(p) {
  if (
    typeof p !== 'string' ||
    p.length > 512 ||
    !/^(\w[\w.-]*\/)*\w[\w.-]*$/.test(p) ||
    p.split('/').includes('node_modules')
  )
    fail('unsafe relative path');
  checkName(p);
  return p;
}
function keys(o, names) {
  if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).some((k) => !names.includes(k)))
    fail('unknown configuration key');
}
function config(raw) {
  const spec = JSON.parse(raw);
  keys(spec, ['clientRoot', 'operations']);
  pathName(spec.clientRoot);
  if (!Array.isArray(spec.operations) || !spec.operations.length || spec.operations.length > 32)
    fail('expected 1 to 32 operations');
  const routes = new Set(),
    files = new Set();
  for (const o of spec.operations) {
    keys(o, ['name', 'route', 'module', 'auth', 'tenantField', 'inputFields', 'outputFields']);
    const name = pathName(o.module);
    if (
      !serverExt.test(name) ||
      name.endsWith('.d.ts') ||
      !['session', 'bearer'].includes(o.auth) ||
      typeof o.name !== 'string' ||
      !/^[A-Za-z_$][\w$]*$/.test(o.name) ||
      globals.has(o.name) ||
      o.name === 'fetch' ||
      typeof o.route !== 'string' ||
      !/^\/api\/[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(o.route)
    )
      fail('invalid operation');
    fields(o.inputFields);
    fields(o.outputFields);
    if ('tenantField' in o && !o.inputFields.includes(o.tenantField)) fail('invalid tenant binding');
    if (routes.has(o.route) || files.has(name.toLowerCase())) fail('duplicate route or module');
    routes.add(o.route);
    files.add(name.toLowerCase());
  }
  return spec;
}
function decode(data) {
  if (!data || data.length > 4 * MiB) fail('missing module or module over 4 MiB');
  return new TextDecoder('utf8', { fatal: true }).decode(data);
}
function walk(root, fn) {
  const stack = [[root, null, null]];
  while (stack.length) {
    const [n, p, scope] = stack.pop();
    if (fn(n, p, scope) === false) continue;
    const next = ['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression'].includes(
      n.type,
    )
      ? n
      : scope;
    for (const v of Object.values(n))
      if (v && typeof v === 'object')
        for (const x of Array.isArray(v) ? v : [v]) if (x?.type) stack.push([x, n, next]);
  }
}
function parsePrivate(data, name) {
  const tree = parse(serverJS(decode(data), name), {
    sourceType: 'module',
    ecmaVersion: 'latest',
    ranges: true,
  });
  const stop = () => fail('review dependency or side effect in ' + name);
  const scopes = analyze(tree, { ecmaVersion: 2024, sourceType: 'module', fallback: 'iteration' });
  if (scopes.globalScope.through.some((r) => r.isWrite() || !globals.has(r.identifier.name))) stop();
  const exports = new Map(),
    imports = [];
  for (const node of tree.body) {
    if (node.type === 'ImportDeclaration') {
      if (
        !node.specifiers.length ||
        node.attributes?.length ||
        node.specifiers.some((s) => s.type === 'ImportNamespaceSpecifier')
      )
        stop();
      imports.push(node);
      continue;
    }
    const d = node.type.startsWith('Export') ? node.declaration : node;
    if (!d || !['FunctionDeclaration', 'VariableDeclaration'].includes(d.type)) stop();
    if (d.type === 'VariableDeclaration') {
      if (d.kind !== 'const') stop();
      for (const item of d.declarations) {
        if (item.id.type !== 'Identifier') stop();
        if (!/FunctionExpression$/.test(item.init.type))
          walk(item.init, (n) => {
            if (
              ![
                'Literal',
                'ObjectExpression',
                'ArrayExpression',
                'Property',
                'UnaryExpression',
                'Identifier',
              ].includes(n.type)
            )
              stop();
          });
        if (node.type === 'ExportNamedDeclaration') exports.set(item.id.name, item.init);
      }
    } else if (node.type.startsWith('Export'))
      exports.set(node.type === 'ExportDefaultDeclaration' ? 'default' : d.id.name, d);
  }
  walk(tree, (n) => {
    if (
      ['ImportExpression', 'MetaProperty', 'ThisExpression', 'WithStatement', 'NewExpression'].includes(
        n.type,
      ) ||
      (n.type === 'AssignmentExpression' && n.left.type !== 'Identifier') ||
      (n.type === 'UpdateExpression' && n.argument.type !== 'Identifier') ||
      (n.type === 'UnaryExpression' && n.operator === 'delete') ||
      (n.type === 'MemberExpression' &&
        ['constructor', 'random'].includes(n.property.name || n.property.value))
    )
      stop();
  });
  return { exports, imports };
}
function proxy(o) {
  const ts = typed(o.module),
    bearer = o.auth === 'bearer';
  const arg = ts
    ? ': { ' + o.inputFields.map((k) => k + ': string | number | boolean | null').join('; ') + ' }'
    : '';
  return [
    '// Generated by Keel. Contains only the public request contract.',
    'export async function ' +
      o.name +
      '(input' +
      arg +
      (bearer ? (ts ? ', token: string' : ', token') : '') +
      ') {',
    '  const allowed = ' + JSON.stringify(o.inputFields) + ';',
    "  if (!input || typeof input !== 'object' || Array.isArray(input) ||",
    "      Object.keys(input).length !== allowed.length) throw new TypeError('Invalid input');",
    '  const data = Object.create(null);',
    '  for (const key of allowed) {',
    '    const field = Object.getOwnPropertyDescriptor(input, key);',
    "    if (!field || !('value' in field)) throw new TypeError('Invalid field');",
    '    const value = field.value;',
    "    if (value !== null && typeof value !== 'string' && typeof value !== 'boolean' && !Number.isFinite(value))",
    "      throw new TypeError('Expected a scalar');",
    '    data[key] = value;',
    '  }',
    '  const headers' +
      (ts ? ': Record<string,string>' : '') +
      " = {'Content-Type':'application/json'};",
    ...(bearer
      ? [
          "  if (typeof token !== 'string' || !token) throw new TypeError('Access token required');",
          "  headers.authorization = 'Bearer ' + token;",
        ]
      : ['  ']),
    '  const response = await fetch(' + JSON.stringify(o.route) + ', {',
    "    method:'POST', credentials:'" +
      (bearer ? 'omit' : 'same-origin') +
      "', mode:'same-origin', redirect:'error',",
    "    cache:'no-store', headers, body:JSON.stringify(data)",
    '  });',
    "  if (!response.ok) throw new Error('Operation refused (' + response.status + ')');",
    '  return response.json();',
    '}',
    '',
  ].join('\n');
}
function createRoutes(adapter, { origin, authenticate, authorize, consume, maxBytes }) {
  if (![adapter, authenticate, authorize, consume].every((f) => typeof f === 'function'))
    throw Error('Missing access policy');
  return new Map(
    CONTRACTS.map((op, i) => [
      op.route,
      adapter({
        origin,
        maxBytes,
        inputFields: op.inputFields,
        outputFields: op.outputFields,
        authenticate: (req) => {
          if (op.auth === 'bearer' && !/^Bearer \S+$/i.test(req.headers.get('authorization') || ''))
            return null;
          return authenticate(req, op.route, op.auth);
        },
        consume: (actor) => consume(actor, op.route),
        authorize: (actor, input) =>
          op.tenantField && (!actor.tenant || actor.tenant !== input[op.tenantField])
            ? false
            : authorize(actor, input, op.route),
        execute: (_, input) => OPERATIONS[i](input),
      }),
    ]),
  );
}
function rewrite(source, name, paths, prefix, entries, moved, sync, used) {
  const tree = clientTree(source, name),
    bindings = new Map(),
    edits = [];
  const stop = () => fail('unsupported call or shared import in ' + name);
  walk(tree, (n) => {
    if (
      ![
        'ImportExpression',
        'ImportDeclaration',
        'ExportNamedDeclaration',
        'ExportAllDeclaration',
      ].includes(n.type) ||
      !n.source
    )
      return;
    const ref = n.source.value;
    if (typeof ref !== 'string') stop();
    if (!ref.startsWith('.')) return;
    const resolved = resolveClient(posix.join(posix.dirname(name), ref.split(/[?#]/)[0]), paths);
    if (!resolved.startsWith(prefix) || (moved.has(resolved) && !entries.has(resolved))) stop();
    if (entries.has(resolved) && /[?#]/.test(ref)) stop();
    if (!sync.has(resolved)) return;
    const op = entries.get(resolved);
    if (n.type !== 'ImportDeclaration' || !n.specifiers.length) stop();
    for (const s of n.specifiers) {
      if (s.type !== 'ImportSpecifier' || s.imported.name !== op.name) stop();
      bindings.set(s.local.name, op);
    }
  });
  if (bindings.size)
    walk(tree, (n, p, scope) => {
      if (n.type === 'ImportDeclaration') return false;
      if (n.type !== 'Identifier' || !bindings.has(n.name)) return;
      const op = bindings.get(n.name);
      if (
        !scope?.async ||
        p?.type !== 'CallExpression' ||
        p.callee !== n ||
        p.optional ||
        p.arguments.length !== (op.auth === 'bearer' ? 2 : 1) ||
        p.arguments.some((a) => a.type === 'SpreadElement')
      )
        stop();
      edits.push([p.start, '(await '], [p.end, ')']);
      used.add(op);
    });
  for (const [i, t] of edits.sort((a, b) => b[0] - a[0]))
    source = source.slice(0, i) + t + source.slice(i);
  if (edits.length) clientTree(source, name);
  return { source, calls: edits.length / 2 };
}
export async function discover(input) {
  const { dir, files } = await snapshot(input);
  if (!dir) fail('expected source directory');
  const candidates = [],
    skipped = [];
  for (const [name, f] of files) {
    if (!serverExt.test(name)) continue;
    try {
      const result = parsePrivate(f.data, name);
      for (const [key, fn] of result.exports)
        if (
          key !== 'default' &&
          fn.params?.length === 1 &&
          fn.params[0].type === 'Identifier' &&
          !fn.generator
        )
          candidates.push({
            module: name,
            name: key,
            async: fn.async,
            check: result.exports.size === 1 ? 'local syntax eligible' : 'isolate export',
          });
    } catch {
      skipped.push(name);
    }
  }
  return {
    candidates,
    skipped,
    scope: 'Review dependencies and approve request and response fields before migration.',
  };
}
export async function migrate(project, opts = {}) {
  if (!(await lstat(project)).isDirectory()) fail('select a directory');
  const root = await realpath(project),
    file = resolve(opts.config || join(root, 'keel.migrate.json'));
  const info = await lstat(file);
  if (!info.isFile() || info.size > 65536) fail('expected regular migration contract');
  const raw = await readFile(file),
    { operations, clientRoot } = config(raw);
  const client = join(root, clientRoot),
    prefix = clientRoot + '/';
  if ((await realpath(client)) !== client) fail('symlinked client');
  await outside(client, file);
  const dest = resolve(opts.out || join(dirname(root), basename(root) + '.split-' + randomUUID()));
  await outside(root, dest);
  const { dir, files } = await snapshot(client);
  if (!dir) fail('expected source folder');
  const entries = new Map(operations.map((op) => [prefix + op.module, op]));
  const moved = new Map(),
    pending = new Set(),
    sync = new Set(),
    used = new Set();
  let size = 0;
  async function collect(name) {
    if (pending.has(name) || pending.size > 48) fail('private cycle or depth limit');
    if (moved.has(name)) return moved.get(name).exports;
    if (!serverExt.test(pathName(name)) || moved.size >= 512) fail('invalid dependency');
    const path = join(root, name),
      s = await lstat(path);
    if (!s.isFile() || s.nlink !== 1 || s.size > 4 * MiB || (await realpath(path)) !== path)
      fail('unsafe dependency');
    const data = name.startsWith(prefix)
      ? files.get(name.slice(prefix.length))?.data
      : await readFile(path);
    if (!data || (size += data.length) > 32 * MiB) fail('missing or oversized dependency');
    const { exports, imports } = parsePrivate(data, name);
    if (entries.has(name)) {
      const op = entries.get(name),
        fn = exports.get(op.name);
      if (
        exports.size !== 1 ||
        fn?.params?.length !== 1 ||
        fn.params[0].type !== 'Identifier' ||
        fn.generator
      )
        fail('expected single function in ' + name);
      if (!fn.async) sync.add(name);
    }
    pending.add(name);
    moved.set(name, { exports, data });
    for (const item of imports) {
      const ref = item.source.value;
      if (!/^\.{1,2}\//.test(ref) || !serverExt.test(ref)) fail('use explicit relative imports');
      const next = posix.join(posix.dirname(name), ref);
      const names = await collect(next);
      for (const s of item.specifiers)
        if (!names.has(s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported.name))
          fail('unresolved import');
    }
    pending.delete(name);
    return exports;
  }
  for (const file of entries.keys()) await collect(file);
  const hashes = new Set([...moved.values()].map((f) => sourceHash(f.data)));
  const paths = new Set([...files.keys()].map((f) => prefix + f)),
    output = [],
    rewrites = [];
  for (const [fileName, { data }] of files) {
    const name = prefix + fileName;
    let bytes = data;
    if (entries.has(name)) {
      bytes = proxy(entries.get(name));
      clientTree(bytes, name);
    } else if (moved.has(name)) continue;
    else {
      if (
        fileName.split('/').some((p) => p.startsWith('.') || p === 'node_modules') ||
        !/\.(?:m?[jt]s|[jt]sx|vue|scss|sass|less|css|html?|png|jpe?g|avif|svg|webp|woff2?|ico)$/.test(
          name,
        )
      )
        fail('unsupported client file ' + fileName);
      if (codeExt.test(name)) {
        if (hashes.has(sourceHash(data))) fail('duplicated private module');
        const r = rewrite(decode(data), name, paths, prefix, entries, moved, sync, used);
        if (r.calls) {
          rewrites.push({ module: fileName, calls: r.calls });
          bytes = r.source;
        }
      }
    }
    output.push(['client/' + fileName, bytes]);
  }
  for (const file of sync) if (!used.has(entries.get(file))) fail('no safe async caller for ' + file);
  const clientFiles = output.length;
  for (const [name, f] of moved) output.push(['server/modules/' + name, f.data]);
  const routes =
    operations
      .map(
        (op, i) =>
          'import {' + op.name + ' as op' + i + "} from './modules/" + prefix + op.module + "';",
      )
      .join('\n') +
    '\nconst CONTRACTS=' +
    json(operations) +
    ';\nconst OPERATIONS=[' +
    operations.map((_, i) => 'op' + i).join(',') +
    '];\nexport ' +
    createRoutes.toString() +
    '\n';
  parse(routes, { ecmaVersion: 'latest', sourceType: 'module' });
  output.push(
    ['server/routes.mjs', routes],
    ['server/package.json', json({ type: 'module', private: true })],
  );
  const portable = typeof KEEL_PORTABLE_RUNTIME === 'string';
  if (portable) output.push(['server/keel-runtime.mjs', KEEL_PORTABLE_RUNTIME]);
  const report = {
    schema: 'keel-migration/v1',
    portable,
    clientRoot,
    clientFiles,
    configHash: hash(raw),
    operations,
    rewrites,
    dest,
    privateFiles: [...moved].map(([path, f]) => ({ path, sha256: hash(f.data) })),
    generated: !opts.dryRun,
  };
  output.push(
    ['migration.json', json(report)],
    [
      'keel.policy.json',
      json({ privateSources: ['/server/modules/'], privateSourceHashes: [...hashes] }),
    ],
  );
  if (!opts.dryRun) await publish(dest, output);
  return report;
}
