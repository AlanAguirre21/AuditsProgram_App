/**
 * One-time move from the app's old MongoDB to the Data-Hub + local SQLite file.
 *
 *   node scripts/migrateToDataHub.js            → shows what would be moved; changes nothing
 *   node scripts/migrateToDataHub.js --send     → moves it and compares every document
 *
 * Reads MONGO_URI from .env and never writes to MongoDB. Stop the API before --send.
 * It can be repeated after a failure: documents are matched by id.
 */
import { isDeepStrictEqual, parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { connectDb, disconnectDb, hubStatus } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { createDataHubClient } from '../src/data/dataHub.js';
import { getMeta, readLazy, registry, setMeta, syncNow } from '../src/data/runtime.js';
import { PRIVATE_ENTITIES } from '../src/models/changeLog.model.js';

const { values } = parseArgs({ options: { send: { type: 'boolean', default: false } } });
if (!process.env.MONGO_URI || env.isDemo) {
  console.error('MONGO_URI is needed in .env (and --demo is not supported).');
  process.exit(1);
}

/** MongoDB collection → function returning [model, document] pairs. */
const to = (model) => (d) => [[model, d]];
const PLAN = {
  users: to('User'),
  groups: to('Group'),
  nonWorkingDays: to('NonWorkingDay'),
  auditDefinitions: to('AuditDefinition'),
  auditOccurrences: to('Occurrence'),
  evidence: (d) => [['Evidence', d], ['EvidenceFile', d]],
  changeLog: (d) => [[PRIVATE_ENTITIES.includes(d.entity) ? 'PrivateChangeLog' : 'ChangeLog', d]],
  settings: to('Settings'),
  notificationRules: to('NotificationRule'),
  notificationLog: to('NotificationLog'),
  imports: to('Import'),
  ottoQuestions: to('OttoQuestion'),
  jobRuns: to('JobRun'),
};
const SKIPPED = { twoFactorChallenges: 'codes that expire in minutes', jobLocks: 'temporary locks' };

const plain = (v) => {
  if (v?._bsontype === 'ObjectId') return v.toHexString();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object' && !(v instanceof Date)) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]));
  return v;
};

// ---------------------------------------------------------------------------- read and validate
await mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 5000 });
const source = mongoose.connection.db;
const names = (await source.listCollections().toArray()).map((c) => c.name);
const unknown = names.filter((n) => !PLAN[n] && !SKIPPED[n]);

const moves = new Map(); // model → documents ready to be stored
const report = [];
const problems = [];
for (const [name, split] of Object.entries(PLAN)) {
  const docs = names.includes(name) ? (await source.collection(name).find().sort({ _id: 1 }).toArray()).map(plain) : [];
  const targets = {};
  for (const raw of docs) {
    for (const [model, d] of split(raw)) {
      targets[model] = (targets[model] ?? 0) + 1;
      try {
        moves.set(model, [...(moves.get(model) ?? []), registry.get(model).clean(d)]);
      } catch (err) {
        problems.push(`${name} ${raw._id}: ${err.message}`);
      }
    }
  }
  const where = (m) => (registry.get(m).hubCollection ? `Data-Hub ${registry.get(m).hubCollection}` : `local ${m}`);
  report.push({ MongoDB: name, documents: docs.length, goesTo: Object.entries(targets).map(([m, n]) => `${where(m)} (${n})`).join(' + ') || '—' });
}
for (const [name, why] of Object.entries(SKIPPED)) if (names.includes(name)) report.push({ MongoDB: name, documents: await source.collection(name).countDocuments(), goesTo: `not moved: ${why}` });
console.log(`From ${source.databaseName} to ${env.DATAHUB_URL} and ${env.LOCAL_DB_PATH}\n`);
console.table(report);
await mongoose.disconnect();
if (unknown.length) problems.push(`Collections this script does not know: ${unknown.join(', ')}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s); nothing was moved:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
if (!values.send) {
  console.log('\nNothing was changed. Run again with --send to move the data.');
  process.exit(0);
}

// ---------------------------------------------------------------------------- write
await connectDb();
let failed = false;
try {
  if (getMeta('migrated_at')) throw new Error(`Already migrated on ${getMeta('migrated_at')}. Repeating it would overwrite newer data.`);
  if (hubStatus().status !== 'ok') throw new Error('The Data-Hub is not available.');
  for (const [model, docs] of moves) for (const d of docs) registry.get(model).store(d);
  await syncNow();

  // -------------------------------------------------------------------------- compare everything
  const client = createDataHubClient(env.DATAHUB_URL);
  const people = (moves.get('User') ?? []).map((u) => ({ id: u._id, name: u.name }));
  const checks = [];
  const compare = (target, expected, actual) => {
    const byId = new Map(actual.map((d) => [d.id ?? d._id, d]));
    const different = expected.filter((d) => !isDeepStrictEqual(byId.get(d.id ?? d._id), d)).length;
    checks.push({ target, source: expected.length, stored: actual.length, different, result: different || expected.length !== actual.length ? 'DIFFERENT' : 'ok' });
  };
  const own = ({ _id, _created_at, _updated_at, ...d }) => d;
  compare('Data-Hub people', people, (await client.find('people')).map(own));
  for (const store of registry.values()) {
    if (!store.hubCollection) continue;
    compare(`Data-Hub ${store.hubCollection}`, (moves.get(store.name) ?? []).map(store.toHub), (await client.find(store.hubCollection)).map(own));
  }
  // Local data: reopen the file so that it is read from disk.
  await disconnectDb();
  await connectDb();
  for (const store of registry.values()) {
    if (store.hubCollection) continue;
    const stored = [...store.docs.values()].map((d) => {
      const lazy = Object.fromEntries(store.lazy.map((f) => [f, readLazy(store, d._id, f)]).filter(([, v]) => v !== undefined));
      return { ...d, ...lazy };
    });
    if (stored.length || moves.has(store.name)) compare(`local ${store.name}`, moves.get(store.name) ?? [], stored);
  }
  console.log('\nComparison, document by document and field by field:');
  console.table(checks);
  const status = hubStatus();
  failed = checks.some((c) => c.result !== 'ok') || status.pending > 0 || status.rejected > 0;
  if (failed) console.error('There are differences. Do NOT delete the MongoDB database.', status);
  else {
    setMeta('migrated_at', new Date().toISOString());
    console.log('Everything matches. The MongoDB database was not modified.');
  }
} catch (err) {
  failed = true;
  console.error(err.message);
} finally {
  await disconnectDb();
}
process.exit(failed ? 1 : 0);
