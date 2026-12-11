/**
 * OTTO's log of unanswered questions: anonymous, masked, rate-limited, admin-only review.
 */
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { connectDb } from '../../src/config/db.js';
import { hashPassword } from '../../src/modules/auth/auth.service.js';
import { maskPersonalData } from '../../src/modules/otto/otto.routes.js';
import { OttoQuestion } from '../../src/modules/otto/ottoQuestion.model.js';
import { User } from '../../src/modules/users/user.model.js';

const codes = vi.hoisted(() => new Map());
vi.mock('../../src/integrations/teams/twoFactorWorkflow.js', () => ({
  APP_NAME: 'test',
  sendCode: vi.fn(async ({ email, code }) => {
    codes.set(email, code);
    return { delivered: true };
  }),
}));

const PASSWORD = 'Prueba-2026-ok';
let app;
const t = {};
const auth = (who) => ({ Authorization: `Bearer ${t[who]}` });

async function login(email) {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  const v = await request(app).post('/api/v1/auth/2fa/verify').send({ challengeId: res.body.data.challengeId, code: codes.get(email) });
  return v.body.data.token;
}

beforeAll(async () => {
  await connectDb(process.env.MONGO_URI);
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  app = createApp();
  const hash = await hashPassword(PASSWORD);
  await User.create([
    { name: 'Admin', email: 'admin@zf.com', roles: ['ADMIN'], passwordHash: hash },
    { name: 'Consulta', email: 'viewer@zf.com', roles: ['VIEWER'], passwordHash: hash },
    { name: 'Responsable', email: 'owner@zf.com', roles: ['OWNER'], passwordHash: hash },
  ]);
  for (const [k, e] of [['admin', 'admin@zf.com'], ['viewer', 'viewer@zf.com'], ['owner', 'owner@zf.com']]) t[k] = await login(e);
});

afterAll(async () => {
  await mongoose.connection.db.dropDatabase();
  await mongoose.disconnect();
});

describe('maskPersonalData', () => {
  it('hides numbers of 4+ digits and emails, keeps short numbers', () => {
    expect(maskPersonalData('mi nip es 1234 y mi correo ana.p@zf.com')).toBe('mi nip es [número] y mi correo [correo]');
    expect(maskPersonalData('empleado 12-34-56')).toBe('empleado [número]');
    expect(maskPersonalData('auditoria 15 de 2026')).toBe('auditoria 15 de [número]');
    expect(maskPersonalData('D+3 y 7 dias')).toBe('D+3 y 7 dias');
  });
});

describe('OTTO questions API', () => {
  it('requires a session', async () => {
    const res = await request(app).post('/api/v1/otto/questions').send({ text: 'hola', result: 'no_match' });
    expect(res.status).toBe(401);
  });

  it('stores the question anonymously and masked again on the server', async () => {
    const res = await request(app)
      .post('/api/v1/otto/questions')
      .set(auth('viewer'))
      .send({ text: 'cual es el menu del comedor, mi numero es 556677', result: 'no_match', route: '/occurrences/:id', lang: 'es' });
    expect(res.status, JSON.stringify(res.body)).toBe(204);
    const doc = await OttoQuestion.findOne().lean();
    expect(doc.text).toBe('cual es el menu del comedor, mi numero es [número]');
    expect(doc.route).toBe('/occurrences/:id');
    expect(doc.reviewed).toBe(false);
    // Nothing identifies who asked.
    expect(Object.keys(doc)).not.toEqual(expect.arrayContaining(['userId', 'user', 'email']));
  });

  it('rejects invalid bodies', async () => {
    const res = await request(app).post('/api/v1/otto/questions').set(auth('viewer')).send({ text: '', result: 'other' });
    expect(res.status).toBe(400);
  });

  it('answers 404 to non-admins on the admin endpoints', async () => {
    const id = (await OttoQuestion.findOne().lean())._id;
    expect((await request(app).get('/api/v1/otto/admin/questions').set(auth('viewer'))).status).toBe(404);
    expect((await request(app).post(`/api/v1/otto/admin/questions/${id}/review`).set(auth('owner')).send({})).status).toBe(404);
  });

  it('lets an admin list and review questions', async () => {
    let res = await request(app).get('/api/v1/otto/admin/questions?state=pending').set(auth('admin'));
    expect(res.status).toBe(200);
    expect(res.body.meta.pending).toBe(1);
    const id = res.body.data[0]._id;

    res = await request(app).post(`/api/v1/otto/admin/questions/${id}/review`).set(auth('admin')).send({ reviewed: true });
    expect(res.status).toBe(200);
    expect(res.body.data.reviewed).toBe(true);

    res = await request(app).get('/api/v1/otto/admin/questions?state=reviewed').set(auth('admin'));
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].reviewedBy.name).toBe('Admin');
    expect(res.body.meta.pending).toBe(0);

    res = await request(app).post(`/api/v1/otto/admin/questions/${id}/review`).set(auth('admin')).send({ reviewed: false });
    expect(res.body.data.reviewed).toBe(false);
  });

  it('limits each user to 20 questions every 10 minutes', async () => {
    const send = () => request(app).post('/api/v1/otto/questions').set(auth('owner')).send({ text: 'pregunta', result: 'no_match' });
    for (let i = 0; i < 20; i++) expect((await send()).status).toBe(204);
    expect((await send()).status).toBe(429);
    // Another user is not affected.
    expect((await request(app).post('/api/v1/otto/questions').set(auth('admin')).send({ text: 'x', result: 'no_match' })).status).toBe(204);
  });

  it('expires questions after 180 days (TTL index)', async () => {
    const indexes = await OttoQuestion.collection.indexes();
    const ttl = indexes.find((i) => i.key.createdAt === 1 && i.expireAfterSeconds != null);
    expect(ttl.expireAfterSeconds).toBe(180 * 24 * 3600);
  });
});
