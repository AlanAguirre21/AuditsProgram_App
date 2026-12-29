/**
 * Security of the HTTP API (OWASP API Top 10): sessions, permissions of every route, hostile
 * input, uploads, two-factor codes, headers and data exposure.
 */
import fs from 'node:fs/promises';
import { SignJWT } from 'jose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { env } from '../../src/config/env.js';
import { newId } from '../../src/data/ids.js';
import { Group } from '../../src/models/group.model.js';
import { TwoFactorChallenge } from '../../src/models/twoFactorChallenge.model.js';
import { User } from '../../src/models/user.model.js';
import * as audits from '../../src/services/audits.service.js';
import { hashPassword } from '../../src/services/auth.service.js';
import { signAccessToken } from '../../src/services/auth/token.js';
import { flushNotifications } from '../../src/services/notifications.service.js';
import { todayKey, yearOf } from '../../src/utils/dates.js';
import { startTestDb, stopTestDb } from '../helpers/testDb.js';

const codes = vi.hoisted(() => new Map());
vi.mock('../../src/integrations/teams/twoFactorWorkflow.js', () => ({
  APP_NAME: 'test',
  sendCode: vi.fn(async ({ email, code, purpose }) => {
    codes.set(`${purpose}:${email}`, code);
    return { delivered: true, channel: 'TEST' };
  }),
}));

const PASSWORD = 'Prueba-2026-ok';
const API = '/api/v1';
const users = {};
const tokens = {};
let app;
let occId;
const call = (method, url, token) => {
  const r = request(app)[method](API + url);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};

beforeAll(async () => {
  await startTestDb();
  app = createApp();
  const passwordHash = await hashPassword(PASSWORD);
  for (const [key, roles] of [['admin', ['ADMIN']], ['manager', ['MANAGER']], ['owner', ['OWNER']], ['other', ['OWNER']], ['viewer', ['VIEWER']]]) {
    users[key] = (await User.create({ name: `Usuario ${key}`, email: `${key}@zf.com`, roles, passwordHash })).toObject();
    tokens[key] = await signAccessToken(users[key]);
  }
  const group = await Group.create({ name: 'Equipo', memberIds: [users.owner._id] });
  const year = yearOf(todayKey());
  const def = await audits.create(
    { code: 1, year, category: 'CSR', name: 'Auditoría', standard: 'X', requiredBy: ['GM'], ownerGroupId: group._id, defaultOwnerUserId: users.owner._id, executor: { type: 'INTERNAL', name: 'E' }, occurrences: [{ dueDate: `${year}-12-30` }] },
    users.admin,
  );
  occId = def.occurrences[0]._id;
});
afterAll(async () => {
  await flushNotifications();
  await stopTestDb();
  await fs.rm(env.LOCAL_STORAGE_PATH, { recursive: true, force: true });
});

/** Every route declared by the app, so a new one cannot be forgotten here. */
async function allRoutes() {
  const mounts = { users: 'users', groups: 'groups', audits: 'audits', occurrences: 'occurrences', evidence: 'evidence', program: 'program', reports: 'reports', calendar: 'calendar', imports: 'imports', changelog: 'changelog', settings: 'settings', notifications: 'notifications', otto: 'otto' };
  const list = [];
  const add = (router, base) => {
    for (const layer of router.stack) {
      for (const m of Object.keys(layer.route?.methods ?? {})) list.push([m, base + layer.route.path.replace(':year', '2026').replace(/:\w+/g, newId()).replace(/\/$/, '')]);
    }
  };
  for (const [file, base] of Object.entries(mounts)) add((await import(`../../src/routes/${file}.routes.js`)).default, `/${base}`);
  add((await import('../../src/routes/occurrences.routes.js')).validationsRouter, '/validations');
  return list;
}

describe('sessions', () => {
  it('no route answers without a session', async () => {
    const routes = await allRoutes();
    expect(routes.length).toBeGreaterThan(60);
    for (const [m, url] of routes) expect((await call(m, url)).status, `${m} ${url}`).toBe(401);
    for (const [m, url] of [['get', '/auth/me'], ['post', '/auth/change-password']]) expect((await call(m, url)).status).toBe(401);
  });

  it('refuses forged, altered, foreign and expired tokens', async () => {
    const key = new TextEncoder().encode(env.JWT_SECRET);
    const make = ({ secret = key, iss = 'audits-program', aud = 'audits-program-web', exp = '1h', sub = users.admin._id } = {}) =>
      new SignJWT({ ver: 0 }).setProtectedHeader({ alg: 'HS256' }).setSubject(sub).setIssuer(iss).setAudience(aud).setIssuedAt().setExpirationTime(exp).sign(secret);
    expect((await call('get', '/auth/me', await make())).status).toBe(200); // the helper itself is right
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const [h, p, s] = tokens.viewer.split('.');
    const payload = JSON.parse(Buffer.from(p, 'base64url'));
    const bad = {
      'other secret': await make({ secret: new TextEncoder().encode('x'.repeat(40)) }),
      'other issuer': await make({ iss: 'otra-app' }),
      'other audience': await make({ aud: 'otra-app' }),
      expired: await make({ exp: Math.floor(Date.now() / 1000) - 10 }),
      'alg none': `${b64({ alg: 'none' })}.${b64({ ...payload, sub: users.admin._id })}.`,
      'user swapped': [h, b64({ ...payload, sub: users.admin._id }), s].join('.'),
      'unknown user': await make({ sub: newId() }),
      garbage: 'abc.def.ghi',
    };
    for (const [name, token] of Object.entries(bad)) expect((await call('get', '/auth/me', token)).status, name).toBe(401);
    expect((await request(app).get(`${API}/auth/me`).set('Authorization', tokens.admin)).status).toBe(401);
    expect((await request(app).get(`${API}/auth/me?token=${tokens.admin}`)).status).toBe(401);
  });

  it('stops working when the account is disabled or the password changes', async () => {
    const u = (await User.create({ name: 'Temporal', email: 'temp@zf.com', roles: ['ADMIN'], passwordHash: await hashPassword(PASSWORD) })).toObject();
    const old = await signAccessToken(u);
    const changed = await call('post', '/auth/change-password', old).send({ currentPassword: PASSWORD, newPassword: 'Otra-clave-2026' });
    expect(changed.status).toBe(200);
    expect((await call('get', '/auth/me', old)).status).toBe(401);
    const fresh = changed.body.data.token;
    expect((await call('get', '/users', fresh)).status).toBe(200);
    await call('patch', `/users/${u._id}`, tokens.admin).send({ roles: ['VIEWER'] });
    expect((await call('get', '/users', fresh)).status).toBe(403); // roles apply at once
    await call('patch', `/users/${u._id}`, tokens.admin).send({ active: false });
    expect((await call('get', '/auth/me', fresh)).status).toBe(401);
  });
});

describe('permissions', () => {
  // What someone without the ADMIN role can write: their own profile, questions to OTTO, and the
  // occurrence actions that check the owner (tested below).
  const OPEN_WRITES = [/^\/users\/me/, /^\/otto\/questions$/, /^\/occurrences\/\w+\/(complete|evidence|reschedule-request)$/, /^\/evidence\/\w+$/];
  const ADMIN_READS = [/^\/users$/, /^\/users\/[a-f\d]{24}$/, /^\/changelog/, /^\/settings/, /^\/notifications/, /^\/imports/, /^\/validations/, /^\/otto\/admin/];

  it.each(['viewer', 'owner', 'manager'])('%s cannot use any administrator route', async (role) => {
    let checked = 0;
    for (const [m, url] of await allRoutes()) {
      const restricted = m === 'get' ? ADMIN_READS.some((r) => r.test(url)) : !OPEN_WRITES.some((r) => r.test(url));
      if (!restricted) continue;
      const res = await call(m, url, tokens[role]).send(m === 'get' ? undefined : {});
      expect([403, 404], `${role} ${m} ${url} → ${res.status}`).toContain(res.status);
      if (!url.startsWith('/otto')) expect(res.status, `${role} ${m} ${url}`).toBe(403);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('reports and people search are for managers and administrators', async () => {
    for (const url of ['/reports/compliance?year=2026', '/reports/export/program.xlsx?year=2026', '/reports/export/program.pdf?year=2026', '/users/lookup']) {
      for (const role of ['viewer', 'owner']) expect((await call('get', url, tokens[role])).status, `${role} ${url}`).toBe(403);
      for (const role of ['manager', 'admin']) expect((await call('get', url, tokens[role])).status, `${role} ${url}`).toBe(200);
    }
  });

  it('nobody acts on the audit of someone else', async () => {
    const body = { performedAt: todayKey(), findings: { major: 0, minor: 0, observations: 0 } };
    for (const role of ['other', 'viewer', 'manager']) {
      expect((await call('post', `/occurrences/${occId}/complete`, tokens[role]).send(body)).status, role).toBe(403);
      expect((await call('post', `/occurrences/${occId}/evidence`, tokens[role]).attach('files', Buffer.from('x'), { filename: 'a.pdf', contentType: 'application/pdf' })).status, role).toBe(403);
      expect((await call('post', `/occurrences/${occId}/reschedule-request`, tokens[role]).send({ requestedDate: todayKey(), reason: 'Un motivo suficientemente largo' })).status, role).toBe(403);
      expect((await call('get', `/occurrences/${occId}/notifications`, tokens[role])).status, role).toBe(403);
    }
    const up = await call('post', `/occurrences/${occId}/evidence`, tokens.owner).attach('files', Buffer.from('x'), { filename: 'a.pdf', contentType: 'application/pdf' });
    expect(up.status).toBe(201);
    expect((await call('delete', `/evidence/${up.body.data[0]._id}`, tokens.other)).status).toBe(403);
  });

  it('nobody gives themselves roles', async () => {
    const reg = await call('post', '/auth/register').send({ name: 'Listo Vivo', email: 'listo@zf.com', password: PASSWORD, roles: ['ADMIN'], active: true, isQualitySupervisor: true });
    expect(reg.status).toBe(201);
    expect(reg.body.data).toMatchObject({ roles: ['VIEWER'], isQualitySupervisor: false });
    for (const extra of [{ roles: ['ADMIN'] }, { email: 'admin@zf.com' }, { passwordHash: 'x' }, { sessionVersion: 0 }, { isQualitySupervisor: true }]) {
      expect((await call('patch', '/users/me', tokens.viewer).send(extra)).status, JSON.stringify(extra)).toBe(400);
    }
    await call('patch', '/users/me', tokens.viewer).set('Content-Type', 'application/json').send('{"name":"Usuario viewer","__proto__":{"roles":["ADMIN"]},"constructor":{"prototype":{"roles":["ADMIN"]}}}');
    expect({}.roles).toBeUndefined();
    expect((await User.findById(users.viewer._id)).roles).toEqual(['VIEWER']);
  });
});

describe('hostile input', () => {
  it('objects where text is expected do not become queries', async () => {
    for (const body of [{ email: { $ne: null }, password: { $ne: null } }, { email: 'admin@zf.com', password: { $gt: '' } }, { email: ['admin@zf.com'], password: 'x' }, [], 'x', null]) {
      expect((await call('post', '/auth/login').set('Content-Type', 'application/json').send(JSON.stringify(body))).status, JSON.stringify(body)).toBe(400);
    }
    expect((await call('get', '/occurrences?ownerUserId[$ne]=x&status[$ne]=REALIZADA', tokens.viewer)).status).toBe(200); // ignored
    expect((await call('get', '/occurrences?ownerUserId=x', tokens.viewer)).status).toBe(400);
  });

  it('odd values never cause a server error', async () => {
    const odd = ['%00', '..%2f..%2fetc%2fpasswd', "'%20OR%201=1--", '%7B%22$gt%22:%22%22%7D', '(((((', '%5B%5Ea-z%5D*', '-1', '1e999', 'NaN', '__proto__', '%F0%9F%98%80', 'a'.repeat(500)];
    const paths = ['/occurrences/X', '/audits/X', '/evidence/X/download', '/program/X', '/groups/X', '/users/X', '/audits?q=X', '/users?q=X', '/users?sort=X', '/occurrences?sort=X&page=X&limit=X', '/occurrences?year=X', '/changelog?entityId=X', '/changelog?page=X', '/reports/dashboard?year=X', '/reports/compliance?year=X&groupBy=X', '/calendar?year=X', '/users/lookup?q=X', '/notifications/log?page=X', '/otto/admin/questions?page=X'];
    for (const p of paths) for (const v of odd) {
      const url = p.replaceAll('X', v);
      expect((await call('get', url, tokens.admin)).status, url).toBeLessThan(500);
    }
    expect((await request(app).get(`${API}/audits/%E0%A4%A`).set('Authorization', `Bearer ${tokens.admin}`)).status, 'broken escape').toBeLessThan(500);
  });

  it('a slow regular expression in a search is taken as plain text', async () => {
    const started = Date.now();
    expect((await call('get', `/audits?q=${encodeURIComponent('(a+)+$')}`, tokens.viewer)).body.data).toEqual([]);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('broken and huge bodies get a clear answer', async () => {
    expect((await call('post', '/auth/login').set('Content-Type', 'application/json').send('{"a":')).status).toBe(400);
    expect((await call('post', '/auth/login').send({ email: 'a@zf.com', password: 'x'.repeat(1_100_000) })).status).toBe(413);
    const res = await call('get', '/no-existe', tokens.admin);
    expect(res.status).toBe(404);
    expect(JSON.stringify(res.body)).not.toMatch(/node_modules|\.js:/);
  });
});

describe('files', () => {
  const send = (name, contentType, content = Buffer.from('x')) => call('post', `/occurrences/${occId}/evidence`, tokens.owner).attach('files', content, { filename: name, contentType });

  it('only accepts the listed types', async () => {
    for (const [name, type] of [['virus.exe', 'application/octet-stream'], ['pagina.html', 'text/html'], ['dibujo.svg', 'image/svg+xml'], ['reporte.pdf', 'text/html'], ['reporte.pdf.exe', 'application/pdf'], ['sin-extension', 'application/pdf'], ['macro.xlsm', 'application/octet-stream']]) {
      expect((await send(name, type)).status, name).toBe(415);
    }
  });

  it('limits size and number', async () => {
    expect((await send('grande.pdf', 'application/pdf', Buffer.alloc(env.maxFileSizeBytes + 1))).status).toBe(413);
    const many = call('post', `/occurrences/${occId}/evidence`, tokens.owner);
    for (let i = 0; i < 11; i += 1) many.attach('files', Buffer.from('x'), { filename: `${i}.pdf`, contentType: 'application/pdf' });
    expect((await many).status).toBe(400);
    expect((await call('post', `/occurrences/${occId}/evidence`, tokens.owner).field('a', 'b')).status).toBe(400);
  });

  it('a hostile name neither leaves the folder nor breaks the download', async () => {
    for (const name of ['..\\..\\..\\fuera.pdf', '../../../fuera.pdf', 'a"; filename="b.pdf', 'Evaluación ñ 😀.pdf', '<img src=x onerror=alert(1)>.pdf']) {
      const up = await send(name, 'application/pdf', Buffer.from('contenido'));
      expect(up.status, name).toBe(201);
      expect(up.body.data[0]).not.toHaveProperty('storageKey');
      const down = await call('get', `/evidence/${up.body.data[0]._id}/download`, tokens.viewer).buffer();
      expect(down.status).toBe(200);
      expect(down.headers['content-disposition']).toMatch(/^attachment; filename\*=UTF-8''[^\s"<>;\\/]+$/);
      expect(down.headers['x-content-type-options']).toBe('nosniff');
    }
    await expect(fs.access('fuera.pdf')).rejects.toThrow();
  });
});

describe('two-factor codes', () => {
  const start = async (email) => (await call('post', '/auth/login').send({ email, password: PASSWORD })).body.data.challengeId;
  const verify = (challengeId, code) => call('post', '/auth/2fa/verify').send({ challengeId, code });
  const wrong = (email) => (codes.get(`LOGIN:${email}`) === '000000' ? '111111' : '000000');

  it('cannot be guessed, not even with many attempts at once', async () => {
    const id = await start('owner@zf.com');
    const results = await Promise.all(Array.from({ length: 30 }, () => verify(id, wrong('owner@zf.com'))));
    expect(results.every((r) => r.status === 400 || r.status === 429)).toBe(true);
    expect((await TwoFactorChallenge.findById(id)).attempts).toBeLessThanOrEqual(env.TWO_FACTOR_MAX_ATTEMPTS);
    expect((await verify(id, codes.get('LOGIN:owner@zf.com'))).status).toBe(429); // blocked even with the right one
  });

  it('works once, only for its own login, and not after a newer one', async () => {
    const first = await start('viewer@zf.com');
    const firstCode = codes.get('LOGIN:viewer@zf.com');
    const second = await start('viewer@zf.com');
    expect((await verify(first, firstCode)).status).toBe(400);
    const code = codes.get('LOGIN:viewer@zf.com');
    const both = await Promise.all([verify(second, code), verify(second, code)]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 400]);
    const other = await start('manager@zf.com');
    if (codes.get('LOGIN:manager@zf.com') !== code) expect((await verify(other, code)).status).toBe(400);
  });

  it('expires', async () => {
    const id = await start('manager@zf.com');
    await TwoFactorChallenge.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await verify(id, codes.get('LOGIN:manager@zf.com'))).status).toBe(400);
  });

  it('is stored as a hash and never returned', async () => {
    const res = await call('post', '/auth/login').send({ email: 'admin@zf.com', password: PASSWORD });
    const code = codes.get('LOGIN:admin@zf.com');
    expect(res.text).not.toContain(`"${code}"`);
    expect((await TwoFactorChallenge.findById(res.body.data.challengeId)).codeHash).not.toContain(code);
  });

  it('password recovery does not tell which accounts exist', async () => {
    const [a, b] = [await call('post', '/auth/forgot-password').send({ email: 'admin@zf.com' }), await call('post', '/auth/forgot-password').send({ email: 'nadie@zf.com' })];
    expect([a.status, a.text]).toEqual([b.status, b.text]);
  });
});

describe('exposure', () => {
  it('no answer contains password hashes or internal paths', async () => {
    for (const url of ['/auth/me', '/users', `/users/${users.admin._id}`, '/users/lookup', '/occurrences', `/occurrences/${occId}`, '/changelog', '/settings', '/groups', '/audits']) {
      const res = await call('get', url, tokens.admin);
      expect(res.status, url).toBe(200);
      expect(res.text, url).not.toMatch(/passwordHash|codeHash|storageKey|\$2[aby]\$/);
    }
  });

  it('sends the protection headers and only lets the app’s own site read answers', async () => {
    const res = await request(app).get(`${API}/health`).set('Origin', 'http://sitio-ajeno.test');
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toMatch(/script-src 'self'/);
    const own = await request(app).get(`${API}/health`).set('Origin', env.corsOrigins[0]);
    expect(own.headers['access-control-allow-origin']).toBe(env.corsOrigins[0]);
  });
});
