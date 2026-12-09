import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('SplitSense REST API integration', () => {
  let app;
  let db;

  beforeEach(() => {
    ({ app, db } = createApp({ dbPath: ':memory:', seedDemo: false }));
  });

  afterEach(() => {
    db.close();
  });

  it('serves health, metadata, and OpenAPI 3.1 spec', async () => {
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
    // 1. Create group
    const groupRes = await request(app).post('/api/v1/groups').send({
      name: 'Engineering Offsite',
      description: 'Austin team meetup',
      currency: 'USD',
    });
    expect(groupRes.status).toBe(201);
    const groupId = groupRes.body.group.id;

    // 2. Add members + duplicate rejection
    const m1 = await request(app).post(`/api/v1/groups/${groupId}/members`).send({ name: 'Alice' });
    const m2 = await request(app).post(`/api/v1/groups/${groupId}/members`).send({ name: 'Bob' });
    const m3 = await request(app).post(`/api/v1/groups/${groupId}/members`).send({ name: 'Carol' });
    expect(m1.status).toBe(201);
    expect(m2.status).toBe(201);
    expect(m3.status).toBe(201);

    const dup = await request(app).post(`/api/v1/groups/${groupId}/members`).send({ name: 'alice' });
    expect(dup.status).toBe(409);

    const aliceId = m1.body.member.id;
    const bobId = m2.body.member.id;
    const carolId = m3.body.member.id;

    // 3. Create equal expense ($90 paid by Alice across all 3)
    const exp1 = await request(app).post(`/api/v1/groups/${groupId}/expenses`).send({
      paidByMemberId: aliceId,
      amount: 90,
      description: 'Team dinner',
      category: 'Food & Dining',
      splitType: 'equal',
      participantIds: [aliceId, bobId, carolId],
    });
    expect(exp1.status).toBe(201);
    expect(exp1.body.dashboard.ledger.simplifiedDebts).toHaveLength(2);

    // 4. Deleting a referenced member must fail with 409 Conflict
    const blockedDelete = await request(app).delete(`/api/v1/groups/${groupId}/members/${bobId}`);
    expect(blockedDelete.status).toBe(409);

    // 5. Create percentage expense ($60 paid by Bob: Alice 50%, Carol 50%)
    const exp2 = await request(app).post(`/api/v1/groups/${groupId}/expenses`).send({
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
    // Net balances: Alice paid 90, owes 30+30=60 -> +30; Bob paid 60, owes 30 -> +30; Carol owes 60 -> -60
    const transfers = exp2.body.dashboard.ledger.simplifiedDebts;
    expect(transfers).toHaveLength(2);
    expect(transfers.every((t) => t.fromMemberId === carolId)).toBe(true);

    // 6. Edit first expense from $90 to $120
    const edited = await request(app)
      .patch(`/api/v1/groups/${groupId}/expenses/${exp1.body.expense.id}`)
      .send({
        paidByMemberId: aliceId,
        amount: 120,
        description: 'Team dinner + tip',
        category: 'Food & Dining',
        splitType: 'equal',
        participantIds: [aliceId, bobId, carolId],
      });
    expect(edited.status).toBe(200);
    // Alice: paid 120, owes 40+30=70 -> +50; Bob: paid 60, owes 40 -> +20; Carol: owes 40+30=70 -> -70
    expect(edited.body.dashboard.ledger.metrics.totalSpendCents).toBe(18000);

    // 7. Record settlement (Carol pays Alice $50)
    const settle = await request(app).post(`/api/v1/groups/${groupId}/settlements`).send({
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
    const csvRes = await request(app).get(`/api/v1/groups/${groupId}/export.csv`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Team dinner + tip');
    expect(csvRes.text).toContain('Settlement');

    // 9. Delete second expense and revert settlement
    await request(app).delete(`/api/v1/groups/${groupId}/expenses/${exp2.body.expense.id}`).expect(200);
    const afterRevert = await request(app)
      .delete(`/api/v1/groups/${groupId}/settlements/${settle.body.settlement.id}`)
      .expect(200);
    expect(afterRevert.body.dashboard.ledger.metrics.totalSpendCents).toBe(12000);
  });

  it('supports demo preset creation and achieves 60% transfer reduction on Tahoe preset', async () => {
    const res = await request(app).post('/api/v1/groups').send({
      name: 'Tahoe Demo',
      preset: 'tahoe-trip',
    });
    expect(res.status).toBe(201);
    const { ledger, members, expenses, group } = res.body;
    expect(members).toHaveLength(5);
    expect(expenses).toHaveLength(6);
    expect(ledger.metrics.rawTransactionCount).toBe(10);
    expect(ledger.metrics.simplifiedTransactionCount).toBe(4);
    expect(ledger.metrics.reductionPercent).toBe(60);

    const patched = await request(app)
      .patch(`/api/v1/groups/${group.id}`)
      .send({ name: 'Lake Tahoe 2026' });
    expect(patched.status).toBe(200);
    expect(patched.body.group.name).toBe('Lake Tahoe 2026');

    await request(app).delete(`/api/v1/groups/${group.id}`).expect(204);
    await request(app).get(`/api/v1/groups/${group.id}`).expect(404);
  });

  it('preserves backward-compatible legacy routes (/members, /expenses, /debts)', async () => {
    await request(app).post('/members').send({ name: 'Sam' }).expect(201);
    await request(app).post('/members').send({ name: 'Alex' }).expect(201);
    await request(app)
      .post('/expenses')
      .send({ paidBy: 'Sam', amount: 50, description: 'Coffee' })
      .expect(201);

    const debts = await request(app).get('/debts').expect(200);
    expect(debts.body).toEqual([{ ower: 'Alex', receiver: 'Sam', amount: 25 }]);
  });

  it('returns structured 400 and 404 responses for invalid input', async () => {
    const badJson = await request(app)
      .post('/api/v1/groups')
      .set('Content-Type', 'application/json')
      .send('{bad-json');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');

    const missing = await request(app).get('/api/v1/groups/99999');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });
});
