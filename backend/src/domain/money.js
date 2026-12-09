/**
 * Precision monetary arithmetic and deterministic expense split allocation.
 * All internal balances and shares operate in integer minor units (e.g., cents/paise)
 * to eliminate IEEE-754 floating-point drift.
 */

export const SUPPORTED_CURRENCIES = {
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', minorUnitDigits: 2 },
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', minorUnitDigits: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', minorUnitDigits: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', minorUnitDigits: 2 },
  CAD: { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar', minorUnitDigits: 2 },
  AUD: { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', minorUnitDigits: 2 },
  JPY: { code: 'JPY', symbol: '¥', name: 'Japanese Yen', minorUnitDigits: 0 },
};

export const SPLIT_TYPES = ['equal', 'exact', 'percentage', 'shares'];

export class DomainValidationError extends Error {
  constructor(message, details = null) {
    super(message);
    this.name = 'DomainValidationError';
    this.statusCode = 400;
    this.code = 'VALIDATION_ERROR';
    this.details = details;
  }
}

export function getCurrencyConfig(currency = 'USD') {
  const upper = String(currency || 'USD').toUpperCase();
  const cfg = SUPPORTED_CURRENCIES[upper];
  if (!cfg) {
    throw new DomainValidationError(`Unsupported currency "${currency}".`);
  }
  return cfg;
}

/**
 * Converts a major-unit decimal amount (e.g. 19.99) into integer minor units (1999).
 * Uses decimal-string decomposition with half-up rounding to eliminate IEEE-754 float drift.
 */
export function toMinorUnits(amount, minorUnitDigits = 2) {
  if (typeof amount !== 'number' || !Number.isFinite(amount)) {
    throw new DomainValidationError('Amount must be a finite number.');
  }
  if (amount < 0) {
    throw new DomainValidationError('Amount cannot be negative.');
  }
  if (amount === 0) return 0;

  const normalizedStr =
    Math.abs(amount) < 1e-6 || Math.abs(amount) >= 1e15
      ? amount.toFixed(minorUnitDigits + 4)
      : String(Number(amount.toPrecision(12)));

  const [wholePart = '0', fracPart = ''] = normalizedStr.split('.');
  const padded = fracPart.padEnd(minorUnitDigits + 1, '0');
  const mainFrac = minorUnitDigits === 0 ? '' : padded.slice(0, minorUnitDigits);
  const roundDigit = Number.parseInt(padded[minorUnitDigits] || '0', 10);

  let units =
    Number.parseInt(wholePart, 10) * 10 ** minorUnitDigits +
    (minorUnitDigits === 0 ? 0 : Number.parseInt(mainFrac, 10));

  if (roundDigit >= 5) {
    units += 1;
  }
  return units;
}

/**
 * Converts integer minor units back to major-unit number.
 */
export function fromMinorUnits(minorUnits, minorUnitDigits = 2) {
  return minorUnits / 10 ** minorUnitDigits;
}

/**
 * Allocates `totalMinorUnits` across weighted items using Hamilton's Largest Remainder Method.
 * Guarantees sum(shareCents) === totalMinorUnits and deterministic tie-breaking by memberId.
 *
 * @param {number} totalMinorUnits Non-negative integer
 * @param {Array<{ memberId: number, weight: number }>} items Positive integer weights
 * @returns {Array<{ memberId: number, shareCents: number }>}
 */
export function allocateByWeights(totalMinorUnits, items) {
  if (!Number.isInteger(totalMinorUnits) || totalMinorUnits < 0) {
    throw new DomainValidationError('Total minor units must be a non-negative integer.');
  }
  if (!Array.isArray(items) || items.length === 0) {
    throw new DomainValidationError('At least one participant is required.');
  }

  let totalWeight = 0n;
  const scaled = items.map((item) => {
    const w = BigInt(item.weight);
    if (w <= 0n) {
      throw new DomainValidationError('Participant weight must be positive.');
    }
    totalWeight += w;
    return { memberId: item.memberId, weight: w };
  });

  const totalBig = BigInt(totalMinorUnits);
  const preliminary = scaled.map((item) => {
    const numerator = totalBig * item.weight;
    const base = numerator / totalWeight;
    const remainder = numerator % totalWeight;
    return {
      memberId: item.memberId,
      base: Number(base),
      remainder,
    };
  });

  const allocatedSum = preliminary.reduce((acc, row) => acc + row.base, 0);
  let leftover = totalMinorUnits - allocatedSum;

  // Deterministic order: largest remainder first, then lowest memberId
  const order = preliminary
    .map((row, index) => ({ index, remainder: row.remainder, memberId: row.memberId }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
      return a.memberId - b.memberId;
    });

  const shares = preliminary.map((row) => row.base);
  for (let i = 0; i < leftover; i += 1) {
    shares[order[i].index] += 1;
  }

  return preliminary.map((row, idx) => ({
    memberId: row.memberId,
    shareCents: shares[idx],
  }));
}

/**
 * Validates and computes canonical split rows for an expense.
 *
 * @param {Object} params
 * @param {number} params.amountCents Positive integer minor units
 * @param {'equal'|'exact'|'percentage'|'shares'} params.splitType
 * @param {number[]} [params.participantIds] Used for 'equal' splits
 * @param {Array<{ memberId: number, amountCents?: number, amount?: number, value?: number }>} [params.splits]
 * @param {number} [params.minorUnitDigits]
 * @returns {Array<{ memberId: number, shareCents: number, shareValue: number }>}
 */
export function computeExpenseSplits({
  amountCents,
  splitType = 'equal',
  participantIds = [],
  splits = [],
  minorUnitDigits = 2,
}) {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new DomainValidationError('Expense amount must be greater than zero.');
  }

  if (!SPLIT_TYPES.includes(splitType)) {
    throw new DomainValidationError(`Invalid splitType "${splitType}".`);
  }

  if (splitType === 'equal') {
    const uniqueIds = [...new Set(participantIds)];
    if (uniqueIds.length === 0) {
      throw new DomainValidationError('Select at least one participant for an equal split.');
    }
    const allocated = allocateByWeights(
      amountCents,
      uniqueIds.map((memberId) => ({ memberId, weight: 1 })),
    );
    return allocated.map((row) => ({
      memberId: row.memberId,
      shareCents: row.shareCents,
      shareValue: 1,
    }));
  }

  if (!Array.isArray(splits) || splits.length === 0) {
    throw new DomainValidationError(`Split breakdown is required for "${splitType}" split.`);
  }

  const seen = new Set();
  for (const item of splits) {
    if (seen.has(item.memberId)) {
      throw new DomainValidationError('Duplicate participant in split breakdown.');
    }
    seen.add(item.memberId);
  }

  if (splitType === 'exact') {
    const resolved = splits.map((item) => {
      const cents = Number.isInteger(item.amountCents)
        ? item.amountCents
        : toMinorUnits(Number(item.amount ?? item.value ?? 0), minorUnitDigits);
      if (!Number.isInteger(cents) || cents < 0) {
        throw new DomainValidationError('Exact split amounts cannot be negative.');
      }
      return {
        memberId: item.memberId,
        shareCents: cents,
        shareValue: fromMinorUnits(cents, minorUnitDigits),
      };
    });

    const sum = resolved.reduce((acc, row) => acc + row.shareCents, 0);
    if (sum !== amountCents) {
      const diff = fromMinorUnits(amountCents - sum, minorUnitDigits).toFixed(minorUnitDigits);
      throw new DomainValidationError(
        `Exact splits must sum to total expense amount (off by ${diff}).`,
      );
    }
    return resolved.filter((row) => row.shareCents > 0);
  }

  if (splitType === 'percentage') {
    const bpEntries = splits.map((item) => {
      const pct = Number(item.value ?? 0);
      if (!Number.isFinite(pct) || pct < 0) {
        throw new DomainValidationError('Percentages cannot be negative.');
      }
      return {
        memberId: item.memberId,
        pct,
        basisPoints: Math.round(pct * 100),
      };
    });

    const totalBp = bpEntries.reduce((acc, row) => acc + row.basisPoints, 0);
    if (totalBp !== 10000) {
      throw new DomainValidationError(
        `Percentages must sum to 100% (currently ${(totalBp / 100).toFixed(2)}%).`,
      );
    }

    const active = bpEntries.filter((row) => row.basisPoints > 0);
    const allocated = allocateByWeights(
      amountCents,
      active.map((row) => ({ memberId: row.memberId, weight: row.basisPoints })),
    );
    const pctByMember = new Map(active.map((row) => [row.memberId, row.pct]));
    return allocated.map((row) => ({
      memberId: row.memberId,
      shareCents: row.shareCents,
      shareValue: pctByMember.get(row.memberId),
    }));
  }

  // splitType === 'shares'
  const weightEntries = splits
    .map((item) => {
      const weightVal = Number(item.value ?? 0);
      if (!Number.isFinite(weightVal) || weightVal < 0) {
        throw new DomainValidationError('Share weights cannot be negative.');
      }
      return {
        memberId: item.memberId,
        weightVal,
        scaledWeight: Math.round(weightVal * 1000),
      };
    })
    .filter((row) => row.scaledWeight > 0);

  if (weightEntries.length === 0) {
    throw new DomainValidationError('At least one participant must have positive share weight.');
  }

  const allocated = allocateByWeights(
    amountCents,
    weightEntries.map((row) => ({ memberId: row.memberId, weight: row.scaledWeight })),
  );
  const weightByMember = new Map(weightEntries.map((row) => [row.memberId, row.weightVal]));
  return allocated.map((row) => ({
    memberId: row.memberId,
    shareCents: row.shareCents,
    shareValue: weightByMember.get(row.memberId),
  }));
}
