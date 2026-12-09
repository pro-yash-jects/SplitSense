import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('SplitSense REST API integration (authenticated)', () => {
  let app;
  let db;
  let authHeader;

  beforeEach(async () => {
    ({ app, db } = createApp({ dbPath: ':memory:', seedDemo: false }));
    const reg = await request(app).post('/api/v1/auth/register').send({
      name: 'Alice',
      email: 'alice@example.com',
      password: 'Password123!',
    });
    authHeader = `Bearer ${reg.body.token}`;
  });

  afterEach(() => {
    db.close();
  });

  it('serves health, metadata, and OpenAPI 3.1 spec publicly', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.status).toBe('ok');
    expect(health.body.database).toBe('sqlite');

    const openapi = await request(app).get('/api/v1/openapi.json');
    expect(openapi.status).toBe(200);
    expect(openapi.body.openapi).toBe('3.1.0');
    expect(openapi.body.paths['/groups']).toBeDefined();
  });

  it('completes full multi-member ledger lifecycle: create, edit, delete, settle, export CSV', async () => {
    // 1. Create group (Alice is automatically added as owner)
    const groupRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', authHeader)
      .send({
        name: 'Engineering Offsite',
        description: 'Austin team meetup',
        currency: 'USD',
      });
    expect(groupRes.status).toBe(201);
    const groupId = groupRes.body.group.id;
    const aliceId = groupRes.body.members[0].id;

    // 2. Add guest members + duplicate rejection
    const m2 = await request(app)
      .post(`/api/v1/groups/${groupId}/members`)
      .set('Authorization', authHeader)
      .send({ name: 'Bob' });
    const m3 = await request(app)
      .post(`/api/v1/groups/${groupId}/members`)
      .set('Authorization', authHeader)
      .send({ name: 'Carol' });
    expect(m2.status).toBe(201);
    expect(m3.status).toBe(201);

    const dup = await request(app)
      .post(`/api/v1/groups/${groupId}/members`)
      .set('Authorization', authHeader)
      .send({ name: 'bob' });
    expect(dup.status).toBe(409);

    const bobId = m2.body.member.id;
    const carolId = m3.body.member.id;

    // 3. Create equal expense ($90 paid by Alice across all 3)
    const exp1 = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', authHeader)
      .send({
        paidByMemberId: aliceId,
        amount: 90,
        description: 'Team dinner',
        notes: 'Receipt #42',
        category: 'Food & Dining',
        splitType: 'equal',
        participantIds: [aliceId, bobId, carolId],
      });
    expect(exp1.status).toBe(201);
    expect(exp1.body.expense.notes).toBe('Receipt #42');
    expect(exp1.body.dashboard.ledger.simplifiedDebts).toHaveLength(2);

    // 4. Deleting a referenced member must fail with 409 Conflict
    const blockedDelete = await request(app)
      .delete(`/api/v1/groups/${groupId}/members/${bobId}`)
      .set('Authorization', authHeader);
    expect(blockedDelete.status).toBe(409);

    // 5. Create percentage expense ($60 paid by Bob: Alice 50%, Carol 50%)
    const exp2 = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', authHeader)
      .send({
        paidByMemberId: bobId,
        amount: 60,
        description: 'Airport shuttle',
        category: 'Travel & Transit',
        splitType: 'percentage',
        splits: [
          { memberId: aliceId, value: 50 },
          { memberId: carolId, value: 50 },
        ],
      });
    expect(exp2.status).toBe(201);
    const transfers = exp2.body.dashboard.ledger.simplifiedDebts;
    expect(transfers).toHaveLength(2);
    expect(transfers.every((t) => t.fromMemberId === carolId)).toBe(true);

    // 6. Edit first expense from $90 to $120
    const edited = await request(app)
      .patch(`/api/v1/groups/${groupId}/expenses/${exp1.body.expense.id}`)
      .set('Authorization', authHeader)
      .send({
        paidByMemberId: aliceId,
        amount: 120,
        description: 'Team dinner + tip',
        category: 'Food & Dining',
        splitType: 'equal',
        participantIds: [aliceId, bobId, carolId],
      });
    expect(edited.status).toBe(200);
    expect(edited.body.dashboard.ledger.metrics.totalSpendCents).toBe(18000);

    // 7. Record settlement (Carol pays Alice $50)
    const settle = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Authorization', authHeader)
      .send({
        fromMemberId: carolId,
        toMemberId: aliceId,
        amount: 50,
        method: 'Bank Transfer',
        note: 'Settling Alice share',
      });
    expect(settle.status).toBe(201);
    expect(settle.body.dashboard.ledger.simplifiedDebts).toEqual([
      {
        fromMemberId: carolId,
        fromName: 'Carol',
        toMemberId: bobId,
        toName: 'Bob',
        amountCents: 2000,
      },
    ]);

    // 8. Export CSV
    const csvRes = await request(app)
      .get(`/api/v1/groups/${groupId}/export.csv`)
      .set('Authorization', authHeader);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Team dinner + tip');
    expect(csvRes.text).toContain('Settlement');

    // 9. Delete second expense and revert settlement
    await request(app)
      .delete(`/api/v1/groups/${groupId}/expenses/${exp2.body.expense.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    const afterRevert = await request(app)
      .delete(`/api/v1/groups/${groupId}/settlements/${settle.body.settlement.id}`)
      .set('Authorization', authHeader)
      .expect(200);
    expect(afterRevert.body.dashboard.ledger.metrics.totalSpendCents).toBe(12000);
  });

  it('supports demo preset creation and achieves 60% transfer reduction on Tahoe preset', async () => {
    const res = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', authHeader)
      .send({
        name: 'Tahoe Demo',
        preset: 'tahoe-trip',
      });
    expect(res.status).toBe(201);
    const { ledger, members, expenses, group } = res.body;
    expect(members.length).toBeGreaterThanOrEqual(5);
    expect(expenses).toHaveLength(6);
    expect(ledger.metrics.rawTransactionCount).toBe(10);
    expect(ledger.metrics.simplifiedTransactionCount).toBe(4);
    expect(ledger.metrics.reductionPercent).toBe(60);

    const patched = await request(app)
      .patch(`/api/v1/groups/${group.id}`)
      .set('Authorization', authHeader)
      .send({ name: 'Lake Tahoe 2026' });
    expect(patched.status).toBe(200);
    expect(patched.body.group.name).toBe('Lake Tahoe 2026');

    await request(app)
      .delete(`/api/v1/groups/${group.id}`)
      .set('Authorization', authHeader)
      .expect(204);
    await request(app)
      .get(`/api/v1/groups/${group.id}`)
      .set('Authorization', authHeader)
      .expect(404);
  });

  it('preserves authenticated legacy routes (/members, /expenses, /debts)', async () => {
    await request(app).post('/members').set('Authorization', authHeader).send({ name: 'Alex' }).expect(201);
    await request(app)
      .post('/expenses')
      .set('Authorization', authHeader)
      .send({ paidBy: 'Alice', amount: 50, description: 'Coffee' })
      .expect(201);

    const debts = await request(app).get('/debts').set('Authorization', authHeader).expect(200);
    expect(debts.body).toEqual([{ ower: 'Alex', receiver: 'Alice', amount: 25 }]);
  });

  it('returns structured 400 and 404 responses for invalid input', async () => {
    const badJson = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', authHeader)
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    const missing = await request(app)
      .get('/api/v1/groups/99999')
      .set('Authorization', authHeader);
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});
