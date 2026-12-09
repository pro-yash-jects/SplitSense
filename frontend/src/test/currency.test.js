import { describe, expect, it } from 'vitest';
import { computeSplitPreview, formatCents, formatSignedCents } from '../utils/currency.js';

describe('frontend currency & split preview helpers', () => {
  const members = [
    { id: 1, name: 'Aarav' },
    { id: 2, name: 'Maya' },
    { id: 3, name: 'Liam' },
  ];

  it('formats minor units into localized currency strings', () => {
    expect(formatCents(12345, 'USD', 2)).toBe('$123.45');
    expect(formatSignedCents(500, 'USD', 2)).toBe('+$5.00');
    expect(formatSignedCents(-500, 'USD', 2)).toBe('-$5.00');
    expect(formatSignedCents(0, 'USD', 2)).toBe('$0.00');
  });

  it('computes equal split preview conserving exact pennies', () => {
    const result = computeSplitPreview({
      amount: '100.00',
      splitType: 'equal',
      members,
      selectedIds: [1, 2, 3],
      customValues: {},
      minorUnitDigits: 2,
    });

    expect(result.valid).toBe(true);
    expect(result.totalCents).toBe(10000);
    expect(result.sharesByMember.get(1)).toBe(3334);
    expect(result.sharesByMember.get(2)).toBe(3333);
    expect(result.sharesByMember.get(3)).toBe(3333);
  });

  it('validates exact and percentage splits accurately', () => {
    const badExact = computeSplitPreview({
      amount: '50',
      splitType: 'exact',
      members,
      selectedIds: [1, 2],
      customValues: { 1: '20', 2: '20' },
    });
    expect(badExact.valid).toBe(false);
    expect(badExact.diffCents).toBe(1000);

    const goodPct = computeSplitPreview({
      amount: '100',
      splitType: 'percentage',
      members,
      selectedIds: [1, 2],
      customValues: { 1: '60', 2: '40' },
    });
    expect(goodPct.valid).toBe(true);
    expect(goodPct.sharesByMember.get(1)).toBe(6000);
    expect(goodPct.sharesByMember.get(2)).toBe(4000);
  });
});
