import { OttoQuestion } from '../models/ottoQuestion.model.js';
import { AppError } from '../utils/AppError.js';
import { pageMeta, parsePagination } from '../utils/pagination.js';

const STATE_FILTER = { pending: { reviewed: false }, reviewed: { reviewed: true }, all: {} };

/** Hides numbers of 4+ digits (a PIN or employee number typed by mistake) and email addresses. */
export function maskPersonalData(text) {
  return String(text)
    .replace(/[^\s@]+@[^\s@]+/g, '[correo]')
    .replace(/\d[\d\s.-]{2,}\d/g, (m) => (m.replace(/\D/g, '').length >= 4 ? '[número]' : m));
}

/** The browser already masks personal data; the server masks it again. */
export async function recordQuestion(data) {
  await OttoQuestion.create({ ...data, text: maskPersonalData(data.text), suggestions: data.suggestions.map(maskPersonalData) });
}

export async function listQuestions(query) {
  const pg = parsePagination(query, { defaultLimit: 25, defaultSort: '-createdAt' });
  const filter = STATE_FILTER[query.state];
  const [items, total, pending] = await Promise.all([
    OttoQuestion.find(filter).sort(pg.sort).skip(pg.skip).limit(pg.limit).populate('reviewedBy', 'name').lean(),
    OttoQuestion.countDocuments(filter),
    OttoQuestion.countDocuments({ reviewed: false }),
  ]);
  return { items, meta: { ...pageMeta(pg, total), pending } };
}

export async function reviewQuestion(id, reviewed, user) {
  const doc = await OttoQuestion.findByIdAndUpdate(
    id,
    { reviewed, reviewedAt: reviewed ? new Date() : null, reviewedBy: reviewed ? user._id : null },
    { returnDocument: 'after' },
  ).lean();
  if (!doc) throw AppError.notFound('Pregunta no encontrada');
  return doc;
}
