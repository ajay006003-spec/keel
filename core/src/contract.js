export function fields(keys) {
  if (
    !Array.isArray(keys) ||
    !keys.length ||
    keys.length > 128 ||
    new Set(keys).size !== keys.length ||
    keys.some(
      (k) =>
        typeof k !== 'string' ||
        !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(k) ||
        ['toJSON', 'constructor', 'prototype'].includes(k),
    )
  )
    throw Error('Invalid field list');
  return Object.freeze([...keys]);
}
export function project(data, allowed, exact = false) {
  if (
    data === null ||
    typeof data !== 'object' ||
    Array.isArray(data) ||
    (exact && Object.keys(data).length !== allowed.length)
  )
    throw Error('Invalid object');
  return Object.fromEntries(
    allowed.map((key) => {
      const d = Object.getOwnPropertyDescriptor(data, key);
      if (!d || !('value' in d)) throw Error('Missing data');
      const v = d.value;
      if (!(v === null || typeof v === 'string' || typeof v === 'boolean' || Number.isFinite(v)))
        throw Error('Expected scalar');
      return [key, v];
    }),
  );
}
