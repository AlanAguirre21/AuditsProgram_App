/** Rules that only show up when the actions are called out of order. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Group } from '../../src/models/group.model.js';
import { Occurrence } from '../../src/models/occurrence.model.js';
import { User } from '../../src/models/user.model.js';
import * as audits from '../../src/services/audits.service.js';
import { flushNotifications } from '../../src/services/notifications.service.js';
import * as occurrences from '../../src/services/occurrences.service.js';
import { todayKey, yearOf } from '../../src/utils/dates.js';
import { startTestDb, stopTestDb } from '../helpers/testDb.js';

let ana;
let beto;
let group;
let code = 0;
beforeAll(async () => {
  await startTestDb();
  ana = (await User.create({ name: 'Ana', email: 'ana@zf.com', roles: ['ADMIN'] })).toObject();
  beto = (await User.create({ name: 'Beto', email: 'beto@zf.com', roles: ['ADMIN'] })).toObject();
  group = await Group.create({ name: 'Equipo', memberIds: [ana._id] });
});
afterAll(async () => {
  await flushNotifications();
  await stopTestDb();
});

const year = yearOf(todayKey());
async function scheduled() {
  code += 1;
  const def = await audits.create(
    { code, year, category: 'CSR', name: 'Auditoría', standard: 'X', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: ana._id, executor: { type: 'INTERNAL', name: 'E' }, evidenceRequired: false, occurrences: [{ dueDate: todayKey() }] },
    ana,
  );
  return def.occurrences[0]._id;
}
const findings = { major: 0, minor: 0, observations: 0 };

describe('validate', () => {
  it('is refused when nothing was registered', async () => {
    const id = await scheduled();
    await expect(occurrences.validate(id, beto)).rejects.toMatchObject({ status: 409 });
    expect((await Occurrence.findById(id)).status).toBe('PROGRAMADA');
  });

  it('is refused after a rejection until the audit is registered again', async () => {
    const id = await scheduled();
    await occurrences.complete(id, { performedAt: todayKey(), findings }, ana);
    await occurrences.reject(id, { comment: 'Falta la firma del gerente' }, beto);
    await expect(occurrences.validate(id, beto)).rejects.toMatchObject({ status: 409 });
    expect((await Occurrence.findById(id)).status).toBe('PROGRAMADA');
    await occurrences.complete(id, { performedAt: todayKey(), findings }, ana);
    expect((await occurrences.validate(id, beto)).status).toBe('REALIZADA');
  });
});
