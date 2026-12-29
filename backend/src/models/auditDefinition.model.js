import { CATEGORIES, EXECUTOR_TYPES } from '../constants/auditCategories.js';
import { defineModel, t } from '../data/model.js';

export const AuditDefinition = defineModel('AuditDefinition', {
  hub: 'audit_definitions',
  timestamps: true,
  unique: [{ fields: ['year', 'code'] }],
  fields: {
    code: t.number({ required: true, min: 1 }),
    year: t.number({ required: true, min: 2000, max: 2100 }),
    category: t.string({ enum: CATEGORIES, required: true }),
    name: t.string({ required: true, trim: true }),
    standard: t.string({ required: true, trim: true }),
    requiredBy: t.array(t.string({ trim: true }), { required: true, validate: (v) => v.length > 0, message: 'requiredBy necesita al menos un valor' }),
    ownerGroupId: t.id('Group', { required: true }),
    defaultOwnerUserId: t.id('User', { required: true, hub: 'default_owner_id' }),
    executor: t.object(
      {
        type: t.string({ enum: EXECUTOR_TYPES, required: true, default: 'INTERNAL' }),
        name: t.string({ required: true, trim: true }),
      },
      { required: true },
    ),
    evidenceRequired: t.boolean({ default: true }),
    requiresValidation: t.boolean({ default: true }),
    notificationRuleId: t.id('NotificationRule'),
    /** Network folder where the audit documents are kept ("Ruta" column in the Excel). */
    folderPath: t.string({ trim: true }),
    notes: t.string({ trim: true }),
    active: t.boolean({ default: true }),
  },
});
