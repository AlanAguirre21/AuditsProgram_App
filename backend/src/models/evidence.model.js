import { defineModel, t } from '../data/model.js';

/** What each evidence file is. Where it is stored is in EvidenceFile, only on this server. */
export const Evidence = defineModel('Evidence', {
  hub: 'evidence',
  timestamps: true,
  fields: {
    occurrenceId: t.id('Occurrence', { required: true }),
    originalName: t.string({ required: true }),
    mimeType: t.string({ required: true }),
    size: t.number({ required: true }),
    uploadedBy: t.id('User', { required: true }),
    deleted: t.boolean({ default: false }),
    deletedBy: t.id('User'),
    deletedAt: t.date(),
  },
});

/** Same _id as its Evidence. */
export const EvidenceFile = defineModel('EvidenceFile', {
  fields: {
    storageKey: t.string({ required: true }),
    sha256: t.string({ required: true }),
  },
});
