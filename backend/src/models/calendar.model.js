import { defineModel, t } from '../data/model.js';

export const NonWorkingDay = defineModel('NonWorkingDay', {
  hub: 'non_working_days',
  timestamps: true,
  unique: [{ fields: ['date'] }],
  fields: {
    date: t.day({ required: true }),
    description: t.string({ required: true, trim: true }),
    year: t.number({ required: true }),
  },
});
