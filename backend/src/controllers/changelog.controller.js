import * as changelog from '../services/changelog.service.js';

export async function list(req, res) {
  const { items, meta } = await changelog.list(req.query);
  res.json({ data: items, meta });
}
