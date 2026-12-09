import { describe, expect, it } from 'vitest';
import {
  allocateByWeights,
  computeExpenseSplits,
  DomainValidationError,
  fromMinorUnits,
  toMinorUnits,
} from '../src/domain/money.js';

describe('money arithmetic & split allocation', () => {
  it('converts decimal amounts to minor units without IEEE-754 drift', () => {
    expect(toMinorUnits(19.99, 2)).toBe(1999);
    expect(toMinorUnits(1.005, 2)).toBe(101);
    expect(toMinorUnits(100, 2)).toBe(10000);
    expect(toMinorUnits(1250, 0)).toBe(1250);
    expect(fromMinorUnits(1999, 2)).toBe(19.99);
  });

  it('allocates prime amounts equally with exact penny conservation', () => {
    const splits = computeExpenseSplits({
      amountCents: 10000, // $100.00
      splitType: 'equal',
      participantIds: [1, 2, 3],
    });

    expect(splits.map((s) => s.shareCents)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((acc, s) => acc + s.shareCents, 0)).toBe(10000);
  });

  it('allocates $10.00 across 7 participants deterministically', () => {
    const splits = allocateByWeights(
      1000,
      [7, 6, 5, 4, 3, 2, 1].map((id) => ({ memberId: id, weight: 1 })),
    );
    const total = splits.reduce((acc, s) => acc + s.shareCents, 0);
    expect(total).toBe(1000);
    // 1000 / 7 = 142 remainder 6 -> 6 members get 143, 1 gets 142
    expect(splits.filter((s) => s.shareCents === 143)).toHaveLength(6);
    expect(splits.filter((s) => s.shareCents === 142)).toHaveLength(1);
    // Lowest memberId (1) wins deterministic remainder tie-break, so memberId 7 gets 142
    expect(splits.find((s) => s.memberId === 7)?.shareCents).toBe(142);
  });

  it('validates exact splits strictly sum to total amount', () => {
    const valid = computeExpenseSplits({
      amountCents: 5000,
      splitType: 'exact',
      splits: [
        { memberId: 1, amount: 30.25 },
        { memberId: 2, amount: 19.75 },
      ],
    });
    expect(valid.map((s) => s.shareCents)).toEqual([3025, 1975]);

    expect(() =>
      computeExpenseSplits({
        amountCents: 5000,
        splitType: 'exact',
        splits: [
          { memberId: 1, amount: 30 },
          { memberId: 2, amount: 19 },
        ],
      }),
    ).toThrow(DomainValidationError);
  });

  it('allocates percentage splits using Hamilton largest remainder', () => {
    const splits = computeExpenseSplits({
      amountCents: 10001, // $100.01
      splitType: 'percentage',
      splits: [
        { memberId: 1, value: 33.33 },
        { memberId: 2, value: 33.33 },
        { memberId: 3, value: 33.34 },
      ],
    });
    expect(splits.reduce((acc, s) => acc + s.shareCents, 0)).toBe(10001);
    expect(splits.find((s) => s.memberId === 3)?.shareCents).toBe(3335);

    expect(() =>
      computeExpenseSplits({
        amountCents: 10000,
        splitType: 'percentage',
        splits: [
          { memberId: 1, value: 50 },
          { memberId: 2, value: 40 },
        ],
      }),
    ).toThrow(DomainValidationError);
  });

  it('allocates weighted shares accurately', () => {
    const splits = computeExpenseSplits({
      amountCents: 9000, // $90.00
      splitType: 'shares',
      splits: [
        { memberId: 1, value: 2 },
        { memberId: 2, value: 1 },
        { memberId: 3, value: 1.5 },
      ],
    });
    // Total weight = 4.5 -> 2/4.5=4000, 1/4.5=2000, 1.5/4.5=3000
    expect(splits.map((s) => s.shareCents)).toEqual([4000, 2000, 3000]);
  });
});
