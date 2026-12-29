/**
 * Keeps the Data-Hub models in step with the Data-Hub.
 *
 * - Sending: each change is first queued in the local outbox and sent right away. If the Data-Hub
 *   is down it stays queued (also across restarts) and is retried. The queue holds the latest
 *   version of each document, so order between retries does not matter.
 * - Reading: documents are kept in memory. Every `refreshMs` the ones changed in the Data-Hub are
 *   read again; if the totals differ (something was deleted there) the collection is reloaded.
 */
import { logger } from '../config/logger.js';
import { HubRejectedError } from './dataHub.js';

const BATCH = 500;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 60_000;
const keyOf = (coll, id) => `${coll}/${id}`;

export function createHubSync({ client, local, stores, refreshMs }) {
  const outbox = new Map(); // key → { coll, id, op, doc, rejected }
  let ready = false;
  let online = null;
  let lastSyncAt = null;
  let closed = false;
  let flushing = null;
  let refreshing = null;
  let retryMs = RETRY_MIN_MS;
  let retryTimer = null;
  let kickTimer = null;
  let interval = null;
  let clock = 0; // orders local writes against refreshes

  for (const row of local.outbox()) outbox.set(keyOf(row.coll, row.id), { ...row, rejected: false });
  for (const store of stores) {
    Object.assign(store.sync, { known: new Set(), touched: new Map(), since: null, warned: new Set(), loaded: false });
    for (const row of outbox.values()) {
      if (row.coll !== store.hubCollection || row.op !== 'put') continue;
      const { doc, errors } = store.fromHub(row.doc);
      if (!errors.length) store.docs.set(doc._id, doc);
    }
  }

  function setOnline(value, err) {
    if (online !== value) {
      if (value) logger.info({ pending: outbox.size }, 'Data-Hub connected');
      else logger.error({ err: err?.message, pending: outbox.size }, 'Data-Hub unavailable: changes are queued and will be retried');
    }
    online = value;
  }

  // -------------------------------------------------------------------------- sending

  const storeOf = (coll) => stores.find((s) => s.hubCollection === coll);

  function accepted(entry) {
    const store = storeOf(entry.coll);
    if (store) {
      store.sync.touched.set(entry.id, ++clock);
      if (entry.op === 'put') store.sync.known.add(entry.id);
      else store.sync.known.delete(entry.id);
    }
    // A newer change may have been queued while this one was travelling.
    if (outbox.get(keyOf(entry.coll, entry.id)) !== entry) return;
    outbox.delete(keyOf(entry.coll, entry.id));
    local.unqueue(entry.coll, entry.id);
  }

  function rejected(entry, err) {
    entry.rejected = true;
    local.markRejected(entry.coll, entry.id, err.message);
    logger.error({ collection: entry.coll, id: entry.id, err: err.message }, 'Data-Hub rejected a document: it is kept locally and retried at the next start');
  }

  async function sendOne(entry) {
    try {
      if (entry.op === 'put') await client.save(entry.coll, [entry.doc]);
      else await client.remove(entry.coll, entry.id);
      accepted(entry);
    } catch (err) {
      if (!(err instanceof HubRejectedError)) throw err;
      rejected(entry, err);
    }
  }

  async function sendAll() {
    for (;;) {
      const entries = [...outbox.values()].filter((e) => !e.rejected);
      if (!entries.length) return;
      const { coll, op } = entries[0];
      const batch = entries.filter((e) => e.coll === coll && e.op === op).slice(0, op === 'put' ? BATCH : 1);
      if (batch.length === 1) await sendOne(batch[0]);
      else {
        try {
          await client.save(coll, batch.map((e) => e.doc));
          batch.forEach(accepted);
        } catch (err) {
          if (!(err instanceof HubRejectedError)) throw err;
          for (const e of batch) await sendOne(e); // isolate the document(s) at fault
        }
      }
    }
  }

  function flush() {
    clearTimeout(retryTimer);
    flushing ??= sendAll()
      .then(() => {
        retryMs = RETRY_MIN_MS;
        if (online === false) setOnline(true);
      })
      .catch((err) => {
        setOnline(false, err);
        if (closed) return;
        retryTimer = setTimeout(flush, retryMs);
        retryTimer.unref();
        retryMs = Math.min(RETRY_MAX_MS, retryMs * 2);
      })
      .finally(() => {
        flushing = null;
      });
    return flushing;
  }

  // -------------------------------------------------------------------------- reading

  function merge(store, hubDocs, startedAt, { full }) {
    const { sync } = store;
    // Local changes that this response cannot know about win.
    const busy = (id) => outbox.has(keyOf(store.hubCollection, id)) || store.uncommitted.has(id) || (sync.touched.get(id) ?? 0) > startedAt;
    const seen = new Set();
    for (const raw of hubDocs) {
      const stamp = raw._updated_at?.$date;
      if (stamp && (!sync.since || stamp > sync.since)) sync.since = stamp;
      seen.add(raw.id);
      if (busy(raw.id)) continue;
      sync.known.add(raw.id);
      const { doc, errors } = store.fromHub(raw);
      if (!errors.length) {
        store.docs.set(doc._id, doc);
        sync.warned.delete(raw.id);
      } else if (!sync.warned.has(raw.id)) {
        // Edited in the Data-Hub into something the app cannot use: keep the last good version.
        sync.warned.add(raw.id);
        logger.warn({ collection: store.hubCollection, id: raw.id, errors }, 'Ignored an invalid Data-Hub document');
      }
    }
    if (!full) return;
    for (const id of new Set([...store.docs.keys(), ...sync.known])) {
      if (seen.has(id) || busy(id)) continue;
      store.docs.delete(id);
      sync.known.delete(id);
    }
  }

  async function refreshStore(store) {
    const { sync } = store;
    const reload = async () => {
      const startedAt = clock;
      merge(store, await client.find(store.hubCollection), startedAt, { full: true });
    };
    if (!sync.loaded) {
      await reload();
      sync.loaded = true;
      return;
    }
    if (sync.since) {
      const startedAt = clock;
      // Overlap of 2 s: documents saved in the same instant as the last one read.
      const from = new Date(new Date(sync.since).getTime() - 2_000).toISOString();
      merge(store, await client.find(store.hubCollection, { _updated_at: { $gte: { $date: from } } }), startedAt, { full: false });
    }
    const pendingBefore = clock;
    const total = await client.count(store.hubCollection);
    if (total !== sync.known.size && pendingBefore === clock) await reload();
  }

  function refresh() {
    refreshing ??= (async () => {
      try {
        for (const store of stores) await refreshStore(store);
        ready = true;
        lastSyncAt = new Date();
        setOnline(true);
      } catch (err) {
        setOnline(false, err);
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  return {
    refresh,
    flush,
    isReady: () => ready,
    /** The entry is already saved in the local outbox table. */
    enqueue(entry) {
      outbox.set(keyOf(entry.coll, entry.id), { ...entry, rejected: false });
      storeOf(entry.coll)?.sync.touched.set(entry.id, ++clock);
    },
    kick() {
      if (closed || kickTimer) return;
      kickTimer = setTimeout(() => {
        kickTimer = null;
        flush();
      }, 0);
    },
    start() {
      interval = setInterval(async () => {
        await refresh();
        if (online && outbox.size) flush();
      }, refreshMs);
      interval.unref();
    },
    status() {
      const rejectedCount = [...outbox.values()].filter((e) => e.rejected).length;
      return { status: online ? 'ok' : 'down', ready, pending: outbox.size - rejectedCount, rejected: rejectedCount, lastSyncAt };
    },
    async close({ waitMs = 5_000 } = {}) {
      closed = true;
      clearInterval(interval);
      clearTimeout(kickTimer);
      clearTimeout(retryTimer);
      let timer;
      const limit = new Promise((r) => (timer = setTimeout(r, waitMs)));
      // A flush already running may have started before the last change: run one more after it.
      const drain = async () => {
        await flushing;
        if (online !== false && outbox.size) await flush();
        await refreshing;
      };
      await Promise.race([drain(), limit]);
      clearTimeout(timer);
    },
  };
}
