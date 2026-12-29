import { defineModel, t } from '../data/model.js';

export const SETTINGS_ID = 'global';

/** Only on this server: anyone who could edit it would control the links sent in Teams messages. */
export const Settings = defineModel('Settings', {
  stringId: true,
  timestamps: true,
  fields: {
    plantQualityManagerId: t.id('User'),
    /** Global switch for the optional email copy (sent by the Teams workflow's Outlook step). */
    emailEnabled: t.boolean({ default: false }),
    /** Post N2/N3 escalations and the weekly digest as cards in the Quality Teams channel. */
    qualityChannelEnabled: t.boolean({ default: true }),
    dailyJobTime: t.string({ default: '07:00' }),
    digestDayOfWeek: t.number({ default: 1, min: 0, max: 6 }),
    digestTime: t.string({ default: '08:00' }),
    appBaseUrl: t.string(),
    lateCompletionCountsAsCompliant: t.boolean({ default: false }),
    rescheduleAfterDueCountsAsLate: t.boolean({ default: true }),
  },
});
