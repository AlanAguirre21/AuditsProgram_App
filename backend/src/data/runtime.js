/**
 * Connects the models with their storage and runs the writes.
 *
 *   local model  → SQLite
 *   hub model    → Data-Hub, through the outbox (hubSync.js)
 *   demo mode    → everything in SQLite; the Data-Hub is never contacted
 */
import { AppError } from '../utils/AppError.js';
import { createDataHubClient } from './dataHub.js';
import { createHubSync } from './hubSync.js';
import { openLocalStore } from './localStore.js';

const SWEEP_MS = 60_000;
/** name → store; filled by defineModel(). */
export const registry = new Map();

let local = null;
let hub = null;
let sweeper = null;

export async function open({ file, hubUrl, refreshMs = 30_000 }) {
  if (local) throw new Error('The database is already open');
  local = openLocalStore(file);
  const stores = [...registry.values()];
  const inHub = (s) => Boolean(hubUrl && s.hubCollection);
  for (const store of stores) {
    store.docs.clear();
    store.uncommitted.clear();
    if (!inHub(store)) for (const raw of local.load(store.name)) store.docs.set(raw._id, store.hydrate(raw));
  }
  if (hubUrl) {
    hub = createHubSync({ client: createDataHubClient(hubUrl), local, stores: stores.filter(inHub), refreshMs });
    await hub.refresh();
    hub.start();
    hub.kick(); // whatever was left in the queue
  }
  sweepExpired();
  sweeper = setInterval(sweepExpired, SWEEP_MS);
  sweeper.unref();
}

export async function close(options) {
  clearInterval(sweeper);
  await hub?.close(options);
  local?.close();
  local = null;
  hub = null;
}

export const isOpen = () => local !== null;
/** False only while the audits have never been loaded from the Data-Hub (it was down at startup). */
export const isDataReady = () => isOpen() && (!hub || hub.isReady());
export const hubStatus = () => (hub ? hub.status() : { status: 'disabled' });
export const syncNow = async () => {
  await hub?.flush();
  await hub?.refresh();
};
export const getMeta = (key) => local.getMeta(key);
export const setMeta = (key, value) => local.setMeta(key, value);

export function assertUsable(store) {
  if (!local) throw new Error('The database is not open');
  if (store.hubCollection && !isDataReady()) {
    throw new AppError(503, 'DATA_HUB_UNAVAILABLE', 'No hay conexión con el Data-Hub y las auditorías aún no se han cargado. Intenta de nuevo en unos minutos.');
  }
}

export const readLazy = (store, id, field) => local.getLazy(store.name, id, field);

/** Saves a set of changes: all of them or none. */
function persist(ops) {
  const queued = [];
  local.atomic(() => {
    for (const { store, id, doc, lazy } of ops) {
      if (hub && store.hubCollection) queued.push(doc ? { coll: store.hubCollection, id, op: 'put', doc: store.toHub(doc) } : { coll: store.hubCollection, id, op: 'del', doc: null });
      else if (doc) local.put(store.name, id, doc);
      else local.remove(store.name, id);
      for (const [field, value] of Object.entries(lazy ?? {})) local.putLazy(store.name, id, field, value);
      if (hub && store.publish && doc) queued.push({ coll: store.publish.collection, id, op: 'put', doc: store.publish.map(doc) });
    }
    for (const q of queued) local.queue(q);
  });
  for (const q of queued) hub.enqueue(q);
  if (queued.length) hub.kick();
}

/** `doc` = null deletes. With a session the change is saved when the transaction commits. */
export function write(store, id, doc, { session, lazy } = {}) {
  const op = { store, id, doc, lazy, previous: store.docs.get(id) };
  if (session) {
    session.ops.push(op);
    store.uncommitted.add(id);
  } else persist([op]);
  if (doc) store.docs.set(id, doc);
  else store.docs.delete(id);
}

let queue = Promise.resolve();

/**
 * Runs `fn(session)`; the writes that receive `session` are saved together at the end, or undone
 * if `fn` fails. Transactions run one at a time (do not nest them).
 */
export function withTransaction(fn) {
  const run = queue.then(async () => {
    const session = { ops: [] };
    try {
      const result = await fn(session);
      persist(session.ops);
      return result;
    } catch (err) {
      for (const { store, id, doc, previous } of session.ops.reverse()) {
        if ((store.docs.get(id) ?? null) !== doc) continue; // changed later by someone else
        if (previous) store.docs.set(id, previous);
        else store.docs.delete(id);
      }
      throw err;
    } finally {
      for (const { store, id } of session.ops) store.uncommitted.delete(id);
    }
  });
  queue = run.catch(() => {});
  return run;
}

/** Deletes documents past their expiry (models with `ttl`). */
export function sweepExpired(now = Date.now()) {
  for (const store of registry.values()) {
    if (!store.ttl) continue;
    for (const [id, doc] of store.docs) {
      const from = doc[store.ttl.field];
      if (from && from.getTime() + store.ttl.seconds * 1000 <= now) write(store, id, null);
    }
  }
}
