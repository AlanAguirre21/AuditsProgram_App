import { ROLE, ROLES } from '../constants/roles.js';
import { defineModel, t } from '../data/model.js';

/** Accounts stay on this server. The Data-Hub only gets the id and name (collection `people`). */
export const User = defineModel('User', {
  timestamps: true,
  unique: [{ fields: ['email'] }],
  publish: { collection: 'people', map: (u) => ({ id: u._id, name: u.name }) },
  fields: {
    email: t.string({ required: true, lowercase: true, trim: true }),
    name: t.string({ required: true, trim: true }),
    employeeNumber: t.string({ trim: true }),
    department: t.string({ trim: true }),
    jobTitle: t.string({ trim: true }),
    managerId: t.id('User'),
    roles: t.array(t.string({ enum: ROLES }), { default: [ROLE.VIEWER] }),
    isQualitySupervisor: t.boolean({ default: false }),
    notificationPrefs: t.object({
      /** Optional email copy (only when the global email switch is on). Teams chat is always on. */
      email: t.boolean({ default: false }),
      teams: t.boolean({ default: true }),
    }),
    passwordHash: t.string({ select: false }),
    passwordChangedAt: t.date(),
    /** Incremented on password change/reset: tokens carrying an older version are revoked. */
    sessionVersion: t.number({ default: 0 }),
    active: t.boolean({ default: true }),
    lastLoginAt: t.date(),
  },
});
