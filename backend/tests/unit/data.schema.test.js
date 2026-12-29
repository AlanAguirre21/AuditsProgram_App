/** Field casting, validation and the Data-Hub format. */
import { describe, expect, it } from 'vitest';
import { isId, newId } from '../../src/data/ids.js';
import { fromLocalText, toLocalText } from '../../src/data/localTime.js';
import { castFields, fromHub, t, toHub } from '../../src/data/schema.js';
import { registry } from '../../src/data/runtime.js';
import '../../src/models/index.js';

const cast = (fields, source) => {
  const errors = [];
  return { doc: castFields(fields, source, errors), errors: errors.map((e) => e.path) };
};

describe('ids', () => {
  it('are unique, valid and sort in creation order', () => {
    const ids = Array.from({ length: 20_000 }, newId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isId)).toBe(true);
    expect(ids.slice(0, 1000)).toEqual([...ids.slice(0, 1000)].sort());
  });
  it.each([null, undefined, 1, '', 'x'.repeat(24), 'a'.repeat(23), 'a'.repeat(25), { $ne: null }])('rejects %j', (v) => expect(isId(v)).toBe(false));
});

describe('local time (America/Mexico_City)', () => {
  it.each([
    ['2026-01-15T06:00:00Z', '2026-01-15 00:00:00'],
    ['2026-07-15T05:59:59Z', '2026-07-14 23:59:59'], // no summer time since 2022
    ['2021-07-15T05:00:00Z', '2021-07-15 00:00:00'], // summer time
    ['2024-03-01T05:30:00Z', '2024-02-29 23:30:00'],
  ])('%s ↔ %s', (iso, text) => {
    expect(toLocalText(new Date(iso))).toBe(text);
    expect(fromLocalText(text)).toEqual(new Date(iso));
  });
  it('round-trips every hour of a year and flags text that is not a date', () => {
    for (let h = 0; h < 8760; h += 1) {
      const d = new Date(Date.UTC(2026, 0, 1, h, 7, 9));
      expect(fromLocalText(toLocalText(d)).getTime()).toBe(d.getTime());
    }
    expect(Number.isNaN(fromLocalText('mañana').getTime())).toBe(true);
    expect(Number.isNaN(fromLocalText('2026-13-45 99:99:99').getTime())).toBe(true);
  });
});

describe('casting', () => {
  it('trims, lowercases, converts and applies defaults', () => {
    const f = { a: t.string({ trim: true, lowercase: true }), n: t.number(), b: t.boolean(), d: t.day(), list: t.array(t.string(), { default: [] }), x: t.string({ default: 'z' }) };
    const { doc, errors } = cast(f, { a: '  HoLa ', n: '4.5', b: 'true', d: '2026-02-28', unknown: 1 });
    expect(errors).toEqual([]);
    expect(doc).toEqual({ a: 'hola', n: 4.5, b: true, d: new Date('2026-02-28'), list: [], x: 'z' });
  });
  it('reports every problem with its path', () => {
    const f = {
      req: t.string({ required: true }), blank: t.string({ required: true, trim: true }), e: t.string({ enum: ['A'] }), long: t.string({ maxlength: 2 }), text: t.string(),
      min: t.number({ min: 0 }), max: t.number({ max: 1 }), nan: t.number(), b: t.boolean(), d: t.date(), id: t.id('X'), o: t.object({ in: t.number() }), l: t.array(t.number()),
    };
    const { errors } = cast(f, { blank: '  ', e: 'B', long: 'abc', text: { $gt: '' }, min: -1, max: 2, nan: '', b: 'si', d: 'x', id: '1', o: { in: 'x' }, l: [1, 'x'] });
    expect(errors.sort()).toEqual(['b', 'blank', 'd', 'e', 'id', 'l.1', 'long', 'max', 'min', 'nan', 'o.in', 'req', 'text'].sort());
  });
  it('does not share default values or input objects between documents', () => {
    const f = { l: t.array(t.string(), { default: [] }), m: t.mixed() };
    const input = { m: { a: [1] } };
    const a = cast(f, input).doc;
    a.l.push('x');
    a.m.a.push(2);
    expect(cast(f, {}).doc.l).toEqual([]);
    expect(input.m.a).toEqual([1]);
  });
});

describe('Data-Hub format', () => {
  const f = { someName: t.string(), other: t.string({ hub: 'renamed' }), at: t.date(), day: t.day(), nested: t.object({ innerDay: t.day() }), ids: t.array(t.id('X'), { default: [] }) };
  it('uses snake_case, local text dates and null for empty fields', () => {
    const id = newId();
    const doc = { _id: id, someName: 'á', at: new Date('2026-01-15T06:00:00Z'), day: new Date('2026-01-15'), nested: { innerDay: new Date('2026-02-01') }, ids: [id] };
    const hub = toHub(f, doc);
    expect(hub).toEqual({ id, some_name: 'á', renamed: null, at: '2026-01-15 00:00:00', day: '2026-01-15', nested: { inner_day: '2026-02-01' }, ids: [id] });
    expect(fromHub(f, hub)).toEqual({ doc, errors: [] });
  });
  it('reports unusable documents instead of throwing', () => {
    for (const bad of [{ id: 'x' }, { id: newId(), at: 'nunca' }, { id: newId(), ids: ['x'] }, { id: newId(), nested: 'texto' }]) expect(fromHub(f, bad).errors.length).toBeGreaterThan(0);
  });
  it('only sends the agreed collections, and no private field is part of them', () => {
    const shared = [...registry.values()].filter((s) => s.hubCollection);
    expect(shared.map((s) => s.hubCollection).sort()).toEqual(['audit_definitions', 'audit_occurrences', 'change_log', 'evidence', 'groups', 'non_working_days']);
    const names = shared.flatMap((s) => Object.keys(s.fields));
    for (const secret of ['email', 'roles', 'passwordHash', 'codeHash', 'storageKey', 'sha256']) expect(names).not.toContain(secret);
    expect([...registry.values()].filter((s) => s.publish).map((s) => s.publish.collection)).toEqual(['people']);
    expect(registry.get('User').publish.map({ _id: '1', name: 'A', email: 'x', roles: ['ADMIN'] })).toEqual({ id: '1', name: 'A' });
  });
});
