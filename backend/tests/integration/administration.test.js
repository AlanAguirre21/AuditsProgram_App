/** Groups, editing audits and moving the work of one person to another, up to the Data-Hub. */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { syncNow } from '../../src/data/runtime.js';
import { ChangeLog } from '../../src/models/changeLog.model.js';
import { Occurrence } from '../../src/models/occurrence.model.js';
import { User } from '../../src/models/user.model.js';
import * as audits from '../../src/services/audits.service.js';
import * as groups from '../../src/services/groups.service.js';
import { flushNotifications } from '../../src/services/notifications.service.js';
import * as occurrences from '../../src/services/occurrences.service.js';
import * as users from '../../src/services/users.service.js';
import { todayKey, yearOf } from '../../src/utils/dates.js';
import { startTestDb, stopTestDb } from '../helpers/testDb.js';

const year = yearOf(todayKey());
const REASON = 'Cambio de responsable por vacaciones';
let hub;
let ana;
let beto;
let caro;
let group;
let n = 0;

beforeAll(async () => {
  hub = await startTestDb();
  const add = async (name, roles, extra) => (await User.create({ name, email: `${name}@zf.com`, roles, ...extra })).toObject();
  ana = await add('ana', ['ADMIN']);
  beto = await add('beto', ['OWNER']);
  caro = await add('caro', ['OWNER']);
  await add('inactivo', ['OWNER'], { active: false });
});
afterAll(async () => {
  await flushNotifications();
  await stopTestDb();
});
beforeEach(async () => {
  n += 1;
  group = await groups.create({ name: `Equipo ${n}`, leaderId: beto._id }, ana);
});

const audit = (owner = beto) =>
  audits.create(
    { code: 100 + n, year, category: 'CSR', name: `Auditoría ${n}`, standard: 'X', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: owner._id, executor: { type: 'INTERNAL', name: 'E' }, occurrences: [{ dueDate: `${year}-03-31` }, { dueDate: `${year}-09-30` }] },
    ana,
  );
const owners = async (def) => (await Occurrence.find({ definitionId: def._id }).sort({ dueDate: 1 }).lean()).map((o) => o.ownerUserId);

describe('groups', () => {
  it('the leader is always a member and cannot be removed', async () => {
    expect(group.memberIds).toEqual([beto._id]);
    await groups.addMembers(group._id, [caro._id, beto._id], ana);
    expect((await groups.getById(group._id)).memberIds.map((m) => m.name)).toEqual(['beto', 'caro']);
    await expect(groups.removeMember(group._id, beto._id, ana)).rejects.toMatchObject({ status: 409 });
    await groups.update(group._id, { leaderId: ana._id }, ana);
    await groups.removeMember(group._id, beto._id, ana);
    await syncNow();
    expect(hub.get('groups', group._id)).toMatchObject({ leader_id: ana._id, member_ids: [caro._id, ana._id] });
    await expect(groups.removeMember(group._id, beto._id, ana)).rejects.toMatchObject({ status: 404 });
  });

  it('refuses repeated names (ignoring accents and capitals) and unknown people', async () => {
    await groups.create({ name: 'Medición' }, ana);
    await expect(groups.create({ name: ' MEDICION ' }, ana)).rejects.toMatchObject({ status: 409 });
    await expect(groups.update(group._id, { name: 'medicion' }, ana)).rejects.toMatchObject({ status: 409 });
    await expect(groups.create({ name: 'Otro', memberIds: ['a'.repeat(24)] }, ana)).rejects.toMatchObject({ status: 400 });
    expect(await groups.list({ q: 'medici' })).toHaveLength(1);
  });

  it('cannot be closed while it has active audits', async () => {
    const def = await audit();
    await expect(groups.remove(group._id, ana)).rejects.toMatchObject({ status: 409 });
    await expect(groups.update(group._id, { active: false }, ana)).rejects.toMatchObject({ status: 409 });
    await expect(audits.remove(def._id, ana)).rejects.toMatchObject({ status: 409 }); // open dates
    for (const o of def.occurrences) await occurrences.cancel(o._id, { reason: REASON }, ana);
    await audits.remove(def._id, ana);
    await groups.remove(group._id, ana);
    await syncNow();
    expect(hub.get('groups', group._id).active).toBe(false);
    expect(hub.get('audit_definitions', def._id).active).toBe(false);
  });
});

describe('changing who is responsible', () => {
  it('editing an audit moves its open dates only when asked, never the closed ones', async () => {
    const def = await audit();
    await occurrences.cancel(def.occurrences[0]._id, { reason: REASON }, ana);
    await audits.update(def._id, { defaultOwnerUserId: caro._id, propagateOwner: false }, ana);
    expect(await owners(def)).toEqual([beto._id, beto._id]);
    await audits.update(def._id, { defaultOwnerUserId: ana._id, propagateOwner: true }, ana);
    expect(await owners(def)).toEqual([beto._id, ana._id]);
    await syncNow();
    expect(hub.get('audit_definitions', def._id).default_owner_id).toBe(ana._id);
    expect(hub.get('audit_occurrences', def.occurrences[1]._id).owner_id).toBe(ana._id);
  });

  it('moves all the open work of a person, who can then be deactivated', async () => {
    const def = await audit(caro);
    await expect(users.update(caro._id, { active: false }, ana)).rejects.toMatchObject({ status: 409 });
    await expect(users.reassign(caro._id, { toUserId: caro._id, reason: REASON }, ana)).rejects.toMatchObject({ status: 400 });
    const off = await User.findOne({ email: 'inactivo@zf.com' });
    await expect(users.reassign(caro._id, { toUserId: off._id, reason: REASON }, ana)).rejects.toMatchObject({ status: 400 });

    expect(await users.reassign(caro._id, { toUserId: beto._id, reason: REASON }, ana)).toEqual({ reassigned: 2, definitions: 1 });
    expect(await owners(def)).toEqual([beto._id, beto._id]);
    expect(await ChangeLog.countDocuments({ action: 'REASSIGN', entityId: def.occurrences[0]._id, reason: REASON })).toBe(1);
    expect((await users.update(caro._id, { active: false }, ana)).active).toBe(false);
  });

  it('refuses a number already used in the same year', async () => {
    const def = await audit();
    n += 1;
    const other = await audit();
    await expect(audits.update(other._id, { code: def.code }, ana)).rejects.toMatchObject({ status: 409 });
  });
});
