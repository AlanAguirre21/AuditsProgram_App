/** Filters, sorting, projections and update operators over plain documents. */

/** Values at a dotted path; arrays along the way are expanded. */
function valuesAt(doc, path) {
  let current = [doc];
  for (const key of path.split('.')) {
    current = current.flatMap((x) => (Array.isArray(x) ? x : [x])).map((x) => (x === null || x === undefined ? undefined : x[key]));
  }
  return current;
}

const norm = (v) => (v instanceof Date ? v.getTime() : v === undefined ? null : v);
const equal = (a, b) => {
  const x = norm(a);
  const y = norm(b);
  return x !== null && y !== null && typeof x === 'object' && typeof y === 'object' ? JSON.stringify(x) === JSON.stringify(y) : x === y;
};
const ordered = (fn) => (v, arg) => {
  const a = norm(v);
  const b = norm(arg);
  return a !== null && b !== null && typeof a === typeof b && fn(a, b);
};

const some = (fn) => (candidates, arg) => candidates.some((v) => fn(v, arg));
const OPERATORS = {
  $eq: some(equal),
  $ne: (c, arg) => !c.some((v) => equal(v, arg)),
  $in: some((v, list) => list.some((x) => equal(v, x))),
  $nin: (c, list) => !c.some((v) => list.some((x) => equal(v, x))),
  $gt: some(ordered((a, b) => a > b)),
  $gte: some(ordered((a, b) => a >= b)),
  $lt: some(ordered((a, b) => a < b)),
  $lte: some(ordered((a, b) => a <= b)),
};

const isOperators = (c) => c !== null && typeof c === 'object' && !(c instanceof Date) && !Array.isArray(c) && Object.keys(c).some((k) => k.startsWith('$'));

/** Compiles a filter into a predicate. Unknown operators throw instead of silently matching. */
export function compileFilter(filter = {}) {
  const tests = Object.entries(filter).map(([path, cond]) => {
    if (path === '$or' || path === '$and') {
      const parts = cond.map(compileFilter);
      return path === '$or' ? (d) => parts.some((p) => p(d)) : (d) => parts.every((p) => p(d));
    }
    if (path.startsWith('$')) throw new Error(`Unsupported filter operator ${path}`);
    let checks;
    if (isOperators(cond)) {
      const { $regex, $options, ...ops } = cond;
      checks = Object.entries(ops).map(([op, arg]) => {
        if (!OPERATORS[op]) throw new Error(`Unsupported filter operator ${op}`);
        return (c) => OPERATORS[op](c, arg);
      });
      if ($regex !== undefined) {
        const rx = new RegExp($regex, $options);
        checks.push((c) => c.some((v) => typeof v === 'string' && rx.test(v)));
      }
    } else checks = [(c) => OPERATORS.$eq(c, cond)];
    return (d) => {
      const values = valuesAt(d, path);
      const candidates = values.flatMap((v) => (Array.isArray(v) ? [...v, ...(v.length ? [] : ['\u0000empty'])] : [v]));
      return checks.every((check) => check(candidates));
    };
  });
  return (doc) => tests.every((test) => test(doc));
}

const rank = (v) => (v === null ? 0 : typeof v === 'number' ? 1 : typeof v === 'string' ? 2 : 3);
function compare(a, b) {
  const x = norm(Array.isArray(a) ? a[0] : a);
  const y = norm(Array.isArray(b) ? b[0] : b);
  return rank(x) - rank(y) || (x < y ? -1 : x > y ? 1 : 0);
}

/** `spec` = { field: 1 | -1 }. Ties follow the creation order (ids), in the direction of the first field. */
export function sortDocs(docs, spec) {
  const keys = Object.entries(spec ?? {});
  if (!keys.length) return docs;
  return [...docs].sort((a, b) => {
    for (const [path, dir] of keys) {
      const c = compare(valuesAt(a, path)[0], valuesAt(b, path)[0]);
      if (c) return c * dir;
    }
    return compare(a._id, b._id) * keys[0][1];
  });
}

/** 'a b +hidden' or { a: 1 } → { only: Set | null, plus: Set }. */
export function parseSelect(select) {
  const names = typeof select === 'string' ? select.split(/\s+/).filter(Boolean) : Object.keys(select ?? {});
  const plus = new Set(names.filter((n) => n.startsWith('+')).map((n) => n.slice(1)));
  const only = names.filter((n) => !n.startsWith('+'));
  return { only: only.length ? new Set([...only, '_id']) : null, plus };
}

function setPath(doc, path, value) {
  const keys = path.split('.');
  const last = keys.pop();
  let target = doc;
  for (const k of keys) target = target[k] ??= {};
  if (value === undefined) delete target[last];
  else target[last] = value;
}
const getPath = (doc, path) => path.split('.').reduce((o, k) => o?.[k], doc);

/** Applies $set / $inc / $push / $pull (or plain fields = $set) to `doc` in place. */
export function applyUpdate(doc, update) {
  for (const [op, changes] of Object.entries(update)) {
    if (!op.startsWith('$')) setPath(doc, op, changes);
    else {
      for (const [path, v] of Object.entries(changes)) {
        if (op === '$set') setPath(doc, path, v);
        else if (op === '$inc') setPath(doc, path, (getPath(doc, path) ?? 0) + v);
        else if (op === '$push') setPath(doc, path, [...(getPath(doc, path) ?? []), ...(v?.$each ?? [v])]);
        else if (op === '$pull') setPath(doc, path, (getPath(doc, path) ?? []).filter((x) => !equal(x, v)));
        else throw new Error(`Unsupported update operator ${op}`);
      }
    }
  }
  return doc;
}
