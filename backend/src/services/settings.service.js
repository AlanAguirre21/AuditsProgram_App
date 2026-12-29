import * as changelog from './changelog.service.js';
import { SETTINGS_ID, Settings } from '../models/settings.model.js';

/** changeLog.entityId must be an id; the single settings document uses this fixed id there. */
export const SETTINGS_ENTITY_ID = '000000000000000000000001';

export async function getSettings() {
  const doc = await Settings.findById(SETTINGS_ID).lean();
  if (doc) return doc;
  return (await Settings.create({ _id: SETTINGS_ID })).toObject();
}

const EDITABLE = [
  'plantQualityManagerId',
  'emailEnabled',
  'qualityChannelEnabled',
  'dailyJobTime',
  'digestDayOfWeek',
  'digestTime',
  'appBaseUrl',
  'lateCompletionCountsAsCompliant',
  'rescheduleAfterDueCountsAsLate',
];

export async function updateSettings(patch, user) {
  const current = await getSettings();
  const update = Object.fromEntries(Object.entries(patch).filter(([k]) => EDITABLE.includes(k)));
  const d = changelog.diff(current, update, Object.keys(update));
  if (!d.changed) return current;
  const updated = await Settings.findByIdAndUpdate(SETTINGS_ID, { $set: update }).lean();
  await changelog.record({ entity: 'Settings', entityId: SETTINGS_ENTITY_ID, action: 'UPDATE', before: d.before, after: d.after, user });
  return updated;
}
