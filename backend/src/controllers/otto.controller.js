import * as otto from '../services/otto.service.js';

export async function createQuestion(req, res) {
  await otto.recordQuestion(req.body);
  res.status(204).end();
}

export async function listQuestions(req, res) {
  const { items, meta } = await otto.listQuestions(req.validatedQuery);
  res.json({ data: items, meta });
}

export async function reviewQuestion(req, res) {
  res.json({ data: await otto.reviewQuestion(req.params.id, req.body.reviewed, req.user) });
}
