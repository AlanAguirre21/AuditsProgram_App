import { defineModel, t } from '../data/model.js';

export const Import = defineModel('Import', {
  timestamps: true,
  /** Previews are deleted after 24 h. `expiresAt` is cleared once confirmed. */
  ttl: { field: 'expiresAt', seconds: 0 },
  fields: {
    fileName: t.string({ required: true }),
    uploadedBy: t.id('User', { required: true }),
    year: t.number({ required: true }),
    status: t.string({ enum: ['PREVIEW', 'CONFIRMED', 'DISCARDED'], default: 'PREVIEW' }),
    /** { definitions, changeHistory, fileCounts, detectedYear } — see imports.service. */
    parsed: t.mixed({ required: true }),
    confirmedAt: t.date(),
    expiresAt: t.date(),
  },
});
