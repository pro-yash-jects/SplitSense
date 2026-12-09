export function formatCents(cents, currency = 'USD', minorUnitDigits = 2) {
  const value = (cents || 0) / 10 ** minorUnitDigits;
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: minorUnitDigits,
      maximumFractionDigits: minorUnitDigits,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(minorUnitDigits)}`;
  }
}

export function formatSignedCents(cents, currency = 'USD', minorUnitDigits = 2) {
  if (!cents) return formatCents(0, currency, minorUnitDigits);
  const abs = formatCents(Math.abs(cents), currency, minorUnitDigits);
  return cents > 0 ? `+${abs}` : `-${abs}`;
}

export function toMinorUnits(amount, minorUnitDigits = 2) {
  const num = Number(amount);
  if (!Number.isFinite(num) || num < 0) return 0;
  if (num === 0) return 0;
  const normalizedStr =
    Math.abs(num) < 1e-6 || Math.abs(num) >= 1e15
      ? num.toFixed(minorUnitDigits + 4)
      : String(Number(num.toPrecision(12)));
  const [wholePart = '0', fracPart = ''] = normalizedStr.split('.');
  const padded = fracPart.padEnd(minorUnitDigits + 1, '0');
  const mainFrac = minorUnitDigits === 0 ? '' : padded.slice(0, minorUnitDigits);
  const roundDigit = Number.parseInt(padded[minorUnitDigits] || '0', 10);
  let units =
    Number.parseInt(wholePart, 10) * 10 ** minorUnitDigits +
    (minorUnitDigits === 0 ? 0 : Number.parseInt(mainFrac, 10));
  if (roundDigit >= 5) units += 1;
  return units;
}

export function fromMinorUnits(cents, minorUnitDigits = 2) {
  return (cents || 0) / 10 ** minorUnitDigits;
}

/**
 * Mirrors the backend Hamilton Largest Remainder allocation for live modal preview.
 */
export function allocateWeightsPreview(totalMinorUnits, items) {
  if (!totalMinorUnits || items.length === 0) return new Map();
  let totalWeight = 0n;
  const scaled = items.map((item) => {
    const w = BigInt(Math.max(0, Math.round(item.weight)));
    totalWeight += w;
    return { memberId: item.memberId, weight: w };
  });
  if (totalWeight <= 0n) return new Map();

  const totalBig = BigInt(totalMinorUnits);
  const preliminary = scaled.map((item) => {
    const numerator = totalBig * item.weight;
    return {
      memberId: item.memberId,
      base: Number(numerator / totalWeight),
      remainder: numerator % totalWeight,
    };
  });

  const allocated = preliminary.reduce((sum, r) => sum + r.base, 0);
  const leftover = totalMinorUnits - allocated;

  const order = preliminary
    .map((r, index) => ({ index, remainder: r.remainder, memberId: r.memberId }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder > a.remainder ? 1 : -1;
      return a.memberId - b.memberId;
    });

  const shares = preliminary.map((r) => r.base);
  for (let i = 0; i < leftover; i += 1) {
    shares[order[i].index] += 1;
  }

  const map = new Map();
  preliminary.forEach((r, idx) => map.set(r.memberId, shares[idx]));
  return map;
}

export function computeSplitPreview({
  amount,
  splitType,
  members,
  selectedIds,
  customValues,
  minorUnitDigits = 2,
}) {
  const totalCents = toMinorUnits(Number(amount || 0), minorUnitDigits);
  const activeMembers = members.filter((m) => selectedIds.includes(m.id));
  const sharesByMember = new Map();

  if (totalCents <= 0 || activeMembers.length === 0) {
    return { totalCents, sharesByMember, valid: false, message: 'Enter an amount and select participants.' };
  }

  if (splitType === 'equal') {
    const map = allocateWeightsPreview(
      totalCents,
      activeMembers.map((m) => ({ memberId: m.id, weight: 1 })),
    );
    return { totalCents, sharesByMember: map, valid: true, message: '' };
  }

  if (splitType === 'exact') {
    let sum = 0;
    for (const m of activeMembers) {
      const c = toMinorUnits(Number(customValues[m.id] || 0), minorUnitDigits);
      sharesByMember.set(m.id, c);
      sum += c;
    }
    const diff = totalCents - sum;
    if (diff !== 0) {
      return {
        totalCents,
        sharesByMember,
        valid: false,
        diffCents: diff,
        message: diff > 0 ? 'Exact splits fall short of total.' : 'Exact splits exceed total.',
      };
    }
    return { totalCents, sharesByMember, valid: true, diffCents: 0, message: '' };
  }

  if (splitType === 'percentage') {
    let totalBp = 0;
    const weighted = [];
    for (const m of activeMembers) {
      const pct = Number(customValues[m.id] || 0);
      const bp = Math.round(pct * 100);
      totalBp += bp;
      if (bp > 0) weighted.push({ memberId: m.id, weight: bp });
    }
    if (totalBp !== 10000) {
      return {
        totalCents,
        sharesByMember,
        valid: false,
        totalPercent: totalBp / 100,
        message: `Percentages sum to ${(totalBp / 100).toFixed(2)}% (must equal 100%).`,
      };
    }
    const map = allocateWeightsPreview(totalCents, weighted);
    return { totalCents, sharesByMember: map, valid: true, totalPercent: 100, message: '' };
  }

  // shares
  const weighted = [];
  for (const m of activeMembers) {
    const w = Math.round(Number(customValues[m.id] || 0) * 1000);
    if (w > 0) weighted.push({ memberId: m.id, weight: w });
  }
  if (weighted.length === 0) {
    return {
      totalCents,
      sharesByMember,
      valid: false,
      message: 'At least one participant needs positive share weight.',
    };
  }
  const map = allocateWeightsPreview(totalCents, weighted);
  return { totalCents, sharesByMember: map, valid: true, message: '' };
}
