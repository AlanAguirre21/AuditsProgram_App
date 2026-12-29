import { escapeRegex, pageMeta, parsePagination } from '../utils/pagination.js';
import { sortDocs } from '../data/query.js';
import { ChangeLog, PRIVATE_ENTITIES, PrivateChangeLog } from '../models/changeLog.model.js';

const normalize = (v) => {
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) return v.map(normalize);
  if (v && typeof v === 'object' && !(v instanceof Buffer)) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, normalize(x)]));
  }
  return v;
};

/** Returns { before, after } with only the fields whose values differ. */
export function diff(before = {}, after = {}, fields = Object.keys(after)) {
  const b = {};
  const a = {};
  for (const f of fields) {
    const bv = normalize(before?.[f]);
    const av = normalize(after?.[f]);
    if (JSON.stringify(bv) !== JSON.stringify(av)) {
      b[f] = bv ?? null;
      a[f] = av ?? null;
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

const logFor = (entity) => (PRIVATE_ENTITIES.includes(entity) ? PrivateChangeLog : ChangeLog);

/**
 * Appends one change log entry: accounts and configuration on this server, the rest in the Data-Hub. Pass `session` to write inside the caller's transaction.
 * `user` may be null for system actions.
 */
export async function record({ entity, entityId, action, before, after, reason, meta, user, system = false, at, session }) {
  const [doc] = await logFor(entity).create(
    [
      {
        entity,
        entityId,
        action,
        before: before === undefined ? undefined : normalize(before),
        after: after === undefined ? undefined : normalize(after),
        reason,
        meta,
        userId: user?._id ?? null,
        system: system || !user,
        at: at ?? new Date(),
      },
    ],
    { session },
  );
  return doc;
}

export async function list(query) {
  const pg = parsePagination(query, { defaultSort: '-at', defaultLimit: 50 });
  const filter = {};
  if (query.entity) filter.entity = query.entity;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.userId) filter.userId = query.userId;
  if (query.action) filter.action = query.action;
  if (query.from || query.to) {
    filter.at = {};
    if (query.from) filter.at.$gte = new Date(`${query.from}T00:00:00.000Z`);
    if (query.to) filter.at.$lte = new Date(`${query.to}T23:59:59.999Z`);
  }
  if (query.q) filter.reason = { $regex: escapeRegex(query.q), $options: 'i' };

  const logs = query.entity ? [logFor(query.entity)] : [ChangeLog, PrivateChangeLog];
  const [pages, totals] = await Promise.all([
    Promise.all(logs.map((L) => L.find(filter).sort(pg.sort).limit(pg.skip + pg.limit).populate('userId', 'name email').lean())),
    Promise.all(logs.map((L) => L.countDocuments(filter))),
  ]);
  const items = sortDocs(pages.flat(), pg.sort).slice(pg.skip, pg.skip + pg.limit);
  return { items, meta: pageMeta(pg, totals.reduce((a, b) => a + b, 0)) };
}

export async function forEntity(entity, entityId) {
  return logFor(entity).find({ entity, entityId }).sort({ at: -1 }).populate('userId', 'name email').lean();
}
