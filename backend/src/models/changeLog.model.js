import { defineModel, t } from '../data/model.js';

export const CHANGE_ENTITIES = [
  'AuditDefinition',
  'AuditOccurrence',
  'Evidence',
  'User',
  'Group',
  'NotificationRule',
  'Settings',
  'NonWorkingDay',
  'Import',
];

export const CHANGE_ACTIONS = [
  'CREATE',
  'UPDATE',
  'DELETE',
  'COMPLETE',
  'VALIDATE',
  'REJECT',
  'RESCHEDULE_REQUEST',
  'RESCHEDULE_APPROVE',
  'RESCHEDULE_REJECT',
  'RESCHEDULE',
  'CANCEL',
  'CLOSE_NOT_DONE',
  'REOPEN',
  'REASSIGN',
  'IMPORT',
  'ROLLOVER',
  'REGISTER',
  'LOGIN',
  'PASSWORD_RESET',
];

/** Entities whose history holds emails, roles or configuration: it stays on this server. */
export const PRIVATE_ENTITIES = ['User', 'Settings', 'NotificationRule'];

const options = {
  appendOnly: true,
  fields: {
    entity: t.string({ enum: CHANGE_ENTITIES, required: true }),
    entityId: t.id(undefined, { required: true }),
    action: t.string({ enum: CHANGE_ACTIONS, required: true }),
    before: t.mixed(),
    after: t.mixed(),
    reason: t.string(),
    /** Free-form context (e.g. selfValidated, imported revision number). */
    meta: t.mixed(),
    userId: t.id('User', { default: null }),
    system: t.boolean({ default: false }),
    at: t.date({ default: () => new Date(), required: true }),
  },
};

export const ChangeLog = defineModel('ChangeLog', { ...options, hub: 'change_log' });
export const PrivateChangeLog = defineModel('PrivateChangeLog', options);
