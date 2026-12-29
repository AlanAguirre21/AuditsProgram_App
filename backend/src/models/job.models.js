import { defineModel, t } from '../data/model.js';

/** Lock so a job never runs twice at the same time (spec 11.2). Expires after 30 min. */
export const JobLock = defineModel('JobLock', {
  stringId: true,
  ttl: { field: 'expiresAt', seconds: 0 },
  fields: { owner: t.string(), expiresAt: t.date({ required: true }) },
});

/** One document per job execution; /health reads the last successful daily run. */
export const JobRun = defineModel('JobRun', {
  fields: {
    job: t.string({ required: true }),
    /** Business date the run is for (YYYY-MM-DD) or the year for yearClose. */
    runKey: t.string({ required: true }),
    startedAt: t.date({ required: true }),
    finishedAt: t.date(),
    status: t.string({ enum: ['RUNNING', 'SUCCESS', 'FAILED', 'SKIPPED'], required: true }),
    processed: t.number({ default: 0 }),
    sent: t.number({ default: 0 }),
    failed: t.number({ default: 0 }),
    details: t.mixed(),
    error: t.string(),
  },
});
