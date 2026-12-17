import { hash, MiB } from './files.js';
import { posix } from 'node:path';
export const sourceHash = (data) =>
  hash(
    data
      .toString()
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n'),
  );
function matches(map, paths, hashes, depth = 0) {
  if (depth > 10 || map?.version !== 3) throw Error();
  if (map.sections) {
    if (!Array.isArray(map.sections) || !map.sections.length || map.sources) throw Error();
    return map.sections.map((s) => matches(s.map, paths, hashes, depth + 1)).some(Boolean);
  }
  if (
    !Array.isArray(map.sources) ||
    !map.sources.length ||
    (map.sourceRoot != null && typeof map.sourceRoot !== 'string')
  )
    throw Error();
  if (hashes.size) {
    if (
      !Array.isArray(map.sourcesContent) ||
      map.sourcesContent.length !== map.sources.length ||
      map.sourcesContent.some((s) => typeof s !== 'string' || !s.trim())
    )
      throw Error();
    if (map.sourcesContent.some((s) => hashes.has(sourceHash(s)))) return true;
  }
  return map.sources.some((s) => {
    if (typeof s !== 'string' || !s.trim()) throw Error();
    const text = decodeURIComponent((map.sourceRoot || '') + '/' + s)
      .replaceAll('\\', '/')
      .toLowerCase();
    return paths.some((p) => text.includes(p) || posix.normalize(text).includes(p));
  });
}
export function checkPrivateSources(files, rules) {
  const paths = (rules.privateSources || []).map((p) => p.toLowerCase().replaceAll('\\', '/'));
  const hashes = new Set(rules.privateSourceHashes),
    result = [];
  if (!paths.length && !hashes.size) return result;
  for (const name of files.keys()) {
    if (!/\.[cm]?js$/i.test(name)) continue;
    try {
      const data = files.get(name + '.map').data;
      if (data.length > 24 * MiB) throw Error();
      if (matches(JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(data)), paths, hashes))
        result.push({ path: name, level: 'block', code: 'PRIVATE_SOURCE' });
    } catch {
      result.push({ path: name, level: 'block', code: 'PROVENANCE' });
    }
  }
  return result;
}
