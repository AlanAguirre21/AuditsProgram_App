import { defineModel, t } from '../data/model.js';

export const OTTO_RESULTS = ['no_match', 'none_of_suggestions', 'wrong_answer'];

/** Seconds a question is kept before it is deleted (180 days). */
export const OTTO_TTL_SECONDS = 180 * 24 * 3600;

/**
 * Questions OTTO (the help robot) could not answer. Anonymous on purpose: the user is never
 * stored. Admins review them to decide which FAQs are missing.
 */
export const OttoQuestion = defineModel('OttoQuestion', {
  ttl: { field: 'createdAt', seconds: OTTO_TTL_SECONDS },
  fields: {
    text: t.string({ required: true, maxlength: 200 }),
    result: t.string({ enum: OTTO_RESULTS, required: true }),
    route: t.string({ maxlength: 120, default: '' }),
    suggestions: t.array(t.string(), { default: [] }),
    lang: t.string({ enum: ['es', 'en'], default: 'es' }),
    reviewed: t.boolean({ default: false }),
    reviewedAt: t.date({ default: null }),
    reviewedBy: t.id('User', { default: null }),
    createdAt: t.date({ default: () => new Date() }),
  },
});
