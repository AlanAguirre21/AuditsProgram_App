import { defineModel, t } from '../data/model.js';

/** One-time codes delivered through the Teams workflow (login 2FA and password reset). */
export const TwoFactorChallenge = defineModel('TwoFactorChallenge', {
  timestamps: true,
  // Removed one hour after expiring.
  ttl: { field: 'expiresAt', seconds: 3600 },
  fields: {
    userId: t.id('User', { required: true }),
    purpose: t.string({ enum: ['LOGIN', 'PASSWORD_RESET'], required: true }),
    codeHash: t.string({ required: true }),
    attempts: t.number({ default: 0 }),
    sentAt: t.date({ required: true }),
    expiresAt: t.date({ required: true }),
    consumedAt: t.date(),
    ip: t.string(),
  },
});
