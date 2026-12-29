import * as settings from '../services/settings.service.js';

export async function get(_req, res) {
  res.json({ data: await settings.getSettings() });
}

export async function update(req, res) {
  res.json({ data: await settings.updateSettings(req.body, req.user) });
}
