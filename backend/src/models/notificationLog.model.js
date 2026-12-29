import { CHANNELS, NOTIFICATION_TYPES } from '../constants/notifications.js';
import { defineModel, t } from '../data/model.js';

export const MAX_ATTEMPTS = 3;

/** Only on this server: it holds email addresses and complete messages. */
export const NotificationLog = defineModel('NotificationLog', {
  timestamps: true,
  // Idempotency: the same notification can't be logged (and therefore sent) twice.
  unique: [{ fields: ['occurrenceId', 'type', 'level', 'channel', 'recipientAddress', 'dateKey'] }],
  fields: {
    occurrenceId: t.id('Occurrence', { default: null }),
    type: t.string({ enum: NOTIFICATION_TYPES, required: true }),
    level: t.number({ default: 0 }),
    channel: t.string({ enum: CHANNELS, required: true }),
    recipientId: t.id('User', { default: null }),
    recipientAddress: t.string({ required: true }),
    /** YYYY-MM-DD (Mexico City) for scheduled sends; event timestamp for event sends. */
    dateKey: t.string({ required: true }),
    status: t.string({ enum: ['PENDING', 'SENT', 'FAILED'], default: 'PENDING' }),
    attempts: t.number({ default: 0 }),
    error: t.string(),
    sentAt: t.date(),
    dryRun: t.boolean({ default: false }),
    /** Email copy requested in the same workflow call. */
    emailCopy: t.boolean({ default: false }),
    subject: t.string(),
    /** Exact workflow payload, kept for retries. */
    payload: t.mixed({ select: false, lazy: true }),
  },
});
