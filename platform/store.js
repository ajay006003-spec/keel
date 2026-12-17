import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
const plans = { starter: { projects: 1, history: 20 }, team: { projects: 25, history: 500 } };
const digest = (x) => createHash('sha256').update(x).digest('hex');
const token = () => randomBytes(32).toString('base64url');
export function requireThat(ok, status = 400) {
  if (!ok) throw Object.assign(Error('Rejected'), { status });
}
const label = (x) => typeof x === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,47}$/.test(x);
const keys = ['project', 'release', 'files', 'blockers', 'reviews', 'signed'];
export function validate(r) {
  requireThat(
    r && typeof r === 'object' && Object.keys(r).sort().join(',') === [...keys].sort().join(','),
  );
  requireThat(
    label(r.project) &&
      typeof r.release === 'string' &&
      /^[a-z0-9][a-z0-9._+-]{0,127}$/i.test(r.release),
  );
  for (const k of ['files', 'blockers', 'reviews'])
    requireThat(Number.isSafeInteger(r[k]) && r[k] >= 0 && r[k] <= 1000000);
  requireThat(r.files > 0 && typeof r.signed === 'boolean' && !(r.signed && r.blockers > 0));
  return r;
}
export function open(file) {
  const db = new DatabaseSync(file);
  db.exec(
    'PRAGMA busy_timeout=2000; PRAGMA foreign_keys=ON;' +
      'CREATE TABLE IF NOT EXISTS spaces(name TEXT PRIMARY KEY,plan TEXT NOT NULL,viewer TEXT UNIQUE,writer TEXT UNIQUE);' +
      'CREATE TABLE IF NOT EXISTS runs(id INTEGER PRIMARY KEY,space TEXT REFERENCES spaces(name), project TEXT,release TEXT,files INTEGER,blockers INTEGER,reviews INTEGER,signed INTEGER,created INTEGER,UNIQUE(space,project,release));',
  );
  const call = (sql) => db.prepare(sql);
  return {
    close: () => db.close(),
    provision(name, plan, action = 'create') {
      requireThat(label(name) && Object.hasOwn(plans, plan));
      const viewer = token(),
        writer = token();
      if (action === 'create')
        call('INSERT INTO spaces VALUES(?,?,?,?)').run(name, plan, digest(viewer), digest(writer));
      else {
        requireThat(action === 'rotate');
        requireThat(
          call('UPDATE spaces SET viewer=?,writer=?,plan=? WHERE name=?').run(
            digest(viewer),
            digest(writer),
            plan,
            name,
          ).changes === 1,
          404,
        );
      }
      return { name, plan, viewer, writer };
    },
    auth(value, role) {
      requireThat(typeof value === 'string' && /^Bearer [\w-]{43}$/.test(value), 401);
      const account = call(
        'SELECT name,plan FROM spaces WHERE ' + (role === 'view' ? 'viewer' : 'writer') + '=?',
      ).get(digest(value.slice(7)));
      requireThat(account, 401);
      return account;
    },
    record({ name, plan }, input, created = Date.now()) {
      const r = validate(input);
      db.exec('BEGIN IMMEDIATE');
      try {
        const limits = plans[plan];
        const existing = call(
          'SELECT files,blockers,reviews,signed FROM runs WHERE space=? AND project=? AND release=?',
        ).get(name, r.project, r.release);
        if (existing) {
          requireThat(
            Object.entries(existing).every(([k, v]) => v === Number(r[k])),
            409,
          );
          db.exec('COMMIT');
          return { duplicate: true };
        }
        const projects = call('SELECT DISTINCT project FROM runs WHERE space=?').all(name);
        requireThat(
          projects.some((p) => p.project === r.project) || projects.length < limits.projects,
          403,
        );
        call(
          'INSERT INTO runs(space,project,release,files,blockers,reviews,signed,created) VALUES(?,?,?,?,?,?,?,?)',
        ).run(name, r.project, r.release, r.files, r.blockers, r.reviews, Number(r.signed), created);
        call(
          'DELETE FROM runs WHERE space=? AND project=? AND id NOT IN (SELECT id FROM runs WHERE space=? AND project=? ORDER BY id DESC LIMIT ?)',
        ).run(name, r.project, name, r.project, limits.history);
        db.exec('COMMIT');
        return { duplicate: false };
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
    list({ name, plan }) {
      return {
        name,
        plan,
        limits: plans[plan],
        runs: call(
          'SELECT project,release,files,blockers,reviews,signed,created FROM runs WHERE space=? ORDER BY id DESC',
        ).all(name),
      };
    },
  };
}
