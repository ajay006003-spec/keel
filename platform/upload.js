import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validate, requireThat } from './store.js';
export function summarize(report, project, release = report.release) {
  const scan = report.after || report.before;
  requireThat(
    ['audit', 'apply', 'seal', 'protect'].includes(report.command) &&
      Array.isArray(scan?.findings) &&
      typeof report.signed === 'boolean',
  );
  requireThat(
    scan.findings.every((f) => ['block', 'review'].includes(f.level)) &&
      scan.blocked === scan.findings.filter((f) => f.level === 'block').length,
  );
  return validate({
    project,
    release,
    files: scan.stats.files,
    blockers: scan.blocked,
    reviews: scan.findings.length - scan.blocked,
    signed: report.signed,
  });
}
export async function upload(origin, token, summary) {
  const u = new URL(origin);
  requireThat(u.origin === origin && u.protocol === 'http:' && u.hostname === '127.0.0.1');
  const r = await fetch(origin + '/api/releases', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
    body: JSON.stringify(validate(summary)),
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw Error('Upload refused. HTTP ' + r.status);
  return r.json();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, project, release] = process.argv.slice(2);
  console.log(
    await upload(
      process.env.KEEL_URL || 'http://127.0.0.1:4345',
      process.env.KEEL_WRITER,
      summarize(JSON.parse(await readFile(file, 'utf8')), project, release),
    ),
  );
}
