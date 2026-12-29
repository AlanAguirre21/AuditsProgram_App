import { defineModel, t } from '../data/model.js';

export const Group = defineModel('Group', {
  hub: 'groups',
  timestamps: true,
  unique: [{ fields: ['name'] }],
  fields: {
    name: t.string({ required: true, trim: true }),
    description: t.string({ trim: true }),
    leaderId: t.id('User'),
    memberIds: t.array(t.id('User'), { default: [] }),
    escalationContactId: t.id('User'),
    active: t.boolean({ default: true }),
  },
});
