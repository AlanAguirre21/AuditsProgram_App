/**
 * Field definitions: casting, defaults, validation, and conversion to/from the Data-Hub format
 * (snake_case names, dates as local text).
 */
import { toDateKey } from '../utils/dates.js';
import { isId } from './ids.js';
import { fromLocalText, toLocalText } from './localTime.js';

const type = (name) => (options = {}) => ({ type: name, ...options });
export const t = {
  string: type('string'),
  number: type('number'),
  boolean: type('boolean'),
  /** Moment in time. */
  date: type('date'),
  /** Calendar date (UTC midnight in memory, 'YYYY-MM-DD' in the Data-Hub). */
  day: type('day'),
  /** Free-form JSON. */
  mixed: type('mixed'),
  id: (ref, options = {}) => ({ type: 'id', ref, ...options }),
  array: (of, options = {}) => ({ type: 'array', of, ...options }),
  object: (fields, options = {}) => ({ type: 'object', fields, ...options }),
};

const hasDefaults = (spec) => spec.default !== undefined || (spec.type === 'object' && Object.values(spec.fields).some(hasDefaults));

function castScalar(spec, v, fail) {
  switch (spec.type) {
    case 'string': {
      if (typeof v === 'object') return fail('must be text');
      let s = String(v);
      if (spec.trim) s = s.trim();
      if (spec.lowercase) s = s.toLowerCase();
      if (spec.required && s === '') return fail('is required');
      if (spec.enum && !spec.enum.includes(s)) return fail(`"${s}" is not allowed`);
      if (spec.maxlength && s.length > spec.maxlength) return fail(`is longer than ${spec.maxlength}`);
      return s;
    }
    case 'number': {
      const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
      if (!Number.isFinite(n)) return fail('must be a number');
      if (spec.min !== undefined && n < spec.min) return fail(`is less than ${spec.min}`);
      if (spec.max !== undefined && n > spec.max) return fail(`is more than ${spec.max}`);
      return n;
    }
    case 'boolean':
      if (v === true || v === 'true') return true;
      if (v === false || v === 'false') return false;
      return fail('must be true or false');
    case 'date':
    case 'day': {
      const d = v instanceof Date ? new Date(v) : typeof v === 'string' || typeof v === 'number' ? new Date(v) : new Date(NaN);
      return Number.isNaN(d.getTime()) ? fail('is not a valid date') : d;
    }
    case 'id': {
      const id = String(v?._id ?? v);
      return isId(id) ? id : fail(`"${id}" is not a valid id`);
    }
    default:
      throw new Error(`Unknown field type ${spec.type}`);
  }
}

function castValue(spec, value, path, errors) {
  let v = value;
  if (v === undefined) {
    if (spec.default !== undefined) v = typeof spec.default === 'function' ? spec.default() : structuredClone(spec.default);
    else if (hasDefaults(spec)) v = {};
  }
  const fail = (message) => void errors.push({ path, message });
  if (v === undefined || v === null) {
    if (spec.required) fail('is required');
    return v;
  }
  if (spec.type === 'mixed') return JSON.parse(JSON.stringify(v));
  if (spec.type === 'array') {
    const list = (Array.isArray(v) ? v : [v]).map((x, i) => castValue(spec.of, x, `${path}.${i}`, errors));
    if (spec.validate && !spec.validate(list)) fail(spec.message ?? 'is not valid');
    return list;
  }
  if (spec.type === 'object') {
    if (typeof v !== 'object' || Array.isArray(v)) return fail('must be an object');
    return castFields(spec.fields, v, errors, `${path}.`);
  }
  return castScalar(spec, v, fail);
}

/** Returns a clean copy of `source` with only the known fields. Problems are added to `errors`. */
export function castFields(fields, source, errors, prefix = '') {
  const out = {};
  for (const [name, spec] of Object.entries(fields)) {
    const v = castValue(spec, source[name], prefix + name, errors);
    if (v !== undefined) out[name] = v;
  }
  return out;
}

// ---------------------------------------------------------------------------- Data-Hub format

const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const hubKey = (name, spec) => spec.hub ?? snake(name);

function toHubValue(spec, v) {
  if (v === undefined || v === null) return null;
  if (spec.type === 'date') return toLocalText(v);
  if (spec.type === 'day') return toDateKey(v);
  if (spec.type === 'array') return v.map((x) => toHubValue(spec.of, x));
  if (spec.type === 'object') {
    return Object.fromEntries(Object.entries(spec.fields).filter(([k]) => v[k] !== undefined).map(([k, s]) => [hubKey(k, s), toHubValue(s, v[k])]));
  }
  return v;
}

/** Every field is always sent (null when empty): the Data-Hub keeps the old value of missing ones. */
export function toHub(fields, doc) {
  const out = { id: doc._id };
  for (const [name, spec] of Object.entries(fields)) out[hubKey(name, spec)] = toHubValue(spec, doc[name]);
  return out;
}

function fromHubValue(spec, v) {
  if (v === undefined) return undefined;
  if (v === null) return spec.default === null ? null : undefined;
  if (spec.type === 'date') return typeof v === 'string' ? fromLocalText(v) : v;
  if (spec.type === 'day') return typeof v === 'string' ? new Date(v.length === 10 ? `${v}T00:00:00.000Z` : v) : v;
  if (spec.type === 'array') return Array.isArray(v) ? v.map((x) => fromHubValue(spec.of, x)) : v;
  if (spec.type === 'object') {
    if (typeof v !== 'object' || Array.isArray(v)) return v;
    return Object.fromEntries(Object.entries(spec.fields).map(([k, s]) => [k, fromHubValue(s, v[hubKey(k, s)])]));
  }
  return v;
}

/** Data-Hub document → app document. `errors` lists what makes it unusable. */
export function fromHub(fields, hubDoc) {
  const errors = [];
  if (!isId(hubDoc.id)) errors.push({ path: 'id', message: 'is not a valid id' });
  const raw = Object.fromEntries(Object.entries(fields).map(([k, s]) => [k, fromHubValue(s, hubDoc[hubKey(k, s)])]));
  return { doc: { _id: hubDoc.id, ...castFields(fields, raw, errors) }, errors };
}
