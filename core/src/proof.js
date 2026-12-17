import { sign, verify, createPrivateKey, createPublicKey, generateKeyPairSync } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { hash, json, publish, outside, snapshot } from './files.js';

export async function keygen(dest) {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519', {
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  await publish(dest, [
    ['private.pem', privateKey],
    ['public.pem', publicKey],
  ]);
}
function manifest(files, release, dir) {
  if (typeof release !== 'string' || !/^[a-z0-9][a-z0-9._+-]{0,127}$/i.test(release))
    throw Error('Invalid release ID');
  return Buffer.from(
    json({
      schema: 'keel/v1',
      release,
      kind: dir ? 'tree' : 'file',
      files: [...files]
        .map(([path, { data, mode }]) => ({
          path,
          bytes: data.length,
          executable: Boolean(mode & 0o111),
          sha256: hash(data),
        }))
        .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)),
    }),
  );
}
export async function seal(files, dir, { release, key }) {
  const body = manifest(files, release, dir),
    entries = [['manifest.json', body]];
  if (key) {
    const priv = createPrivateKey(await readFile(key));
    if (priv.asymmetricKeyType !== 'ed25519') throw Error('Expected Ed25519');
    entries.push(['manifest.sig', sign(null, body, priv)]);
  }
  return entries;
}
export async function verifyProof(files, dir, proof, { trust, release }) {
  const pin = await realpath(trust);
  await outside(proof, pin);
  const pub = await readFile(pin, 'utf8');
  if (!pub.startsWith('-----BEGIN PUBLIC KEY-----')) throw Error('Expected pinned public key');
  const key = createPublicKey(pub),
    body = await readFile(join(proof, 'manifest.json'));
  if (
    key.asymmetricKeyType !== 'ed25519' ||
    !verify(null, body, key, await readFile(join(proof, 'manifest.sig')))
  )
    throw Error('Signature mismatch');
  if (!body.equals(manifest(files, release, dir))) throw Error('Release or inventory mismatch');
}
export async function loadSignedAssets(root, proof, options) {
  await outside(root, await realpath(options.trust));
  await outside(root, await realpath(proof));
  const { files, dir } = await snapshot(root);
  if (!dir) throw Error('Expected directory');
  await verifyProof(files, dir, proof, options);
  return (name) => (files.has(name) ? Buffer.from(files.get(name).data) : undefined);
}
