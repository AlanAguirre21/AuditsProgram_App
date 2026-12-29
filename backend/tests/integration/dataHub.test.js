/**
 * Storage split and Data-Hub synchronisation: what is sent, what never leaves this server, and
 * what happens when the Data-Hub is down, edited by someone else, or refuses a document.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { connectDb, disconnectDb, hubStatus, withTransaction } from '../../src/config/db.js';
import { VersionError } from '../../src/data/errors.js';
import { syncNow } from '../../src/data/runtime.js';
import { AuditDefinition } from '../../src/models/auditDefinition.model.js';
import { NonWorkingDay } from '../../src/models/calendar.model.js';
import { ChangeLog, PrivateChangeLog } from '../../src/models/changeLog.model.js';
import { EvidenceFile } from '../../src/models/evidence.model.js';
import { Group } from '../../src/models/group.model.js';
import { Occurrence } from '../../src/models/occurrence.model.js';
import { Settings } from '../../src/models/settings.model.js';
import { User } from '../../src/models/user.model.js';
import * as audits from '../../src/services/audits.service.js';
import * as calendar from '../../src/services/calendar.service.js';
import * as changelog from '../../src/services/changelog.service.js';
import * as evidence from '../../src/services/evidence.service.js';
import { flushNotifications } from '../../src/services/notifications.service.js';
import * as occurrences from '../../src/services/occurrences.service.js';
import { getSettings, updateSettings } from '../../src/services/settings.service.js';
import * as users from '../../src/services/users.service.js';
import { parseDateKey, todayKey, yearOf } from '../../src/utils/dates.js';
import { startFakeDataHub } from '../helpers/fakeDataHub.js';

let hub;
let dir;
let file;
const HOUR = 3_600_000; // no automatic refresh during a test
const open = () => connectDb({ file, hubUrl: hub.url, refreshMs: HOUR });
const reopen = async () => {
  await disconnectDb({ waitMs: 200 });
  await open();
};

beforeEach(async () => {
  dir = await fs.mkdtemp(path.join(os.tmpdir(), 'audits-db-'));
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

const year = yearOf(todayKey());
async function program() {
  const admin = (await User.create({ name: 'Ana Admin', email: 'ana@zf.com', roles: ['ADMIN'], passwordHash: 'HASH-SECRETO', department: 'Calidad' })).toObject();
  const group = await Group.create({ name: 'Equipo', memberIds: [admin._id], leaderId: admin._id });
  const def = await audits.create(
    { code: 1, year, category: 'CSR', name: 'Welding', standard: 'CQI-15', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: admin._id, executor: { type: 'INTERNAL', name: 'Equipo' }, occurrences: [{ dueDate: `${year}-06-30` }] },
    admin,
  );
  return { admin, group, def, occ: def.occurrences[0] };
}

describe('what goes to the Data-Hub', () => {
  it('uses the agreed names and formats, and returns the same data when loaded again', async () => {
    const { admin, group, def, occ } = await program();
    await evidence.upload(occ._id, [{ originalname: 'a.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('abc') }], admin);
    await occurrences.complete(occ._id, { performedAt: todayKey() < `${year}-06-30` ? todayKey() : `${year}-06-20`, findings: { major: 0, minor: 1, observations: 0 } }, admin);
    await syncNow();

    expect(hub.get('people', admin._id)).toMatchObject({ id: admin._id, name: 'Ana Admin' });
    expect(hub.get('audit_definitions', def._id)).toMatchObject({ code: 1, required_by: ['GM'], owner_group_id: group._id, default_owner_id: admin._id, notes: null, active: true });
    const sent = hub.get('audit_occurrences', occ._id);
    expect(sent).toMatchObject({ definition_id: def._id, due_date: `${year}-06-30`, owner_id: admin._id, status: 'EN_VALIDACION', version: 1, closure: null });
    expect(sent.completion.performed_at).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(sent.completion.submitted_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);

    const before = await Occurrence.findById(occ._id).lean();
    await reopen();
    expect(await Occurrence.findById(occ._id).lean()).toEqual(before);
    expect(hubStatus()).toMatchObject({ status: 'ok', pending: 0, rejected: 0 });
  });

  it('never sends emails, roles, passwords, settings or file paths', async () => {
    const { admin, occ } = await program();
    await users.create({ name: 'Beto', email: 'beto@zf.com', password: 'Clave-2026-ok', roles: ['OWNER'] }, admin);
    await updateSettings({ emailEnabled: true, appBaseUrl: 'https://privado.test' }, admin);
    const [ev] = await evidence.upload(occ._id, [{ originalname: 'a.pdf', mimetype: 'application/pdf', size: 3, buffer: Buffer.from('abc') }], admin);
    await syncNow();

    const { storageKey, sha256 } = await EvidenceFile.findById(ev._id).lean();
    const traffic = hub.state.requests.map((r) => r.raw).join('\n');
    expect(traffic).toContain('Ana Admin');
    for (const secret of ['@zf.com', 'HASH-SECRETO', '"roles"', 'ADMIN', '$2', 'Clave-2026', 'privado.test', storageKey, sha256]) expect(traffic).not.toContain(secret);
    expect(hub.docs('people').every((p) => Object.keys(p).filter((k) => !k.startsWith('_')).sort().join() === 'id,name')).toBe(true);
  });

  it('keeps the history of accounts and settings here and shows one single change log', async () => {
    const { admin } = await program();
    await users.create({ name: 'Beto', email: 'beto@zf.com', password: 'Clave-2026-ok' }, admin);
    expect(await PrivateChangeLog.countDocuments()).toBe(1);
    const shared = await ChangeLog.countDocuments();
    const all = await changelog.list({ limit: 100 });
    expect(all.meta.total).toBe(shared + 1);
    expect(all.items.map((i) => i.entity)).toEqual(expect.arrayContaining(['User', 'AuditDefinition', 'AuditOccurrence']));
    expect((await changelog.list({ entity: 'User' })).meta.total).toBe(1);
    const p1 = await changelog.list({ limit: 2, page: 1 });
    const p2 = await changelog.list({ limit: 2, page: 2 });
    expect([...p1.items, ...p2.items].map((i) => i._id)).toEqual(all.items.slice(0, 4).map((i) => i._id));
    await expect(ChangeLog.updateOne({}, { $set: { reason: 'x' } })).rejects.toThrow(/append-only/);
  });

  it('clears a field that was emptied and deletes what was deleted', async () => {
    const { group, admin } = await program();
    const g = await Group.findById(group._id);
    g.escalationContactId = admin._id;
    await g.save();
    await syncNow();
    expect(hub.get('groups', group._id).escalation_contact_id).toBe(admin._id);
    g.escalationContactId = undefined;
    await g.save();
    const day = await calendar.create({ date: `${year}-12-25`, description: 'Navidad' }, admin);
    await syncNow();
    expect(hub.get('groups', group._id).escalation_contact_id).toBeNull();
    expect(hub.get('non_working_days', day._id).date).toBe(`${year}-12-25`);
    await calendar.remove(day._id, admin);
    await syncNow();
    expect(hub.docs('non_working_days')).toHaveLength(0);
  });
});

describe('Data-Hub down', () => {
  it('keeps working, survives a restart and sends everything afterwards', async () => {
    const { admin, occ } = await program();
    await syncNow();
    hub.state.down = true;
    await calendar.create({ date: `${year}-05-01`, description: 'Día del Trabajo' }, admin);
    await occurrences.cancel(occ._id, { reason: 'Prueba sin conexión' }, admin);
    await syncNow();
    expect(hubStatus()).toMatchObject({ status: 'down', ready: true });
    expect(hubStatus().pending).toBeGreaterThanOrEqual(4);
    expect((await Occurrence.findById(occ._id)).status).toBe('CANCELADA');

    await reopen(); // still down: audits unavailable, accounts available
    await expect(Occurrence.find().exec()).rejects.toMatchObject({ status: 503, code: 'DATA_HUB_UNAVAILABLE' });
    expect(await User.countDocuments()).toBe(1);
    const health = await request(createApp()).get('/api/v1/health');
    expect(health.status).toBe(503);
    expect(health.body.dataHub.status).toBe('down');

    hub.state.down = false;
    await syncNow();
    await syncNow();
    expect((await Occurrence.findById(occ._id)).status).toBe('CANCELADA');
    expect(hub.get('audit_occurrences', occ._id).status).toBe('CANCELADA');
    expect(hub.docs('non_working_days')).toHaveLength(1);
    expect(hubStatus()).toMatchObject({ status: 'ok', pending: 0 });
  });

  it('isolates a rejected document, keeps it and still sends the others', async () => {
    await program();
    await syncNow();
    hub.state.reject = (d) => d.name === 'Malo';
    await Group.insertMany([{ name: 'Bueno 1' }, { name: 'Malo' }, { name: 'Bueno 2' }]);
    await syncNow();
    expect(hub.docs('groups').map((g) => g.name).sort()).toEqual(['Bueno 1', 'Bueno 2', 'Equipo']);
    expect(hubStatus()).toMatchObject({ pending: 0, rejected: 1 });
    expect(await Group.exists({ name: 'Malo' })).toBeTruthy();
    hub.state.reject = null;
    await reopen();
    await syncNow();
    expect(hub.docs('groups')).toHaveLength(4);
    expect(hubStatus().rejected).toBe(0);
  });
});

describe('changes made directly in the Data-Hub', () => {
  it('shows valid edits, additions and deletions, and ignores unusable documents', async () => {
    const { occ, group } = await program();
    await syncNow();
    hub.edit('groups', { id: group._id, name: 'Equipo renombrado' });
    hub.edit('non_working_days', { id: 'a'.repeat(24), date: `${year}-09-16`, description: 'Independencia', year });
    hub.edit('audit_occurrences', { id: occ._id, status: 'INVENTADO' });
    hub.edit('groups', { id: 'not-an-id', name: 'x' });
    await syncNow();
    expect((await Group.findById(group._id)).name).toBe('Equipo renombrado');
    expect(await Group.countDocuments()).toBe(1);
    expect((await NonWorkingDay.findOne()).date).toEqual(parseDateKey(`${year}-09-16`));
    expect((await Occurrence.findById(occ._id)).status).toBe('PROGRAMADA');
    hub.erase('non_working_days', 'a'.repeat(24));
    await syncNow();
    expect(await NonWorkingDay.countDocuments()).toBe(0);
  });

  it('does not give roles to anyone: people is write-only for the app', async () => {
    const { admin } = await program();
    await syncNow();
    hub.edit('people', { id: admin._id, name: 'Intruso', roles: ['ADMIN'] });
    await syncNow();
    expect((await User.findById(admin._id)).name).toBe('Ana Admin');
  });
});

describe('integrity', () => {
  it('undoes every change of a failed transaction and sends nothing', async () => {
    const { occ } = await program();
    await syncNow();
    hub.state.requests.length = 0;
    await expect(
      withTransaction(async (session) => {
        await Occurrence.updateOne({ _id: occ._id }, { $set: { status: 'CANCELADA' } }, { session });
        await Group.create({ name: 'Temporal' }, { session });
        throw new Error('falla');
      }),
    ).rejects.toThrow('falla');
    expect((await Occurrence.findById(occ._id)).status).toBe('PROGRAMADA');
    expect(await Group.exists({ name: 'Temporal' })).toBeNull();
    await new Promise((r) => setTimeout(r, 30));
    expect(hub.state.requests).toHaveLength(0);
  });

  it('rejects a stale copy, but not independent changes to other fields', async () => {
    const { occ, admin } = await program();
    const [a, b] = await Promise.all([Occurrence.findById(occ._id), Occurrence.findById(occ._id)]);
    a.lastEscalationLevel = 1;
    await a.save();
    b.status = 'CANCELADA';
    await expect(b.save()).rejects.toBeInstanceOf(VersionError);

    const results = await Promise.allSettled([occurrences.cancel(occ._id, { reason: 'uno' }, admin), occurrences.cancel(occ._id, { reason: 'dos' }, admin)]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);

    const [u1, u2] = await Promise.all([User.findById(admin._id), User.findById(admin._id)]);
    u1.department = 'Logística';
    u2.jobTitle = 'Ingeniera';
    await u1.save();
    await u2.save();
    expect(await User.findById(admin._id).select('+passwordHash').lean()).toMatchObject({ department: 'Logística', jobTitle: 'Ingeniera', passwordHash: 'HASH-SECRETO' });
  });

  it('enforces unique keys and hides private fields', async () => {
    const { admin } = await program();
    await expect(User.create({ name: 'Otra', email: 'ANA@zf.com' })).rejects.toThrow(/Duplicate/);
    await expect(AuditDefinition.create({ code: 2 })).rejects.toThrow(/validation failed/);
    expect((await User.findById(admin._id).lean()).passwordHash).toBeUndefined();
    await getSettings();
    expect(await Settings.countDocuments()).toBe(1);
  });

  it('refuses a second process on the same file', async () => {
    const { openLocalStore } = await import('../../src/data/localStore.js');
    expect(() => openLocalStore(file)).toThrow(/in use by another copy/);
  });
});
