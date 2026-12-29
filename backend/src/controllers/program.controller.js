import * as program from '../services/program.service.js';

export async function get(req, res) {
  res.json({ data: await program.getProgram(req.params.year, req.query) });
}
