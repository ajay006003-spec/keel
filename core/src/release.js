import { parse as parseHTML } from 'parse5';
import { createHash } from 'node:crypto';
import { parse } from 'acorn';
import postcss from 'postcss';
import yauzl from 'yauzl';
import { checkPrivateSources } from './source-policy.js';
import { checkName, MiB } from './files.js';
const js = /\.[mc]?js$/i;
const html = /\.html?$/i;
const mapLink = /[#@]\s*sourceMappingURL\s*=/;
const text = (data) => new TextDecoder('utf8', { fatal: true }).decode(data);
export function policy(raw = {}) {
  const rules = {
    markers: [],
    privateSourceHashes: [],
    privateSources: [],
    denyPaths: [],
    publicFiles: null,
    scriptFree: false,
  };
  if (!raw || Array.isArray(raw) || typeof raw !== 'object') throw Error('Invalid policy');
  for (const [key, value] of Object.entries(raw)) {
    if (!Object.hasOwn(rules, key)) throw Error('Unknown policy field');
    if (key === 'scriptFree') {
      if (typeof value !== 'boolean') throw Error('Expected boolean');
    } else {
      if (
        !Array.isArray(value) ||
        value.length > 20000 ||
        value.some((s) => typeof s !== 'string' || !s.trim() || s.length > 1024)
      )
        throw Error('Invalid policy values');
      if (key === 'privateSourceHashes' && value.some((s) => !/^[0-9a-f]{64}$/.test(s)))
        throw Error('Invalid hash');
      if (['privateSourceHashes', 'privateSources', 'publicFiles'].includes(key) && !value.length)
        throw Error('Empty rule');
      if (key === 'publicFiles') value.forEach(checkName);
    }
    rules[key] = value;
  }
  return rules;
}
function integrity(name, source, files, enabled) {
  const stack = [
      parseHTML(source, {
        sourceCodeLocationInfo: true,
        onParseError: (err) => {
          if (err.code === 'duplicate-attribute') throw Error();
        },
      }),
    ],
    edits = [];
  const base = new URL(name.split('/').map(encodeURIComponent).join('/'), 'https://build.invalid/');
  while (stack.length) {
    const node = stack.pop();
    for (const c of node.childNodes || []) stack.push(c);
    if (node.content) stack.push(node.content);
    const a = Object.fromEntries((node.attrs || []).map((x) => [x.name, x.value]));
    if (node.tagName === 'base' && a.href !== undefined) throw Error();
    const url =
      node.tagName === 'script'
        ? a.src
        : node.tagName === 'link' &&
            (/\b(?:stylesheet|modulepreload)\b/i.test(a.rel) ||
              (/\bpreload\b/i.test(a.rel) && ['style', 'script'].includes(a.as)))
          ? a.href
          : undefined;
    if (!url || (!enabled && !a.integrity)) continue;
    const u = new URL(url, base);
    if (u.origin !== base.origin) continue;
    const target = decodeURIComponent(u.pathname.slice(1)),
      file = files.get(target);
    if (!file) throw Error();
    const loc = node.sourceCodeLocation;
    const position = loc.attrs?.integrity;
    const at = loc.startTag.startOffset + 1 + node.tagName.length;
    const attr = 'integrity="sha384-' + createHash('sha384').update(file.data).digest('base64') + '"';
    edits.push(position ? [position.startOffset, position.endOffset, attr] : [at, at, ' ' + attr]);
  }
  for (const [a, b, t] of edits.sort((a, b) => b[0] - a[0]))
    source = source.slice(0, a) + t + source.slice(b);
  return source;
}
function clean(name, data) {
  const source = text(data);
  if (!mapLink.test(source)) return data;
  if (js.test(name)) {
    const spots = [];
    const opt = {
      ecmaVersion: 'latest',
      onComment: (_, value, start, end) => {
        if (mapLink.test(value)) spots.push([start, end]);
      },
    };
    try {
      parse(source, { ...opt, sourceType: 'module' });
    } catch {
      spots.length = 0;
      parse(source, opt);
    }
    let s = source;
    for (const [start, end] of spots.reverse()) s = s.slice(0, start) + ' ' + s.slice(end);
    return Buffer.from(s);
  }
  const root = postcss.parse(source, { from: undefined });
  root.walkComments((c) => {
    if (mapLink.test(c.text)) c.remove();
  });
  return Buffer.from(root.toString());
}
export async function audit(files, rules, web = false) {
  const findings = [],
    stats = { files: files.size, bytes: 0, archiveEntries: 0, expandedBytes: 0 };
  const allowed = rules.publicFiles && new Set(rules.publicFiles);
  const add = (path, code, level = 'block') => findings.push({ path, code, level });
  async function inspect(path, data, depth) {
    if (depth === 0 && allowed && !allowed.has(path)) add(path, 'EXTRA');
    if (
      /(?:^|[!/])(?:\.env(?:\.|$)|\.git(?:\/|$)|\.npmrc|id_rsa|credentials\.json)|\.(?:pem|key|p12|pfx|jks|keystore)$/i.test(
        path,
      ) ||
      (web &&
        /(?:^|\/)(?:server\/|package(?:-lock)?\.json|keel\.[^/]+|migration\.json|\.keel\/)/i.test(path))
    )
      add(path, 'PRIVATE_FILE');
    if (/\.map$/i.test(path)) add(path, 'MAP');
    if (
      /\.(?:[cm]?tsx?|jsx|vue|svelte|py|go|c|cpp|rs|java|kt|swift|sql|pdb|bak|orig|log|dwarf)$/i.test(
        path,
      )
    )
      add(path, 'SOURCE');
    if (/\.(?:br|gz|zst|asar|dmg|7z|rar|tar|tgz)$/i.test(path)) add(path, 'OPAQUE');
    if (web && /(?:^|\/)(?:sw|service[-_]?worker|precache-manifest[^/]*)\.[mc]?js$/i.test(path))
      add(path, 'CACHE');
    if (web && /\.(exe|dylib|so|node|dll|dex|class)$/i.test(path)) add(path, 'SIGNED');
    if (rules.denyPaths.some((s) => path.toLowerCase().includes(s.toLowerCase()))) add(path, 'PATH');
    if (rules.markers.some((s) => data.includes(s) || data.includes(Buffer.from(s, 'utf16le'))))
      add(path, 'MARKER');
    if (
      /\.(zip|jar|ipa|apk|aab)$/i.test(path) ||
      (data.length >= 4 && data.readUInt32LE(0) === 0x04034b50)
    ) {
      if (web) add(path, 'ARCHIVE');
      if (depth >= 2) {
        add(path, 'LIMIT');
        return;
      }
      let zip;
      try {
        zip = await yauzl.fromBufferPromise(data, { lazyEntries: true, strictFileNames: true });
        const seen = new Set();
        for await (const e of zip.eachEntry()) {
          const name = e.fileName.replace(/\/$/, '');
          checkName(name);
          const k = name.normalize('NFC').toLowerCase();
          if (seen.has(k) || e.isEncrypted() || ((e.externalFileAttributes >>> 16) & 0xf000) === 0xa000)
            throw Error();
          seen.add(k);
          if (
            ++stats.archiveEntries > 20000 ||
            e.uncompressedSize > 32 * MiB ||
            (stats.expandedBytes += e.uncompressedSize) > 128 * MiB
          )
            throw Error();
          if (e.fileName.endsWith('/')) continue;
          const chunks = [];
          let n = 0;
          for await (const chunk of await zip.openReadStreamPromise(e)) {
            if ((n += chunk.length) > e.uncompressedSize) throw Error();
            chunks.push(chunk);
          }
          if (n !== e.uncompressedSize) throw Error();
          await inspect(path + '!/' + name, Buffer.concat(chunks), depth + 1);
        }
      } catch {
        add(path, 'ARCHIVE_INCOMPLETE');
      } finally {
        zip?.close();
      }
      return;
    }
    const s = data.toString('latin1');
    if (
      /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----|(?:gh[pousr]_|sk_live_|sk-proj-)[a-zA-Z0-9_-]{22,}|AKIA[A-Z0-9]{16}/.test(
        s,
      )
    )
      add(path, 'KEY');
    if (mapLink.test(s) && !path.endsWith('.map')) add(path, 'MAP_LINK');
    if (html.test(path) && /<(?:script|link)\b[^>]*\b(?:src|href)=["'](?:https?:)?\/\//i.test(s))
      add(path, 'REMOTE', 'review');
    if (/\.debug_info|\.debug_line|RSDS.{0,200}\.pdb/.test(s)) add(path, 'DEBUG', 'review');
    if (
      rules.scriptFree &&
      (js.test(path) ||
        /\.svg$/i.test(path) ||
        (html.test(path) &&
          /<(?:script|iframe|object|embed|svg|math|base)\b|\son[a-z]+\s*=|javascript\s*:/i.test(s)))
    )
      add(path, 'ACTIVE');
  }
  for (const [name, file] of files) {
    stats.bytes += file.data.length;
    await inspect(name, file.data, 0);
  }
  if (allowed) for (const n of allowed) if (!files.has(n)) add(n, 'MISSING');
  return { stats, findings, blocked: findings.filter((f) => f.level === 'block').length };
}
export async function protect(files, rules, { sri = true } = {}) {
  const before = await audit(files, rules, true),
    output = new Map(),
    changes = [];
  const failures = checkPrivateSources(files, rules);
  for (const [path, file] of files) {
    let data = file.data;
    try {
      if (/\.map$/i.test(path)) {
        const map = JSON.parse(text(data));
        if (map?.version !== 3 || !(Array.isArray(map.sources) || Array.isArray(map.sections)))
          throw Error();
        changes.push({ path, action: 'withheld map' });
        continue;
      }
      if (js.test(path) || /\.css$/i.test(path)) data = clean(path, data);
      if (!data.equals(file.data)) {
        changes.push({ path, action: 'removed map link' });
        if (/(?:^|[./-])[a-z0-9_-]{8,}(?:\.bundle)?\.(?:[mc]?js|css)$/i.test(path))
          failures.push({ path, code: 'IMMUTABLE', level: 'block' });
      }
    } catch {
      failures.push({ path, code: 'FORMAT', level: 'block' });
    }
    output.set(path, { data, mode: 0o644 });
  }
  for (const [path, file] of output)
    if (html.test(path)) {
      try {
        const data = Buffer.from(integrity(path, text(file.data), output, sri));
        if (!data.equals(file.data)) {
          changes.push({ path, action: 'updated integrity' });
          file.data = data;
        }
      } catch {
        failures.push({ path, code: 'INTEGRITY', level: 'block' });
      }
    }
  const after = await audit(output, rules, true);
  if (!output.size) failures.push({ path: '.', code: 'EMPTY', level: 'block' });
  for (const f of before.findings)
    if (
      ['KEY', 'MARKER', 'PRIVATE_FILE', 'PATH'].includes(f.code) &&
      !after.findings.some((x) => x.path === f.path && x.code === f.code)
    )
      failures.push(f);
  after.findings.push(...failures);
  after.blocked += failures.length;
  return { output, before, after, changes };
}
