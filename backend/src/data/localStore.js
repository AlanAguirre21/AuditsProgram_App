/**
 * The app's only local storage: one SQLite file with
 *   docs    data that must not go to the Data-Hub (accounts, settings, notification log…)
 *   lazy    large fields read only on demand
 *   outbox  changes not yet accepted by the Data-Hub
 *
 * The file is opened exclusively: a second copy of the app (or a script) fails to start instead of
 * working with stale data.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export function openLocalStore(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync(file);
  try {
    db.exec(`
      PRAGMA busy_timeout = 3000;
      PRAGMA locking_mode = EXCLUSIVE;
      PRAGMA journal_mode = DELETE;
      PRAGMA synchronous = FULL;
      BEGIN EXCLUSIVE;
      CREATE TABLE IF NOT EXISTS docs   (coll TEXT, id TEXT, json TEXT NOT NULL, PRIMARY KEY (coll, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS lazy   (coll TEXT, id TEXT, field TEXT, json TEXT NOT NULL, PRIMARY KEY (coll, id, field)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS outbox (coll TEXT, id TEXT, op TEXT NOT NULL, json TEXT, queued_at TEXT NOT NULL, error TEXT, PRIMARY KEY (coll, id)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS meta   (key TEXT PRIMARY KEY, value TEXT) WITHOUT ROWID;
      COMMIT;`);
  } catch (err) {
    db.close();
    if (/locked|busy/i.test(err.message)) {
      throw new Error(`${file} is in use by another copy of the app. Stop it first (only one process can use this file).`);
    }
    throw err;
  }

  const sql = {
    all: db.prepare('SELECT id, json FROM docs WHERE coll = ? ORDER BY id'),
    put: db.prepare('INSERT INTO docs (coll, id, json) VALUES (?, ?, ?) ON CONFLICT (coll, id) DO UPDATE SET json = excluded.json'),
    del: db.prepare('DELETE FROM docs WHERE coll = ? AND id = ?'),
    lazyGet: db.prepare('SELECT json FROM lazy WHERE coll = ? AND id = ? AND field = ?'),
    lazyPut: db.prepare('INSERT INTO lazy (coll, id, field, json) VALUES (?, ?, ?, ?) ON CONFLICT (coll, id, field) DO UPDATE SET json = excluded.json'),
    lazyDel: db.prepare('DELETE FROM lazy WHERE coll = ? AND id = ?'),
    outAll: db.prepare('SELECT coll, id, op, json FROM outbox ORDER BY queued_at, id'),
    outPut: db.prepare('INSERT INTO outbox (coll, id, op, json, queued_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (coll, id) DO UPDATE SET op = excluded.op, json = excluded.json, error = NULL'),
    outDel: db.prepare('DELETE FROM outbox WHERE coll = ? AND id = ?'),
    outErr: db.prepare('UPDATE outbox SET error = ? WHERE coll = ? AND id = ?'),
    metaGet: db.prepare('SELECT value FROM meta WHERE key = ?'),
    metaPut: db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value'),
  };

  return {
    file,
    /** Runs `fn` atomically: everything is written or nothing is. */
    atomic(fn) {
      db.exec('BEGIN IMMEDIATE');
      try {
        fn();
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }
    },
    load: (coll) => sql.all.all(coll).map((r) => JSON.parse(r.json)),
    put: (coll, id, doc) => void sql.put.run(coll, id, JSON.stringify(doc)),
    remove(coll, id) {
      sql.del.run(coll, id);
      sql.lazyDel.run(coll, id);
    },
    getLazy(coll, id, field) {
      const row = sql.lazyGet.get(coll, id, field);
      return row ? JSON.parse(row.json) : undefined;
    },
    putLazy: (coll, id, field, value) => void sql.lazyPut.run(coll, id, field, JSON.stringify(value)),
    outbox: () => sql.outAll.all().map((r) => ({ coll: r.coll, id: r.id, op: r.op, doc: r.json ? JSON.parse(r.json) : null })),
    queue: ({ coll, id, op, doc }) => void sql.outPut.run(coll, id, op, doc ? JSON.stringify(doc) : null, new Date().toISOString()),
    unqueue: (coll, id) => void sql.outDel.run(coll, id),
    markRejected: (coll, id, error) => void sql.outErr.run(error, coll, id),
    getMeta: (key) => sql.metaGet.get(key)?.value,
    setMeta: (key, value) => void sql.metaPut.run(key, value),
    close: () => db.close(),
  };
}
