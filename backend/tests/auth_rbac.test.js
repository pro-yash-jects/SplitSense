import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import Database from 'better-sqlite3';
import { createApp } from '../src/app.js';

describe('Authentication, RBAC, Idempotency & Recurring Bills', () => {
  let app;
  let db;

  beforeEach(() => {
    ({ app, db } = createApp({
      dbPath: ':memory:',
      seedDemo: true,
      rateLimitMax: 50,
    }));
  });

  afterEach(() => {
    db.close();
  });

  it('blocks unauthenticated requests to protected endpoints with 401', async () => {
    const gRes = await request(app).get('/api/v1/groups');
    expect(gRes.status).toBe(401);
    expect(gRes.body.error.code).toBe('UNAUTHORIZED');

    const legacyRes = await request(app).get('/debts');
    expect(legacyRes.status).toBe(401);
  });

  it('supports registration, cookie + bearer login, duplicate email 409, and logout', async () => {
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Jordan Rivera',
      email: 'jordan@example.com',
      password: 'StrongPassword1!',
    });
    expect(reg.status).toBe(201);
    expect(reg.body.user.email).toBe('jordan@example.com');
    expect(reg.headers['set-cookie']?.[0]).toContain('splitsense_token=');

    const dup = await request(app).post('/api/v1/auth/register').send({
      name: 'Jordan 2',
      email: 'JORDAN@example.com',
      password: 'StrongPassword1!',
    });
    expect(dup.status).toBe(409);

    const badPass = await request(app).post('/api/v1/auth/login').send({
      email: 'jordan@example.com',
      password: 'WrongPassword',
    });
    expect(badPass.status).toBe(401);

    const agent = request.agent(app);
    const login = await agent.post('/api/v1/auth/login').send({
      email: 'jordan@example.com',
      password: 'StrongPassword1!',
    });
    expect(login.status).toBe(200);

    const me = await agent.get('/api/v1/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('jordan@example.com');

    await agent.post('/api/v1/auth/logout').expect(204);
    const meAfter = await agent.get('/api/v1/auth/me');
    expect(meAfter.body.user).toBeNull();
  });

  it('enforces sliding-window rate limiting on login/register', async () => {
    const limitedApp = createApp({
      dbPath: ':memory:',
      seedDemo: false,
      rateLimitMax: 3,
      rateLimitWindowMs: 60_000,
    });

    try {
      for (let i = 0; i < 3; i += 1) {
        const res = await request(limitedApp.app).post('/api/v1/auth/login').send({
          email: 'nobody@example.com',
          password: 'password123',
        });
        expect(res.status).toBe(401);
      }
      const blocked = await request(limitedApp.app).post('/api/v1/auth/login').send({
        email: 'nobody@example.com',
        password: 'password123',
      });
      expect(blocked.status).toBe(429);
      expect(blocked.body.error.code).toBe('RATE_LIMITED');
      expect(blocked.headers['retry-after']).toBeDefined();
    } finally {
      limitedApp.db.close();
    }
  });

  it('enforces group scoping, RBAC roles, invite code joining, and ownership rules', async () => {
    const aaravLogin = await request(app).post('/api/v1/auth/demo').send({ account: 'aarav' });
    const mayaLogin = await request(app).post('/api/v1/auth/demo').send({ account: 'maya' });
    const outsiderReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Charlie Outsider',
      email: 'charlie@example.com',
      password: 'Password123!',
    });

    const aaravAuth = `Bearer ${aaravLogin.body.token}`;
    const mayaAuth = `Bearer ${mayaLogin.body.token}`;
    const charlieAuth = `Bearer ${outsiderReg.body.token}`;

    const aaravGroups = await request(app).get('/api/v1/groups').set('Authorization', aaravAuth);
    const tahoeId = aaravGroups.body.groups[0].id;
    const inviteCode = aaravGroups.body.groups[0].inviteCode;
    expect(inviteCode).toMatch(/^SS-/);

    // Outsider cannot read Aarav's group
    await request(app)
      .get(`/api/v1/groups/${tahoeId}`)
      .set('Authorization', charlieAuth)
      .expect(403);

    // Maya is a 'member': cannot delete group, cannot rotate invite, cannot delete Aarav's expense
    const mayaDash = await request(app)
      .get(`/api/v1/groups/${tahoeId}`)
      .set('Authorization', mayaAuth)
      .expect(200);
    expect(mayaDash.body.myMembership.role).toBe('member');

    const aaravExpense = mayaDash.body.expenses.find((e) => e.paidByName === 'Aarav');
    await request(app)
      .delete(`/api/v1/groups/${tahoeId}/expenses/${aaravExpense.id}`)
      .set('Authorization', mayaAuth)
      .expect(403);

    await request(app)
      .delete(`/api/v1/groups/${tahoeId}`)
      .set('Authorization', mayaAuth)
      .expect(403);

    // Charlie joins via invite code as 'member'
    const joined = await request(app)
      .post('/api/v1/groups/join')
      .set('Authorization', charlieAuth)
      .send({ inviteCode });
    expect(joined.status).toBe(200);
    const charlieMember = joined.body.members.find((m) => m.name === 'Charlie Outsider');
    expect(charlieMember.role).toBe('member');

    // Aarav (owner) demotes Charlie to 'viewer' -> Charlie cannot create expenses (403)
    await request(app)
      .patch(`/api/v1/groups/${tahoeId}/members/${charlieMember.id}`)
      .set('Authorization', aaravAuth)
      .send({ role: 'viewer' })
      .expect(200);

    await request(app)
      .post(`/api/v1/groups/${tahoeId}/expenses`)
      .set('Authorization', charlieAuth)
      .send({
        paidByMemberId: charlieMember.id,
        amount: 20,
        description: 'Blocked viewer expense',
      })
      .expect(403);

    // Aarav promotes Maya to 'admin' -> Maya can now rotate invite code
    const mayaMember = joined.body.members.find((m) => m.name === 'Maya');
    await request(app)
      .patch(`/api/v1/groups/${tahoeId}/members/${mayaMember.id}`)
      .set('Authorization', aaravAuth)
      .send({ role: 'admin' })
      .expect(200);

    const rotated = await request(app)
      .post(`/api/v1/groups/${tahoeId}/invite-code`)
      .set('Authorization', mayaAuth)
      .expect(200);
    expect(rotated.body.group.inviteCode).not.toBe(inviteCode);
  });

  it('prevents duplicate expense creation with Idempotency-Key', async () => {
    const aaravLogin = await request(app).post('/api/v1/auth/demo').send({ account: 'aarav' });
    const auth = `Bearer ${aaravLogin.body.token}`;
    const groupsRes = await request(app).get('/api/v1/groups').set('Authorization', auth);
    const groupId = groupsRes.body.groups[0].id;
    const dash = await request(app).get(`/api/v1/groups/${groupId}`).set('Authorization', auth);
    const payerId = dash.body.members[0].id;
    const initialCount = dash.body.expenses.length;

    const payload = {
      paidByMemberId: payerId,
      amount: 33.33,
      description: 'Idempotent Firewood Purchase',
      category: 'Other',
      splitType: 'equal',
      participantIds: dash.body.members.map((m) => m.id),
    };

    const first = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', auth)
      .set('Idempotency-Key', 'idem-req-001')
      .send(payload);
    expect(first.status).toBe(201);
    expect(first.headers['x-idempotency-replayed']).toBeUndefined();

    // Replay exact same request
    const replay = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', auth)
      .set('Idempotency-Key', 'idem-req-001')
      .send(payload);
    expect(replay.status).toBe(201);
    expect(replay.headers['x-idempotency-replayed']).toBe('true');
    expect(replay.body.expense.id).toBe(first.body.expense.id);
    expect(replay.body.dashboard.expenses).toHaveLength(initialCount + 1);

    // Reusing key with mutated body fails with 409 Conflict
    const conflict = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', auth)
      .set('Idempotency-Key', 'idem-req-001')
      .send({ ...payload, amount: 99.99 });
    expect(conflict.status).toBe(409);
  });

  it('creates, triggers, processes due bills, pauses, and deletes recurring expenses', async () => {
    const aaravLogin = await request(app).post('/api/v1/auth/demo').send({ account: 'aarav' });
    const auth = `Bearer ${aaravLogin.body.token}`;
    const groupsRes = await request(app).get('/api/v1/groups').set('Authorization', auth);
    const groupId = groupsRes.body.groups[0].id;
    const dash = await request(app).get(`/api/v1/groups/${groupId}`).set('Authorization', auth);
    const payerId = dash.body.members[0].id;
    const initialCount = dash.body.expenses.length;

    // Schedule past-due weekly bill
    const pastIso = new Date(Date.now() - 86400_000).toISOString();
    const recRes = await request(app)
      .post(`/api/v1/groups/${groupId}/recurring`)
      .set('Authorization', auth)
      .send({
        paidByMemberId: payerId,
        amount: 50,
        description: 'Weekly Firewood Delivery',
        category: 'Utilities & Rent',
        splitType: 'equal',
        participantIds: dash.body.members.map((m) => m.id),
        frequency: 'weekly',
        nextDueAt: pastIso,
      });
    expect(recRes.status).toBe(201);
    const recId = recRes.body.recurring.id;

    // Process due bills -> generates 1 expense and advances nextDueAt forward
    const proc = await request(app)
      .post(`/api/v1/groups/${groupId}/recurring/process-due`)
      .set('Authorization', auth);
    expect(proc.status).toBe(200);
    expect(proc.body.postedCount).toBe(1);
    expect(proc.body.dashboard.expenses).toHaveLength(initialCount + 1);

    // Trigger explicitly once more
    const trig = await request(app)
      .post(`/api/v1/groups/${groupId}/recurring/${recId}/trigger`)
      .set('Authorization', auth);
    expect(trig.status).toBe(201);
    expect(trig.body.dashboard.expenses).toHaveLength(initialCount + 2);

    // Pause & delete
    const paused = await request(app)
      .patch(`/api/v1/groups/${groupId}/recurring/${recId}`)
      .set('Authorization', auth)
      .send({ active: false });
    expect(paused.status).toBe(200);
    expect(paused.body.recurring.active).toBe(false);

    await request(app)
      .delete(`/api/v1/groups/${groupId}/recurring/${recId}`)
      .set('Authorization', auth)
      .expect(200);
  });

  it('cleanly migrates an older v2.0 SQLite database without losing existing data', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'splitsense-mig-'));
    const dbFile = path.join(tmpDir, 'legacy.sqlite');

    try {
      const legacyDb = new Database(dbFile);
      legacyDb.exec(`
        CREATE TABLE groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL DEFAULT 'USD', created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE members (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, name TEXT NOT NULL, avatar_color TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, paid_by_member_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'Other', split_type TEXT NOT NULL DEFAULT 'equal', incurred_at TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE expense_splits (id INTEGER PRIMARY KEY AUTOINCREMENT, expense_id INTEGER NOT NULL, member_id INTEGER NOT NULL, share_cents INTEGER NOT NULL, share_value REAL NOT NULL DEFAULT 1);
        CREATE TABLE settlements (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, from_member_id INTEGER NOT NULL, to_member_id INTEGER NOT NULL, amount_cents INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'Other', note TEXT NOT NULL DEFAULT '', settled_at TEXT NOT NULL, created_at TEXT NOT NULL);
        CREATE TABLE activity_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id INTEGER, summary TEXT NOT NULL, created_at TEXT NOT NULL);
        INSERT INTO groups (name, description, currency, created_at, updated_at) VALUES ('Old Trip', '', 'USD', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
        INSERT INTO members (group_id, name, avatar_color, created_at) VALUES (1, 'Aarav', '#4f46e5', '2026-01-01T00:00:00Z');
        INSERT INTO members (group_id, name, avatar_color, created_at) VALUES (1, 'Maya', '#0891b2', '2026-01-01T00:00:00Z');
      `);
      legacyDb.close();

      const upgraded = createApp({ dbPath: dbFile, seedDemo: true });
      try {
        const login = await request(upgraded.app).post('/api/v1/auth/demo').send({ account: 'aarav' });
        const groups = await request(upgraded.app)
          .get('/api/v1/groups')
          .set('Authorization', `Bearer ${login.body.token}`);
        expect(groups.status).toBe(200);
        expect(groups.body.groups).toHaveLength(1);
        expect(groups.body.groups[0].name).toBe('Old Trip');
        expect(groups.body.groups[0].inviteCode).toMatch(/^SS-/);
        expect(groups.body.groups[0].myRole).toBe('owner');
      } finally {
        upgraded.db.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
