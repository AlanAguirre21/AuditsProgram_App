/** Filters, sorting, projections and updates over plain documents. */
import { describe, expect, it } from 'vitest';
import { applyUpdate, compileFilter, parseSelect, sortDocs } from '../../src/data/query.js';

const D = (s) => new Date(s);
const docs = [
  { _id: '1', n: 1, s: 'Alfa', d: D('2026-01-01'), tags: ['GM', 'Ford'], o: { x: 1 }, list: [{ k: 1 }, { k: 2 }] },
  { _id: '2', n: 5, s: 'beta', d: D('2026-06-01'), tags: [], o: { x: null } },
  { _id: '3', n: 5, s: 'Ávila (x)', d: null, tags: ['VW'] },
];
const ids = (filter) => docs.filter(compileFilter(filter)).map((d) => d._id).join('');

describe('filters', () => {
  it.each([
    [{}, '123'],
    [{ n: 5 }, '23'],
    [{ n: { $gt: 1, $lte: 5 } }, '23'],
    [{ n: { $ne: 5 } }, '1'],
    [{ n: { $in: [1, 9] } }, '1'],
    [{ n: { $nin: [1] } }, '23'],
    [{ d: D('2026-01-01') }, '1'],
    [{ d: { $gte: D('2026-02-01') } }, '2'], // null never matches a range
    [{ d: { $lt: D('2027-01-01') } }, '12'],
    [{ d: null }, '3'],
    [{ missing: null }, '123'],
    [{ tags: 'GM' }, '1'],
    [{ tags: { $in: ['VW', 'GM'] } }, '13'],
    [{ tags: { $ne: 'GM' } }, '23'],
    [{ tags: null }, ''],
    [{ 'o.x': 1 }, '1'],
    [{ 'o.x': null }, '23'],
    [{ 'list.k': 2 }, '1'],
    [{ s: { $regex: 'ALFA', $options: 'i' } }, '1'],
    [{ $or: [{ n: 1 }, { tags: 'VW' }] }, '13'],
    [{ $and: [{ n: 5 }, { s: 'beta' }] }, '2'],
    [{ n: 5, $or: [{ s: 'beta' }] }, '2'],
    [{ n: '5' }, ''], // no implicit conversion
    [{ n: { $gt: '0' } }, ''],
  ])('%j → %s', (filter, expected) => expect(ids(filter)).toBe(expected));

  it('refuses unknown operators instead of matching everything', () => {
    for (const f of [{ $where: '1' }, { n: { $where: '1' } }, { n: { $exists: true } }]) expect(() => compileFilter(f)).toThrow(/Unsupported/);
  });
});

describe('sort, select and update', () => {
  const order = (spec) => sortDocs(docs, spec).map((d) => d._id).join('');
  it('sorts with ties in creation order and empty values first', () => {
    expect(order({ n: 1 })).toBe('123');
    expect(order({ n: -1 })).toBe('321');
    expect(order({ d: 1 })).toBe('312');
    expect(order({ n: -1, s: 1 })).toBe('231');
    expect(docs.map((d) => d._id).join('')).toBe('123');
  });
  it('reads selections', () => {
    expect(parseSelect('a b +c')).toEqual({ only: new Set(['a', 'b', '_id']), plus: new Set(['c']) });
    expect(parseSelect('+c').only).toBeNull();
    expect(parseSelect({ a: 1 }).only).toEqual(new Set(['a', '_id']));
  });
  it('applies updates', () => {
    const d = applyUpdate({ a: 1, l: ['x', 'y'], o: {} }, { $set: { 'o.p.q': 2, b: 3 }, $inc: { a: 2, c: 1 }, $push: { l: { $each: ['z'] } }, plain: 1 });
    expect(d).toEqual({ a: 3, b: 3, c: 1, l: ['x', 'y', 'z'], o: { p: { q: 2 } }, plain: 1 });
    expect(applyUpdate({ l: ['x', 'y', 'x'] }, { $pull: { l: 'x' } }).l).toEqual(['y']);
    expect(() => applyUpdate({}, { $rename: { a: 'b' } })).toThrow(/Unsupported/);
  });
});
