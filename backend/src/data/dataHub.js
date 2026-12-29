/**
 * HTTP client of the plant's Data-Hub: the only module that calls it.
 * Base URL (DATAHUB_URL): http://<host>:4000/api/mongo/v1/<category>/<app>
 */
const PAGE = 1000;

/** No network, timeout or server problem: try again later. */
export class HubUnavailableError extends Error {
  name = 'HubUnavailableError';
}
/** The Data-Hub refuses the data: retrying the same document is useless. */
export class HubRejectedError extends Error {
  name = 'HubRejectedError';
}

const REJECTED = new Set([400, 409, 413, 422]);

export function createDataHubClient(baseUrl, { timeoutMs = 15_000 } = {}) {
  const base = baseUrl.replace(/\/+$/, '');

  async function call(method, path, body) {
    let res;
    let json;
    try {
      res = await fetch(`${base}/${path}`, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      const text = await res.text();
      json = text ? JSON.parse(text) : null;
    } catch (err) {
      throw new HubUnavailableError(`Data-Hub ${method} ${path}: ${err.cause?.message ?? err.message}`);
    }
    if (res.ok) return json;
    const detail = json?.error ?? json?.db_error ?? json?.errors?.[0]?.message ?? res.statusText;
    const message = `Data-Hub ${method} ${path}: ${res.status} ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`;
    throw REJECTED.has(res.status) ? new HubRejectedError(message) : new HubUnavailableError(message);
  }

  const query = (coll, body) => call('POST', `${coll}/query`, body);

  return {
    /** All documents matching `filter`, in id order. */
    async find(coll, filter = {}) {
      const docs = [];
      for (;;) {
        const r = await query(coll, { filter, sort: { id: 1 }, skip: docs.length, limit: PAGE });
        if (!Array.isArray(r?.documents)) throw new HubUnavailableError(`Data-Hub ${coll}: unexpected response`);
        docs.push(...r.documents);
        if (r.documents.length < PAGE) return docs;
      }
    },
    async count(coll) {
      const r = await query(coll, { filter: {}, projection: { id: 1 }, limit: 1 });
      if (!Number.isInteger(r?.total)) throw new HubUnavailableError(`Data-Hub ${coll}: unexpected response`);
      return r.total;
    },
    /** Upsert by `id`. A 200 can still carry rejected documents, so the body is always checked. */
    async save(coll, documents) {
      const r = await call('POST', coll, { documents });
      if (r?.status !== 'success' || r.failed > 0) {
        throw new HubRejectedError(`Data-Hub ${coll}: ${JSON.stringify(r?.errors ?? r).slice(0, 500)}`);
      }
    },
    async remove(coll, id) {
      const { documents } = await query(coll, { filter: { id }, limit: 10 });
      for (const d of documents) await call('DELETE', `${coll}/docs/${d._id.$oid ?? d._id}`);
    },
  };
}
