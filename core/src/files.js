import { createHash } from 'node:crypto';
import { readdir, lstat, readFile, realpath, mkdir, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve, relative, sep, isAbsolute } from 'node:path';
export const MiB = 1048576;
export const hash = (x) => createHash('sha256').update(x).digest('hex');
export const json = (x) => JSON.stringify(x, null, 2) + '\n';
export function checkName(name) {
  if (
    typeof name !== 'string' ||
    name.length > 1024 ||
    /[\\:\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\ufffd]/u.test(name) ||
    name.split('/').some((s) => !s || /[. ]$/.test(s))
  )
    throw Error('Unsafe path');
}
export async function outside(input, other) {
  const path = resolve(other);
  const rel = relative(await realpath(input), join(await realpath(dirname(path)), basename(path)));
  if (!(rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel)))
    throw Error('Output must stay outside input');
}
export async function snapshot(input) {
  const files = new Map(),
    seen = new Set();
  let bytes = 0;
  async function walk(path, name, depth) {
    const s = await lstat(path);
    if (s.isSymbolicLink()) throw Error('Symbolic link rejected');
    if (name) {
      checkName(name);
      const key = name.normalize('NFC').toLowerCase();
      if (seen.has(key)) throw Error('Path collision');
      seen.add(key);
    }
    if (seen.size > 20000 || depth > 64) throw Error('Too many paths');
    if (s.isDirectory()) {
      for (const p of (await readdir(path)).sort())
        await walk(join(path, p), name ? name + '/' + p : p, depth + 1);
    } else {
      if (!s.isFile() || s.nlink !== 1 || s.size > 128 * MiB || (bytes += s.size) > 256 * MiB)
        throw Error('Unsafe file or size limit');
      const data = await readFile(path);
      if (data.length !== s.size) throw Error('Changed during snapshot');
      files.set(name, { data, mode: s.mode & 0o777 });
    }
  }
  const dir = (await lstat(input)).isDirectory();
  await walk(input, dir ? '' : basename(input), 0);
  if (!files.size) throw Error('Empty input');
  return { files, dir };
}
export async function publish(dest, entries) {
  await mkdir(dest, { mode: 0o700 });
  try {
    for (const [name, data] of entries) {
      checkName(name);
      const file = join(dest, name);
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(file, data, { flag: 'wx', mode: name.startsWith('public/') ? 0o644 : 0o600 });
    }
    await writeFile(join(dest, 'COMPLETE'), 'keel/1\n', { flag: 'wx', mode: 0o600 });
  } catch (e) {
    await rm(dest, { recursive: true, force: true });
    throw e;
  }
}
