import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ROLE } from '../constants/roles.js';
import { hasRole } from '../middleware/authorize.js';
import { validate } from '../middleware/validate.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import * as ctrl from '../controllers/otto.controller.js';
import { OTTO_RESULTS } from '../models/ottoQuestion.model.js';

/**
 * OTTO's log of unanswered questions. Mounted after `authenticate` (Bearer token, so no CSRF
 * cookie is involved). The browser already masks personal data; the server masks it again.
 */
const router = Router();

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
  asyncHandler(ctrl.createQuestion),
);

// Admin only. Anyone else gets 404, as if the endpoint did not exist.
const adminOnly = (req, _res, next) => next(hasRole(req.user, ROLE.ADMIN) ? undefined : AppError.notFound());

router.get(
  '/admin/questions',
  adminOnly,
  validate({ query: z.object({ state: z.enum(['pending', 'reviewed', 'all']).optional().default('pending'), page: z.coerce.number().int().optional(), limit: z.coerce.number().int().optional() }) }),
  asyncHandler(ctrl.listQuestions),
);

router.post(
  '/admin/questions/:id/review',
  adminOnly,
  validate({ params: z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }), body: z.object({ reviewed: z.boolean().optional().default(true) }) }),
  asyncHandler(ctrl.reviewQuestion),
);

export default router;
