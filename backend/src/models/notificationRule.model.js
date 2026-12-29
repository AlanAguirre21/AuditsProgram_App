import { CHANNELS, ESCALATION_TARGETS } from '../constants/notifications.js';
import { defineModel, t } from '../data/model.js';

export const NotificationRule = defineModel('NotificationRule', {
  timestamps: true,
  // Exactly one default rule.
  unique: [{ fields: ['isDefault'], where: (r) => r.isDefault === true }],
  fields: {
    name: t.string({ required: true, trim: true }),
    isDefault: t.boolean({ default: false }),
    reminderOffsetsDays: t.array(t.number(), { default: [14, 7, 3, 1] }),
    sendOnDueDate: t.boolean({ default: true }),
    overdueRepeatEveryDays: t.number({ default: 1, min: 1 }),
    escalationLevels: t.array(
      t.object({
        level: t.number({ required: true, min: 1, max: 3 }),
        afterDaysOverdue: t.number({ required: true, min: 0 }),
        target: t.string({ enum: ESCALATION_TARGETS, required: true }),
      }),
      { default: [] },
    ),
    includeGroupMembers: t.boolean({ default: false }),
    channels: t.array(t.string({ enum: CHANNELS }), { default: ['TEAMS_CHAT'] }),
    active: t.boolean({ default: true }),
  },
});
