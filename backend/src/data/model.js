/**
 * Small document models over the data layer. The API follows the subset of Mongoose the services
 * use (find/populate/lean/save…), so business code does not know where a model is stored.
 */
import { CastError, DuplicateKeyError, ValidationError, VersionError } from './errors.js';
import { isId, newId } from './ids.js';
import { applyUpdate, compileFilter, parseSelect, sortDocs } from './query.js';
import { assertUsable, isDataReady, readLazy, registry, write } from './runtime.js';
import { castFields, fromHub, t, toHub } from './schema.js';

const STATE = Symbol('state');
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------------------------------------------------------------------------- queries

class Query {
  #run;
  #options = { populate: [] };
  constructor(run) {
    this.#run = run;
  }
  #set(key, value) {
    this.#options[key] = value;
    return this;
  }
  select(fields) { return this.#set('select', fields); }
  sort(spec) { return this.#set('sort', spec); }
  skip(n) { return this.#set('skip', n); }
  limit(n) { return this.#set('limit', n); }
  lean() { return this.#set('lean', true); }
  /** Accepted for readability: reads always see the changes of the running transaction. */
  session() { return this; }
  populate(path, select) {
    this.#options.populate.push(typeof path === 'string' ? { path, select } : path);
    return this;
  }
  async exec() { return this.#run(this.#options); }
  then(ok, fail) { return this.exec().then(ok, fail); }
  catch(fail) { return this.exec().catch(fail); }
  finally(fn) { return this.exec().finally(fn); }
}

/** Copy of a stored document with the selected fields. */
function project(store, doc, select) {
  const { only, plus } = parseSelect(select);
  const out = {};
  for (const [k, v] of Object.entries(doc)) {
    const hidden = store.fields[k]?.select === false;
    if (only ? only.has(k) || plus.has(k) : !hidden || plus.has(k)) out[k] = v;
  }
  const copy = structuredClone(out);
  for (const field of store.lazy) if (plus.has(field)) copy[field] = readLazy(store, doc._id, field);
  return copy;
}

function specAt(store, path) {
  let spec = { type: 'object', fields: store.fields };
  for (const key of path.split('.')) {
    while (spec.type === 'array') spec = spec.of;
    spec = spec.fields?.[key];
    if (!spec) throw new Error(`${store.name} has no field "${path}"`);
  }
  while (spec.type === 'array') spec = spec.of;
  return spec;
}

/** Replaces the ids at `path` with the referenced documents (null if they do not exist). */
function populate(store, doc, { path, select, populate: nested }) {
  const { ref } = specAt(store, path);
  const target = registry.get(ref);
  if (!target) throw new Error(`${store.name}.${path} is not a reference`);
  const available = !target.hubCollection || isDataReady();
  const resolve = (id) => {
    const found = available ? target.docs.get(id) : undefined;
    if (!found) return null;
    const copy = project(target, found, select);
    for (const n of [nested ?? []].flat()) populate(target, copy, n);
    return copy;
  };
  const keys = path.split('.');
  const last = keys.pop();
  let holders = [doc];
  for (const k of keys) holders = holders.flatMap((h) => h?.[k] ?? []);
  for (const h of holders) {
    if (Array.isArray(h[last])) h[last] = h[last].map(resolve).filter(Boolean);
    else if (h[last]) h[last] = resolve(h[last]);
  }
}

// ---------------------------------------------------------------------------- documents

function matching({ store }, filter = {}) {
  assertUsable(store);
  const test = compileFilter(store.castFilter(filter));
  if (typeof filter._id === 'string') {
    const doc = store.docs.get(filter._id);
    return doc && test(doc) ? [doc] : [];
  }
  const out = [];
  for (const doc of store.docs.values()) if (test(doc)) out.push(doc);
  return out;
}

function present(Model, doc, { select, populate: paths, lean }) {
  const plain = project(Model.store, doc, select);
  for (const p of paths) populate(Model.store, plain, p);
  return lean ? plain : Model.hydrate(plain);
}

function updateDocs({ store }, docs, update, { session } = {}) {
  if (store.appendOnly) throw new Error(`${store.name} is append-only`);
  let modifiedCount = 0;
  for (const doc of docs) {
    const next = applyUpdate(structuredClone(doc), update);
    if (same(next, doc)) continue;
    store.replace(next, { session });
    modifiedCount += 1;
  }
  return { matchedCount: docs.length, modifiedCount };
}

class Document {
  constructor(data = {}) {
    const { store } = this.constructor;
    const errors = [];
    const _id = data._id === undefined ? newId() : String(data._id);
    Object.assign(this, { _id, ...castFields(store.fields, data, errors) });
    // Problems are reported by save(), like any other validation.
    Object.defineProperty(this, STATE, { value: { isNew: true, original: {}, errors }, writable: true });
  }

  static hydrate(plain) {
    const doc = Object.create(this.prototype);
    Object.assign(doc, plain);
    Object.defineProperty(doc, STATE, { value: { isNew: false, original: structuredClone(plain) }, writable: true });
    return doc;
  }

  get(path) {
    return path.split('.').reduce((o, k) => o?.[k], this);
  }
  set(values) {
    Object.assign(this, values);
    return this;
  }
  /** Changes are found by comparing, also inside `mixed` fields. */
  markModified() {}
  toObject() {
    return structuredClone(Object.fromEntries(Object.entries(this).filter(([, v]) => v !== undefined)));
  }

  async save({ session } = {}) {
    const { store } = this.constructor;
    assertUsable(store);
    const state = this[STATE];
    let saved;
    if (state.isNew) {
      saved = store.insert({ ...this }, { session });
    } else {
      const changed = Object.keys(store.fields).filter((k) => !same(this[k], state.original[k]));
      if (!changed.length) return this;
      if (store.appendOnly) throw new Error(`${store.name} is append-only`);
      const current = store.docs.get(this._id);
      if (!current || (store.versioned && current.__v !== state.original.__v)) throw new VersionError(store.name, this._id);
      // Only what this copy changed: other fields may have been updated meanwhile.
      const next = { ...current };
      for (const k of changed) next[k] = this[k];
      saved = store.replace(next, { session, bump: true });
    }
    const visible = Object.keys(this);
    for (const [k, v] of Object.entries(structuredClone(saved))) if (state.isNew || visible.includes(k) || store.fields[k]?.select !== false) this[k] = v;
    this[STATE] = { isNew: false, original: this.toObject() };
    return this;
  }

  async deleteOne({ session } = {}) {
    const { store } = this.constructor;
    assertUsable(store);
    if (store.appendOnly) throw new Error(`${store.name} is append-only`);
    write(store, this._id, null, { session });
  }

  // -------------------------------------------------------------------------- static API

  static find(filter, select) {
    return new Query((o) => {
      const from = o.skip ?? 0;
      const docs = sortDocs(matching(this, filter), o.sort).slice(from, o.limit ? from + o.limit : undefined);
      return docs.map((d) => present(this, d, { select, ...o }));
    });
  }
  static findOne(filter, select) {
    return new Query((o) => {
      const [doc] = sortDocs(matching(this, filter), o.sort);
      return doc ? present(this, doc, { select, ...o }) : null;
    });
  }
  static findById(id, select) {
    return id === undefined || id === null ? new Query(() => null) : this.findOne({ _id: String(id) }, select);
  }
  static exists(filter) {
    return new Query(() => {
      const [doc] = matching(this, filter);
      return doc ? { _id: doc._id } : null;
    });
  }
  static countDocuments(filter) {
    return new Query(() => matching(this, filter).length);
  }
  static distinct(field, filter) {
    return new Query(() => [...new Set(matching(this, filter).flatMap((d) => d[field] ?? []))]);
  }

  /** One object → one document; a list → a list of documents. */
  static async create(data, options) {
    if (Array.isArray(data)) return this.insertMany(data, options);
    return new this(data).save(options);
  }
  static async insertMany(list, options) {
    const docs = [];
    for (const data of list) docs.push(await new this(data).save(options));
    return docs;
  }

  static async updateOne(filter, update, options) {
    return updateDocs(this, matching(this, filter).slice(0, 1), update, options);
  }
  static async updateMany(filter, update, options) {
    return updateDocs(this, matching(this, filter), update, options);
  }
  /** Returns the updated document, or null. */
  static findByIdAndUpdate(id, update) {
    return new Query(async (o) => {
      const docs = matching(this, { _id: String(id) });
      if (!docs.length) return null;
      await updateDocs(this, docs, update);
      return present(this, this.store.docs.get(docs[0]._id), o);
    });
  }
  static async deleteOne(filter, { session } = {}) {
    if (this.store.appendOnly) throw new Error(`${this.store.name} is append-only`);
    const [doc] = matching(this, filter);
    if (doc) write(this.store, doc._id, null, { session });
    return { deletedCount: doc ? 1 : 0 };
  }
}

// ---------------------------------------------------------------------------- definition

/**
 * @param name     model name, used by `ref`
 * @param options
 *   fields        see schema.js; `select: false` hides a field, `lazy: true` also keeps it on disk only
 *   hub           Data-Hub collection. Without it the model is stored only on this server
 *   timestamps    adds createdAt / updatedAt
 *   versioned     adds __v: saving a stale copy throws VersionError
 *   stringId      ids are free text (default: 24 hex characters)
 *   unique        list of { fields, where? }
 *   ttl           { field, seconds }: deleted that long after the date in `field`
 *   appendOnly    documents cannot be changed or deleted
 *   publish       { collection, map }: public subset sent to the Data-Hub on every change
 */
export function defineModel(name, { fields: own, hub, timestamps, versioned, stringId, unique = [], ttl, appendOnly = false, publish }) {
  const fields = { ...own };
  if (timestamps) Object.assign(fields, { createdAt: t.date(), updatedAt: t.date() });
  if (versioned) fields.__v = t.number({ hub: 'version', default: 0 });
  const lazy = Object.keys(fields).filter((k) => fields[k].lazy);

  const store = {
    name,
    fields,
    lazy,
    versioned,
    ttl,
    appendOnly,
    publish,
    hubCollection: hub ?? null,
    docs: new Map(),
    uncommitted: new Set(),
    sync: {},
    toHub: (doc) => toHub(fields, doc),
    fromHub: (raw) => fromHub(fields, raw),
    hydrate: (raw) => ({ _id: raw._id, ...castFields(fields, raw, []) }),

    clean(raw) {
      const errors = [];
      let doc = { _id: raw._id, ...castFields(fields, raw, errors) };
      if (!stringId && !isId(doc._id)) errors.push({ path: '_id', message: 'is not a valid id' });
      if (errors.length) throw new ValidationError(name, errors);
      // Same precision in memory as in the Data-Hub (whole seconds).
      if (hub) doc = fromHub(fields, toHub(fields, doc)).doc;
      return doc;
    },
    assertUnique(doc) {
      const previous = store.docs.get(doc._id);
      for (const { fields: keys, where } of unique) {
        if (where && !where(doc)) continue;
        const key = (d) => JSON.stringify(keys.map((k) => d[k] ?? null));
        const mine = key(doc);
        if (previous && key(previous) === mine && (!where || where(previous))) continue;
        for (const other of store.docs.values()) {
          if (other._id !== doc._id && (!where || where(other)) && key(other) === mine) {
            throw new DuplicateKeyError(name, Object.fromEntries(keys.map((k) => [k, doc[k]])));
          }
        }
      }
    },
    /** Validates and writes; returns the complete document, including lazy fields. */
    store(doc, options) {
      const clean = store.clean(doc);
      store.assertUnique(clean);
      const lazyValues = {};
      const kept = { ...clean };
      for (const k of lazy) {
        if (kept[k] !== undefined) lazyValues[k] = kept[k];
        delete kept[k];
      }
      write(store, kept._id, kept, { ...options, lazy: lazyValues });
      return clean;
    },
    insert(raw, options) {
      if (store.docs.has(raw._id)) throw new DuplicateKeyError(name, { _id: raw._id });
      const now = new Date();
      const doc = { ...raw };
      if (timestamps) Object.assign(doc, { createdAt: raw.createdAt ?? now, updatedAt: raw.updatedAt ?? now });
      return store.store(doc, options);
    },
    replace(doc, { bump = false, ...options } = {}) {
      const next = { ...doc };
      if (timestamps) next.updatedAt = new Date();
      if (versioned && bump) next.__v += 1;
      return store.store(next, options);
    },
    /** Rejects malformed ids and turns date text into dates. */
    castFilter(filter) {
      const out = {};
      for (const [path, cond] of Object.entries(filter)) {
        if (path === '_id' && typeof cond === 'string' && !stringId && !isId(cond)) throw new CastError(cond, '_id');
        const type = fields[path]?.type;
        out[path] = (type === 'date' || type === 'day') && typeof cond === 'string' ? new Date(cond) : cond;
      }
      return out;
    },
  };
  if (registry.has(name)) throw new Error(`Model ${name} is already defined`);
  registry.set(name, store);

  return class extends Document {
    static store = store;
    static modelName = name;
  };
}

export { t };
