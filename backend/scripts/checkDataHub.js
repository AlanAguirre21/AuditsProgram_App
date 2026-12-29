/**
 * Checks the connection with the real Data-Hub (DATAHUB_URL).
 *
 *   npm run check:datahub              → only reads: connection, collections, keys, documents, speed
 *   npm run check:datahub -- --write   → also creates ONE marked record per collection through the
 *                                        app's own models, changes it, reads it back and deletes it
 *
 * It uses a temporary local file, never backend/storage: the app can keep running.
 * With --write, a running app shows the test records until they are deleted (a few seconds).
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'audits-check-'));
Object.assign(process.env, { LOCAL_STORAGE_PATH: dir, LOCAL_DB_PATH: path.join(dir, 'app.db'), LOG_LEVEL: 'fatal', NOTIFICATIONS_DRY_RUN: 'true' });

const { env } = await import('../src/config/env.js');
const { connectDb, disconnectDb, hubStatus } = await import('../src/config/db.js');
const { registry, syncNow } = await import('../src/data/runtime.js');
const { createDataHubClient } = await import('../src/data/dataHub.js');

const WRITE = process.argv.includes('--write');
const MARK = 'PRUEBA AUTOMATICA (se borra sola)';
const client = createDataHubClient(env.DATAHUB_URL);
const shared = [...registry.values()].filter((s) => s.hubCollection);
const collections = ['people', ...shared.map((s) => s.hubCollection)];
let failures = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failures += 1;
  console.log(`${ok ? '  ok  ' : ' FAIL '} ${name}${detail ? ` — ${detail}` : ''}`);
};
const counts = async () => Object.fromEntries(await Promise.all(collections.map(async (c) => [c, await client.count(c)])));

async function readChecks() {
  const base = new URL(env.DATAHUB_URL);
  const health = await (await fetch(new URL('/api/health', base), { signal: AbortSignal.timeout(15_000) })).json();
  check('Data-Hub answers and MongoDB is ready', health.status === 'ok' && health.mongo?.ready !== false, JSON.stringify(health).slice(0, 160));

  const [category, slug] = base.pathname.split('/').filter(Boolean).slice(-2);
  const info = await (await fetch(new URL(`/api/categories/${category}/apps/${slug}`, base), { signal: AbortSignal.timeout(15_000) })).json();
  for (const c of collections) {
    const table = info.tables?.find((x) => x.slug === c);
    check(`collection ${c}`, table?.db_type === 'mongodb' && JSON.stringify(table.key_fields) === '["id"]', table ? `${table.db_type}, key ${JSON.stringify(table.key_fields)}` : 'missing');
  }
  for (const c of collections) {
    const docs = await client.find(c);
    const store = shared.find((s) => s.hubCollection === c);
    const bad = store ? docs.filter((d) => store.fromHub(d).errors.length) : docs.filter((d) => Object.keys(d).some((k) => !k.startsWith('_') && !['id', 'name'].includes(k)));
    const repeated = docs.length - new Set(docs.map((d) => d.id)).size;
    check(`${c}: ${docs.length} documents readable, none repeated`, !bad.length && !repeated && docs.length === (await client.count(c)), bad.length || repeated ? `${bad.length} unusable, ${repeated} repeated` : '');
  }
  const times = [];
  for (let i = 0; i < 40; i += 1) {
    const t = performance.now();
    await client.count(collections[i % collections.length]);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  check('speed of 40 queries', times.at(-1) < 5_000, `median ${times[20].toFixed(0)} ms, slowest ${times.at(-1).toFixed(0)} ms`);
}

async function appChecks() {
  await connectDb({ refreshMs: 3_600_000 });
  const s = hubStatus();
  check('the app loads its data from the Data-Hub', s.status === 'ok' && s.ready, JSON.stringify(s));
  for (const store of shared) check(`${store.name}: loaded ${store.docs.size}`, store.docs.size === (await client.count(store.hubCollection)));
}

async function writeChecks() {
  const model = async (file, name) => (await import(`../src/models/${file}.model.js`))[name];
  const created = []; // [collection, id]
  try {
    const make = async (Model, data) => {
      const doc = new Model(data);
      created.push([Model.store.hubCollection ?? Model.store.publish.collection, doc._id]);
      return doc.save();
    };
    const user = await make(await model('user', 'User'), { name: MARK, email: 'prueba@example.invalid' });
    const group = await make(await model('group', 'Group'), { name: `${MARK} ñ á 😀`, memberIds: [user._id], escalationContactId: user._id });
    const def = await make(await model('auditDefinition', 'AuditDefinition'), { code: 9999, year: 2100, category: 'CSR', name: MARK, standard: MARK, requiredBy: [MARK], ownerGroupId: group._id, defaultOwnerUserId: user._id, executor: { type: 'INTERNAL', name: MARK }, active: false });
    const occ = await make(await model('occurrence', 'Occurrence'), { definitionId: def._id, year: 2100, dueDate: '2100-12-31', originalDueDate: '2100-12-31', status: 'CANCELADA', ownerUserId: user._id, ownerGroupId: group._id });
    await make(await model('calendar', 'NonWorkingDay'), { date: '2100-12-31', description: MARK, year: 2100 });
    await make(await model('evidence', 'Evidence'), { occurrenceId: occ._id, originalName: MARK, mimeType: 'application/pdf', size: 1, uploadedBy: user._id });
    await make(await model('changeLog', 'ChangeLog'), { entity: 'Group', entityId: group._id, action: 'CREATE', reason: MARK, after: { a: [1, { b: null }] }, system: true });

    const same = async (label) => {
      await syncNow();
      for (const [c, id] of created) {
        const found = await client.find(c, { id });
        const store = shared.find((s) => s.hubCollection === c);
        const sent = store ? store.toHub(store.docs.get(id)) : { id, name: MARK };
        const got = found[0] && Object.fromEntries(Object.keys(sent).map((k) => [k, found[0][k]]));
        check(`${label}: ${c}`, found.length === 1 && JSON.stringify(got) === JSON.stringify(sent), found.length === 1 ? '' : `${found.length} documents`);
      }
    };
    await same('created and read back');
    group.escalationContactId = undefined;
    group.description = 'cambiado';
    await group.save();
    await same('changed and read back');
    check('nothing left to send', hubStatus().pending === 0 && hubStatus().rejected === 0, JSON.stringify(hubStatus()));
  } finally {
    for (const [c, id] of created.reverse()) {
      await client.remove(c, id).catch((err) => console.error(`COULD NOT DELETE ${c} ${id}: ${err.message}`));
      check(`deleted: ${c}`, (await client.find(c, { id }).catch(() => [1])).length === 0, id);
    }
  }
}

try {
  console.log(`Data-Hub: ${env.DATAHUB_URL} (${WRITE ? 'read + write' : 'read only'})`);
  const before = await counts();
  await readChecks();
  await appChecks();
  if (WRITE) await writeChecks();
  const after = await counts();
  check('same number of documents as before', JSON.stringify(before) === JSON.stringify(after), JSON.stringify(after));
} catch (err) {
  check('unexpected error', false, err.message);
} finally {
  await disconnectDb();
  await fs.rm(dir, { recursive: true, force: true });
}
console.log(failures ? `\n${failures} check(s) failed.` : '\nAll checks passed.');
process.exit(failures ? 1 : 0);
