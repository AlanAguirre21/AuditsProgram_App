import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ROLE } from '../../constants/roles.js';
import { hasRole } from '../../middleware/authorize.js';
import { validate } from '../../middleware/validate.js';
import { AppError } from '../../utils/AppError.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { pageMeta, parsePagination } from '../../utils/pagination.js';
import { OTTO_RESULTS, OttoQuestion } from './ottoQuestion.model.js';

/**
 * OTTO's log of unanswered questions. Mounted after `authenticate` (Bearer token, so no CSRF
 * cookie is involved). The browser already masks personal data; the server masks it again.
 */
const router = Router();

/** Hides numbers of 4+ digits (a PIN or employee number typed by mistake) and email addresses. */
export function maskPersonalData(text) {
  return String(text)
    .replace(/[^\s@]+@[^\s@]+/g, '[correo]')
    .replace(/\d[\d\s.-]{2,}\d/g, (m) => (m.replace(/\D/g, '').length >= 4 ? '[número]' : m));
}

const questionBody = z.object({
  text: z.string().trim().min(1).max(200),
  result: z.enum(OTTO_RESULTS),
  route: z.string().max(120).regex(/^\/[\w\-/:]*$/).optional().default(''),
  suggestions: z.array(z.string().trim().min(1).max(200)).max(3).optional().default([]),
  lang: z.enum(['es', 'en']).optional().default('es'),
});

// 20 questions per user every 10 minutes.
const perUser = rateLimit({
  windowMs: 10 * 60_000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `otto:${req.user._id}`,
  handler: (_req, res) => res.status(429).json({ error: { code: 'TOO_MANY_REQUESTS', message: 'Demasiadas preguntas. Intenta más tarde.', details: {} } }),
});

router.post(
  '/questions',
  perUser,
  validate({ body: questionBody }),
  asyncHandler(async (req, res) => {
    const b = req.body;
    await OttoQuestion.create({ ...b, text: maskPersonalData(b.text), suggestions: b.suggestions.map(maskPersonalData) });
    res.status(204).end();
  }),
);

// Admin only. Anyone else gets 404, as if the endpoint did not exist.
const adminOnly = (req, _res, next) => next(hasRole(req.user, ROLE.ADMIN) ? undefined : AppError.notFound());

const STATE_FILTER = { pending: { reviewed: false }, reviewed: { reviewed: true }, all: {} };

router.get(
  '/admin/questions',
  adminOnly,
  validate({ query: z.object({ state: z.enum(['pending', 'reviewed', 'all']).optional().default('pending'), page: z.coerce.number().int().optional(), limit: z.coerce.number().int().optional() }) }),
  asyncHandler(async (req, res) => {
    const q = req.validatedQuery;
    const pg = parsePagination(q, { defaultLimit: 25, defaultSort: '-createdAt' });
    const filter = STATE_FILTER[q.state];
    const [items, total, pending] = await Promise.all([
      OttoQuestion.find(filter).sort(pg.sort).skip(pg.skip).limit(pg.limit).populate('reviewedBy', 'name').lean(),
      OttoQuestion.countDocuments(filter),
      OttoQuestion.countDocuments({ reviewed: false }),
    ]);
    res.json({ data: items, meta: { ...pageMeta(pg, total), pending } });
  }),
);

router.post(
  '/admin/questions/:id/review',
  adminOnly,
  validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }), body: z.object({ reviewed: z.boolean().optional().default(true) }) }),
  asyncHandler(async (req, res) => {
    const reviewed = req.body.reviewed;
    const doc = await OttoQuestion.findByIdAndUpdate(
      req.params.id,
      { reviewed, reviewedAt: reviewed ? new Date() : null, reviewedBy: reviewed ? req.user._id : null },
      { returnDocument: 'after' },
    ).lean();
    if (!doc) throw AppError.notFound('Pregunta no encontrada');
    res.json({ data: doc });
  }),
);

export default router;
