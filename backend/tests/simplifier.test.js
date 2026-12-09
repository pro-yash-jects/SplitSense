import { describe, expect, it } from 'vitest';
import { computeGroupLedger, simplifyDebts } from '../src/domain/simplifier.js';

describe('debt simplification engine', () => {
  it('eliminates circular debts completely (A->B->C->A => 0 transfers)', () => {
    const members = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
      { id: 3, name: 'Carol' },
    ];
    const expenses = [
      {
        id: 1,
        paidByMemberId: 2,
        amountCents: 1000,
        splits: [{ memberId: 1, shareCents: 1000 }],
      },
      {
        id: 2,
        paidByMemberId: 3,
        amountCents: 1000,
        splits: [{ memberId: 2, shareCents: 1000 }],
      },
      {
        id: 3,
        paidByMemberId: 1,
        amountCents: 1000,
        splits: [{ memberId: 3, shareCents: 1000 }],
      },
    ];

    const ledger = computeGroupLedger({ members, expenses, settlements: [] });
    expect(ledger.rawDebts).toHaveLength(3);
    expect(ledger.simplifiedDebts).toHaveLength(0);
    expect(ledger.metrics.reductionPercent).toBe(100);
    expect(ledger.memberBalances.every((m) => m.netCents === 0)).toBe(true);
  });

  it('collapses transitive chains (A->B->C => A->C)', () => {
    const members = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
      { id: 3, name: 'Carol' },
    ];
    const expenses = [
      {
        id: 1,
        paidByMemberId: 2,
        amountCents: 2500,
        splits: [{ memberId: 1, shareCents: 2500 }],
      },
      {
        id: 2,
        paidByMemberId: 3,
        amountCents: 2500,
        splits: [{ memberId: 2, shareCents: 2500 }],
      },
    ];

    const ledger = computeGroupLedger({ members, expenses, settlements: [] });
    expect(ledger.rawDebts).toHaveLength(2);
    expect(ledger.simplifiedDebts).toEqual([
      {
        fromMemberId: 1,
        fromName: 'Alice',
        toMemberId: 3,
        toName: 'Carol',
        amountCents: 2500,
      },
    ]);
  });

  it('finds optimal zero-sum subset partition beating naive greedy (4 vs 5 transfers)', () => {
    // Two disjoint irreducible zero-sum triples: {+17, -9, -8} and {+15, -10, -5}.
    // Naive max-creditor/max-debtor greedy matches +17 with -10 first, requiring 5 transfers.
    const balances = [
      { memberId: 1, name: 'A', netCents: 1700 },
      { memberId: 2, name: 'B', netCents: 1500 },
      { memberId: 3, name: 'C', netCents: -1000 },
      { memberId: 4, name: 'D', netCents: -900 },
      { memberId: 5, name: 'E', netCents: -800 },
      { memberId: 6, name: 'F', netCents: -500 },
    ];

    const result = simplifyDebts(balances);
    expect(result.algorithmUsed).toBe('exact-subset-dp');
    expect(result.transfers).toHaveLength(4);

    // Verify transfers settle every member's net balance to exactly 0
    const settledNet = new Map(balances.map((b) => [b.memberId, b.netCents]));
    for (const t of result.transfers) {
      settledNet.set(t.fromMemberId, settledNet.get(t.fromMemberId) + t.amountCents);
      settledNet.set(t.toMemberId, settledNet.get(t.toMemberId) - t.amountCents);
    }
    for (const val of settledNet.values()) {
      expect(val).toBe(0);
    }
  });

  it('handles large groups (k > 16) via greedy fallback and preserves net zero invariant', () => {
    const balances = [];
    for (let i = 1; i <= 19; i += 1) {
      balances.push({ memberId: i, name: `M${i}`, netCents: i * 100 });
    }
    const positiveSum = balances.reduce((s, b) => s + b.netCents, 0);
    balances.push({ memberId: 20, name: 'M20', netCents: -positiveSum });

    const result = simplifyDebts(balances);
    expect(result.algorithmUsed).toBe('greedy-min-cash-flow');
    expect(result.transfers.length).toBeLessThanOrEqual(19);

    const settled = new Map(balances.map((b) => [b.memberId, b.netCents]));
    for (const t of result.transfers) {
      settled.set(t.fromMemberId, settled.get(t.fromMemberId) + t.amountCents);
      settled.set(t.toMemberId, settled.get(t.toMemberId) - t.amountCents);
    }
    expect([...settled.values()].every((v) => v === 0)).toBe(true);
  });

  it('applies settlements accurately to clear outstanding debts', () => {
    const members = [
      { id: 1, name: 'Alice' },
      { id: 2, name: 'Bob' },
    ];
    const expenses = [
      {
        id: 1,
        paidByMemberId: 1,
        amountCents: 10000,
        splits: [
          { memberId: 1, shareCents: 5000 },
          { memberId: 2, shareCents: 5000 },
        ],
      },
    ];
    const settlements = [
      {
        id: 1,
        fromMemberId: 2,
        toMemberId: 1,
        amountCents: 3000,
      },
    ];

    const ledger = computeGroupLedger({ members, expenses, settlements });
    expect(ledger.simplifiedDebts).toEqual([
      {
        fromMemberId: 2,
        fromName: 'Bob',
        toMemberId: 1,
        toName: 'Alice',
        amountCents: 2000,
      },
    ]);
    expect(ledger.metrics.totalSettledCents).toBe(3000);
    expect(ledger.metrics.totalUnsettledCents).toBe(2000);
  });
});
