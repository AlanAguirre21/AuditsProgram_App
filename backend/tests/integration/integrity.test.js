/**
 * Data integrity: whatever happens (outages, lost answers, rejected operations, edits on both
 * sides, restarts, a killed process), the app and the Data-Hub end up with the same data.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { connectDb, disconnectDb, hubStatus, withTransaction } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { DuplicateKeyError, VersionError } from '../../src/data/errors.js';
import { openLocalStore } from '../../src/data/localStore.js';
import { registry, syncNow } from '../../src/data/runtime.js';
import { ChangeLog } from '../../src/models/changeLog.model.js';
import { Evidence, EvidenceFile } from '../../src/models/evidence.model.js';
import { Group } from '../../src/models/group.model.js';
import { Occurrence } from '../../src/models/occurrence.model.js';
import { User } from '../../src/models/user.model.js';
import * as audits from '../../src/services/audits.service.js';
import * as calendar from '../../src/services/calendar.service.js';
import * as evidence from '../../src/services/evidence.service.js';
import { flushNotifications } from '../../src/services/notifications.service.js';
import * as occurrences from '../../src/services/occurrences.service.js';
import { AppError } from '../../src/utils/AppError.js';
import { todayKey, yearOf } from '../../src/utils/dates.js';
import { startFakeDataHub } from '../helpers/fakeDataHub.js';

let hub;
let dir;
let file;
const year = yearOf(todayKey());
const open = () => connectDb({ file, hubUrl: hub.url, refreshMs: 3_600_000 });
const reopen = async () => {
  await disconnectDb({ waitMs: 200 });
  await open();
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'audits-int-'));
  file = path.join(dir, 'app.db');
  hub = await startFakeDataHub();
  await open();
});
afterEach(async () => {
  await flushNotifications();
  await disconnectDb({ waitMs: 200 });
  await hub.stop();
  await fs.rm(dir, { recursive: true, force: true });
});

afterAll(() => fs.rm(env.LOCAL_STORAGE_PATH, { recursive: true, force: true }));

const shared = () => [...registry.values()].filter((s) => s.hubCollection);
const withoutInternals = (d) => Object.fromEntries(Object.entries(d).filter(([k]) => !k.startsWith('_')));
const byId = (list) => Object.fromEntries(list.map((d) => [d.id, d]));

/** Every document is identical on both sides, and nothing is missing or left over. */
function expectSameData() {
  for (const s of shared()) {
    expect(byId(hub.docs(s.hubCollection).map(withoutInternals)), s.hubCollection).toEqual(byId([...s.docs.values()].map(s.toHub)));
  }
  expect(byId(hub.docs('people').map(withoutInternals))).toEqual(byId([...registry.get('User').docs.values()].map((u) => ({ id: u._id, name: u.name }))));
}

/** References point to something that exists, and every audit has its history. */
async function expectConsistent() {
  const [occs, files] = [await Occurrence.find().lean(), await Evidence.find().lean()];
  for (const o of occs) {
    for (const [model, id] of [['AuditDefinition', o.definitionId], ['User', o.ownerUserId], ['Group', o.ownerGroupId]]) expect(registry.get(model).docs.has(id), `${model} ${id}`).toBe(true);
    expect([...o.evidenceIds].sort()).toEqual(files.filter((f) => f.occurrenceId === o._id && !f.deleted).map((f) => f._id).sort());
    const log = await ChangeLog.find({ entityId: o._id }).sort({ at: 1 }).lean();
    expect(log[0].action).toBe('CREATE');
    const last = log.filter((l) => l.after?.status).at(-1);
    expect(last.after.status).toBe(o.status);
    expect(o.status === 'EN_VALIDACION' ? Boolean(o.completion) : true).toBe(true);
  }
  for (const f of files) expect(await EvidenceFile.exists({ _id: f._id })).toBeTruthy();
}

/** Repeatable pseudo-random numbers. */
function random(seed) {
  let s = seed;
  const next = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  return { next, pick: (list) => list[Math.floor(next() * list.length)] };
}

describe('random operations', () => {
  it.each([11, 22, 33, 44])('app and Data-Hub stay equal (seed %i)', async (seed) => {
    const r = random(seed);
    const people = [];
    for (const [name, roles] of [['Ana', ['ADMIN']], ['Beto', ['ADMIN']], ['Caro', ['OWNER']]]) people.push((await User.create({ name, email: `${name}@zf.com`.toLowerCase(), roles })).toObject());
    const group = await Group.create({ name: 'Equipo', memberIds: people.map((p) => p._id) });
    const REASON = 'Motivo de la prueba automática';
    const pdf = () => [{ originalname: 'á.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('abc') }];
    const anyOcc = () => r.pick([...registry.get('Occurrence').docs.keys()]);
    const date = () => `${year}-${String(1 + Math.floor(r.next() * 12)).padStart(2, '0')}-${String(1 + Math.floor(r.next() * 28)).padStart(2, '0')}`;
    let done = 0;
    let refused = 0;

    const operations = {
      create: (u) => audits.create({ code: 1 + Math.floor(r.next() * 40), year, category: 'CSR', name: `Auditoría ${r.next()}`, standard: 'X', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: r.pick(people)._id, executor: { type: 'INTERNAL', name: 'E' }, requiresValidation: r.next() > 0.3, occurrences: [{ dueDate: date() }, { dueDate: date() }] }, u),
      upload: (u) => evidence.upload(anyOcc(), pdf(), u),
      removeFile: (u) => evidence.remove(r.pick([...registry.get('Evidence').docs.keys()]) ?? 'f'.repeat(24), u),
      complete: (u) => occurrences.complete(anyOcc(), { performedAt: todayKey(), findings: { major: 0, minor: 1, observations: 2 } }, u),
      validate: (u) => occurrences.validate(anyOcc(), u),
      reject: (u) => occurrences.reject(anyOcc(), { comment: REASON }, u),
      cancel: (u) => occurrences.cancel(anyOcc(), { reason: REASON }, u),
      reopen: (u) => occurrences.reopen(anyOcc(), { reason: REASON }, u),
      reschedule: (u) => occurrences.rescheduleDirect(anyOcc(), { newDate: date(), reason: REASON }, u),
      owner: (u) => occurrences.updateOwner(anyOcc(), { ownerUserId: r.pick(people)._id, reason: REASON }, u),
      holiday: (u) => calendar.create({ date: date(), description: 'Paro' }, u),
      removeHoliday: (u) => calendar.remove(r.pick([...registry.get('NonWorkingDay').docs.keys()]) ?? 'f'.repeat(24), u),
    };
    const run = async (name) => {
      try {
        await operations[name](r.pick(people));
        done += 1;
      } catch (err) {
        if (!(err instanceof AppError) && !(err instanceof VersionError) && !(err instanceof DuplicateKeyError)) throw err;
        refused += 1; // a business rule said no: nothing may have changed
      }
    };

    for (let i = 0; i < 5; i += 1) await run('create');
    for (let i = 0; i < 160; i += 1) {
      const p = r.next();
      if (p < 0.05) hub.state.down = !hub.state.down;
      else if (p < 0.09) hub.state.loseResponses = !hub.state.loseResponses;
      else if (p < 0.15) await syncNow();
      else if (p < 0.17 && !hub.state.down && !hub.state.loseResponses) {
        await syncNow();
        await reopen();
      } else if (p < 0.4) await Promise.all([run(r.pick(Object.keys(operations))), run(r.pick(Object.keys(operations)))]);
      else await run(r.pick(Object.keys(operations)));
    }
    await flushNotifications();
    Object.assign(hub.state, { down: false, loseResponses: false });
    await syncNow();
    await syncNow();

    expect(done).toBeGreaterThan(40);
    expect(refused).toBeGreaterThan(10);
    expect(hubStatus()).toMatchObject({ status: 'ok', pending: 0, rejected: 0 });
    expectSameData();
    await expectConsistent();

    const before = Object.fromEntries([...registry.values()].map((s) => [s.name, [...s.docs.values()].sort((a, b) => (a._id < b._id ? -1 : 1))]));
    await reopen();
    for (const s of registry.values()) expect([...s.docs.values()].sort((a, b) => (a._id < b._id ? -1 : 1)), s.name).toEqual(before[s.name]);
  });
});

describe('connection problems', () => {
  it('sends again when the answer was lost, without duplicating', async () => {
    hub.state.loseResponses = true;
    const g = await Group.create({ name: 'Uno' });
    await syncNow();
    expect(hub.docs('groups')).toHaveLength(1); // it did arrive…
    expect(hubStatus()).toMatchObject({ status: 'down', pending: 1 }); // …but the app cannot know
    g.name = 'Dos';
    await g.save();
    hub.state.loseResponses = false;
    await syncNow();
    expect(hub.docs('groups').map((d) => d.name)).toEqual(['Dos']);
    expect(hubStatus().pending).toBe(0);
  });

  it('keeps the order: created and deleted while offline leaves nothing behind', async () => {
    hub.state.down = true;
    const g = await Group.create({ name: 'Fugaz' });
    await g.deleteOne();
    hub.state.down = false;
    await syncNow();
    expect(hub.docs('groups')).toHaveLength(0);
    expect(await Group.countDocuments()).toBe(0);
  });

  it('a change made here wins over an older one made in the Data-Hub at the same time', async () => {
    const g = await Group.create({ name: 'Original' });
    await syncNow();
    hub.state.down = true;
    g.name = 'Cambiado en la app';
    await g.save();
    hub.edit('groups', { id: g._id, name: 'Cambiado en el Data-Hub' });
    hub.state.down = false;
    await syncNow();
    expect((await Group.findById(g._id)).name).toBe('Cambiado en la app');
    expect(hub.get('groups', g._id).name).toBe('Cambiado en la app');
  });

  it('sends 1,500 changes made offline', async () => {
    hub.state.down = true;
    await withTransaction((session) => Group.insertMany(Array.from({ length: 1500 }, (_, i) => ({ name: `Grupo ${i}` })), { session }));
    await syncNow(); // fails: still down
    expect(hubStatus()).toMatchObject({ status: 'down', pending: 1500 });
    hub.state.down = false;
    await syncNow();
    expect(hub.docs('groups')).toHaveLength(1500);
    expectSameData();
  });
});

describe('concurrent requests', () => {
  it('only one of many identical audits is created', async () => {
    const ana = (await User.create({ name: 'Ana', email: 'ana@zf.com', roles: ['ADMIN'] })).toObject();
    const group = await Group.create({ name: 'Equipo', memberIds: [ana._id] });
    const body = { code: 7, year, category: 'CSR', name: 'Única', standard: 'X', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: ana._id, executor: { type: 'INTERNAL', name: 'E' }, occurrences: [{ dueDate: `${year}-06-30` }] };
    const results = await Promise.allSettled(Array.from({ length: 25 }, () => audits.create(body, ana)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(await Occurrence.countDocuments()).toBe(1);
    await syncNow();
    expectSameData();
  });
});

describe('local file', () => {
  it('a process killed in the middle of writing leaves complete changes only', async () => {
    const target = path.join(dir, 'crash.db');
    const script = fileURLToPath(new URL('../helpers/crashWriter.js', import.meta.url));
    for (let round = 0; round < 3; round += 1) {
      const child = spawn(process.execPath, [script, target], { stdio: ['ignore', 'pipe', 'inherit'] });
      await once(child.stdout, 'data');
      await new Promise((r) => setTimeout(r, 40 * round));
      child.kill('SIGKILL');
      await once(child, 'exit');
      const store = openLocalStore(target);
      const [doc] = store.load('pair');
      const [queued] = store.outbox();
      store.close();
      expect(doc.n).toBeGreaterThanOrEqual(20);
      expect(queued.doc.n).toBe(doc.n);
    }
  });
});
