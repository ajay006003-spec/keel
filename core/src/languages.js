import { parse } from '@babel/parser';
import { parseFragment } from 'parse5';
import { stripTypeScriptTypes } from 'node:module';
export const codeExt = /\.(?:m?[jt]s|[jt]sx|vue)$/;
export const serverExt = /\.m?[jt]s$/;
export const typed = (name) => /\.m?ts$/.test(name);
export const serverJS = (source, name) =>
  typed(name) ? stripTypeScriptTypes(source, { mode: 'strip' }) : source;
function block(source, name) {
  const plugins = ['estree', 'decorators-legacy', 'importAttributes'];
  if (/\.m?tsx?$/.test(name)) plugins.push('typescript');
  if (/\.[jt]sx?$/.test(name)) plugins.push('jsx');
  return parse(source, { sourceType: 'module', plugins, ranges: true, attachComment: false }).program;
}
export function clientTree(source, name) {
  if (!name.endsWith('.vue')) return block(source, name);
  const root = parseFragment(source, { sourceCodeLocationInfo: true });
  const body = [];
  for (const el of root.childNodes.filter((node) => node.tagName === 'script')) {
    const attrs = Object.fromEntries(el.attrs.map((a) => [a.name, a.value]));
    const lang = attrs.lang || 'js';
    if ('src' in attrs || !/^[jt]sx?$/.test(lang) || !el.sourceCodeLocation.endTag || body.length)
      throw Error('Unsupported Vue script in ' + name);
    const { startTag, endTag } = el.sourceCodeLocation;
    body.push(
      ...block(
        ' '.repeat(startTag.endOffset) + source.slice(startTag.endOffset, endTag.startOffset),
        'block.' + lang,
      ).body,
    );
  }
  return { type: 'Program', body };
}
export function resolveClient(path, files) {
  if (files.has(path)) return path;
  const matches = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.mts', '.vue']
    .flatMap((ext) => [path + ext, path + '/index' + ext])
    .filter((f) => files.has(f));
  if (matches.length > 1) throw Error('Ambiguous import ' + path);
  return matches[0] || path;
}
