/**
 * Stand-in for the plant's Data-Hub (MongoDB collections API), with the behaviour observed on the
 * real one: upsert by `id` replacing only the fields sent, Extended JSON `_id` / dates, 422 without key.
 */
import http from 'node:http';

export async function startFakeDataHub() {
  const collections = new Map();
  const coll = (name) => collections.get(name) ?? collections.set(name, new Map()).get(name);
  // loseResponses: the change is saved but the connection drops before the answer arrives.
  const state = { down: false, reject: null, loseResponses: false, requests: [] };
  let seq = 0;
  let clock = Date.now();
  const stamp = () => ({ $date: new Date((clock = Math.max(clock + 1, Date.now()))).toISOString() });

  const upsert = (name, doc) => {
    const c = coll(name);
    const old = c.get(doc.id);
    c.set(doc.id, { _id: { $oid: (++seq).toString(16).padStart(24, '0') }, _created_at: stamp(), ...old, ...structuredClone(doc), _updated_at: stamp() });
    return !old;
  };
  const matches = (doc, filter) =>
    Object.entries(filter).every(([k, v]) => {
      if (v?.$gte) return doc[k].$date >= v.$gte.$date;
      if (v && typeof v === 'object') throw new Error(`fake Data-Hub: unsupported filter ${JSON.stringify(v)}`);
      return doc[k] === v;
    });

  function handle(method, path, body) {
    const [name, sub, oid] = path.split('/').filter(Boolean);
    if (method === 'POST' && sub === 'query') {
      const all = [...coll(name).values()].filter((d) => matches(d, body.filter)).sort((a, b) => (a.id < b.id ? -1 : 1));
      const skip = body.skip ?? 0;
      return [200, { documents: all.slice(skip, skip + body.limit), total: all.length, skip, limit: body.limit }];
    }
    if (method === 'POST' && !sub) {
      const errors = [];
      let inserted = 0;
      body.documents.forEach((d, i) => {
        if (!d.id) errors.push({ row: i + 1, column: 'id', value: null, message: 'Falta el campo clave' });
        else if (state.reject?.(d, name)) errors.push({ row: i + 1, message: 'Rechazado' });
        else inserted += upsert(name, d) ? 1 : 0;
      });
      const total = body.documents.length;
      const status = !errors.length ? 'success' : errors.length === total ? 'error' : 'partial';
      return [status === 'error' ? 422 : 200, { status, total, inserted, updated: total - inserted - errors.length, failed: errors.length, errors }];
    }
    if (method === 'DELETE' && sub === 'docs') {
      for (const [id, d] of coll(name)) if (d._id.$oid === oid) return coll(name).delete(id), [204, null];
      return [404, { error: 'Documento no encontrado' }];
    }
    return [404, { error: 'Ruta no encontrada' }];
  }

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      state.requests.push({ method: req.method, url: req.url, raw });
      if (state.down) return res.writeHead(503, { 'Content-Type': 'application/json' }).end('{"error":"fuera de servicio"}');
      let out;
      try {
        out = handle(req.method, req.url, raw ? JSON.parse(raw) : null);
      } catch (err) {
        out = [500, { error: err.message }];
      }
      if (state.loseResponses) return req.socket.destroy();
      res.writeHead(out[0], { 'Content-Type': 'application/json' }).end(out[1] ? JSON.stringify(out[1]) : undefined);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  return {
    url: `http://127.0.0.1:${server.address().port}`,
    state,
    docs: (name) => [...coll(name).values()],
    get: (name, id) => coll(name).get(id),
    /** Someone edits the Data-Hub directly. */
    edit: (name, doc) => upsert(name, doc),
    erase: (name, id) => coll(name).delete(id),
    stop: () => new Promise((r) => (server.closeAllConnections(), server.close(r))),
  };
}
