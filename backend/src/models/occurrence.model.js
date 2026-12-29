import { RESCHEDULE_STATUS, STATUS, STATUSES } from '../constants/statuses.js';
import { defineModel, t } from '../data/model.js';

export const Occurrence = defineModel('Occurrence', {
  hub: 'audit_occurrences',
  timestamps: true,
  versioned: true,
  fields: {
    definitionId: t.id('AuditDefinition', { required: true }),
    year: t.number({ required: true }),
    dueDate: t.day({ required: true }),
    originalDueDate: t.day({ required: true }),
    status: t.string({ enum: STATUSES, default: STATUS.PROGRAMADA, required: true }),
    ownerUserId: t.id('User', { required: true, hub: 'owner_id' }),
    ownerGroupId: t.id('Group', { required: true }),

    completion: t.object({
      performedAt: t.day(),
      submittedAt: t.date(),
      submittedBy: t.id('User'),
      findingsSummary: t.string({ maxlength: 2000 }),
      findings: t.object({
        major: t.number({ min: 0 }),
        minor: t.number({ min: 0 }),
        observations: t.number({ min: 0 }),
      }),
      externalRef: t.string(),
      importedCompletion: t.boolean(),
    }),
    validation: t.object({
      validatedBy: t.id('User'),
      validatedAt: t.date(),
      selfValidated: t.boolean(),
      rejections: t.array(t.object({ by: t.id('User'), at: t.date(), comment: t.string() }), { default: [] }),
    }),
    evidenceIds: t.array(t.id('Evidence'), { default: [] }),
    rescheduleRequest: t.object({
      requestedDate: t.day(),
      reason: t.string(),
      requestedBy: t.id('User'),
      requestedAt: t.date(),
      status: t.string({ enum: Object.values(RESCHEDULE_STATUS) }),
      resolvedBy: t.id('User'),
      resolvedAt: t.date(),
      resolutionComment: t.string(),
    }),
    rescheduleHistory: t.array(
      t.object({
        from: t.day(),
        to: t.day(),
        reason: t.string(),
        requestedBy: t.id('User'),
        approvedBy: t.id('User'),
        at: t.date(),
        /** Approved after the due date it replaced (BR-33). */
        afterDue: t.boolean(),
      }),
      { default: [] },
    ),
    /** BR-33: KPI and final status are evaluated against originalDueDate. */
    evaluateAgainstOriginal: t.boolean({ default: false }),
    closure: t.object({ reason: t.string(), closedBy: t.id('User'), closedAt: t.date() }),
    lastEscalationLevel: t.number({ min: 0, max: 3, default: 0 }),
  },
});
