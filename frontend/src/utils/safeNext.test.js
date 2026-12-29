import { describe, expect, it } from 'vitest';
import { safeNext } from './safeNext.js';

describe('safeNext', () => {
  it.each(['/', '/reports?year=2026', '/occurrences/abc#historial', '/admin/users?q=a%2Fb'])('keeps %s', (v) => expect(safeNext(v)).toBe(v));
  it.each([null, undefined, '', '//example.com', '/\\example.com', '/\t/example.com', 'https://example.com', 'javascript:alert(1)', 'reports', '//'])('%j becomes the home page', (v) => expect(safeNext(v)).toBe('/'));
});
