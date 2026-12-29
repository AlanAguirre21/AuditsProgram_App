import mongoose from 'mongoose';

export const OTTO_RESULTS = ['no_match', 'none_of_suggestions', 'wrong_answer'];

/** Seconds a question is kept before MongoDB's TTL index deletes it (180 days). */
export const OTTO_TTL_SECONDS = 180 * 24 * 3600;

/**
 * Questions OTTO (the help robot) could not answer. Anonymous on purpose: the user is never
 * stored. Admins review them to decide which FAQs are missing.
 */
const ottoQuestionSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, maxlength: 200 },
    result: { type: String, enum: OTTO_RESULTS, required: true },
    route: { type: String, maxlength: 120, default: '' },
    suggestions: { type: [String], default: [] },
    lang: { type: String, enum: ['es', 'en'], default: 'es' },
    reviewed: { type: Boolean, default: false },
    reviewedAt: { type: Date, default: null },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    createdAt: { type: Date, default: Date.now, expires: OTTO_TTL_SECONDS },
  },
  { collection: 'ottoQuestions' },
);

ottoQuestionSchema.index({ reviewed: 1, createdAt: -1 });

export const OttoQuestion = mongoose.model('OttoQuestion', ottoQuestionSchema);
