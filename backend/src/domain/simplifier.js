/**
 * Ledger-derived balance engine & Minimum Cash Flow Debt Simplifier.
 *
 * Approach:
 * 1. Derives per-member net positions deterministically from the immutable expense+settlement ledger.
 * 2. Computes raw bilateral debts (direct payer<->participant edges) to benchmark simplification gains.
 * 3. Simplifies debts via:
 *    - Exact opposite-pair extraction (+X, -X)
 *    - Optimal Zero-Sum Subset Partitioning (memoized bitmask DP with anchor-bit pruning) for k <= 16
 *      nonzero balances, guaranteeing the provable minimum transfer count (k - maxSubsets).
 *    - O(k log k) greedy creditor/debtor matching fallback for larger groups (k > 16).
 */

const EXACT_SOLVER_MAX_NONZERO = 16;
const MAX_DP_STATES = 250000;

/**
 * Computes member summaries, raw pairwise debts, and simplified optimal transfers.
 *
 * @param {Object} params
 * @param {Array<{ id: number, name: string, avatarColor?: string }>} params.members
 * @param {Array<{ id: number, paidByMemberId: number, amountCents: number, splits: Array<{ memberId: number, shareCents: number }> }>} params.expenses
 * @param {Array<{ id: number, fromMemberId: number, toMemberId: number, amountCents: number }>} params.settlements
 */
export function computeGroupLedger({ members = [], expenses = [], settlements = [] }) {
  const startNs = process.hrtime.bigint();

  const statsMap = new Map();
  for (const m of members) {
    statsMap.set(m.id, {
      memberId: m.id,
      name: m.name,
      avatarColor: m.avatarColor || null,
      totalPaidCents: 0,
      totalShareCents: 0,
      settlementsPaidCents: 0,
      settlementsReceivedCents: 0,
      netCents: 0,
      expensesPaidCount: 0,
      expensesParticipatedCount: 0,
    });
  }

  // Bilateral directed debts: key "from->to" => cents
  const bilateral = new Map();
  const addDirectedEdge = (fromId, toId, cents) => {
    if (fromId === toId || cents === 0) return;
    const key = `${fromId}->${toId}`;
    bilateral.set(key, (bilateral.get(key) || 0) + cents);
  };

  let totalSpendCents = 0;
  let totalSettledCents = 0;

  for (const expense of expenses) {
    totalSpendCents += expense.amountCents;
    const payerStat = statsMap.get(expense.paidByMemberId);
    if (payerStat) {
      payerStat.totalPaidCents += expense.amountCents;
      payerStat.expensesPaidCount += 1;
    }

    for (const split of expense.splits || []) {
      const memberStat = statsMap.get(split.memberId);
      if (memberStat) {
        memberStat.totalShareCents += split.shareCents;
        memberStat.expensesParticipatedCount += 1;
      }
      if (split.memberId !== expense.paidByMemberId && split.shareCents > 0) {
        addDirectedEdge(split.memberId, expense.paidByMemberId, split.shareCents);
      }
    }
  }

  for (const settlement of settlements) {
    totalSettledCents += settlement.amountCents;
    const fromStat = statsMap.get(settlement.fromMemberId);
    const toStat = statsMap.get(settlement.toMemberId);
    if (fromStat) {
      fromStat.settlementsPaidCents += settlement.amountCents;
    }
    if (toStat) {
      toStat.settlementsReceivedCents += settlement.amountCents;
    }
    // Paying fromMember -> toMember reduces fromMember->toMember debt (equivalently adds toMember->fromMember)
    addDirectedEdge(settlement.toMemberId, settlement.fromMemberId, settlement.amountCents);
  }

  const memberBalances = [...statsMap.values()].map((stat) => {
    const netCents =
      stat.totalPaidCents -
      stat.totalShareCents +
      stat.settlementsPaidCents -
      stat.settlementsReceivedCents;
    return {
      ...stat,
      netCents,
    };
  });

  const rawDebts = computeRawPairwiseDebts(members, bilateral);
  const simplification = simplifyDebts(memberBalances);

  const endNs = process.hrtime.bigint();
  const executionTimeMs = Number((Number(endNs - startNs) / 1e6).toFixed(3));

  const rawCount = rawDebts.length;
  const simplifiedCount = simplification.transfers.length;
  const transactionsSaved = Math.max(0, rawCount - simplifiedCount);
  const reductionPercent =
    rawCount > 0 ? Math.round((transactionsSaved / rawCount) * 100) : 0;

  const totalUnsettledCents = simplification.transfers.reduce(
    (sum, t) => sum + t.amountCents,
    0,
  );

  return {
    memberBalances,
    rawDebts,
    simplifiedDebts: simplification.transfers,
    metrics: {
      totalSpendCents,
      totalSettledCents,
      totalUnsettledCents,
      rawTransactionCount: rawCount,
      simplifiedTransactionCount: simplifiedCount,
      transactionsSaved,
      reductionPercent,
      algorithmUsed: simplification.algorithmUsed,
      executionTimeMs,
    },
  };
}

/**
 * Nets only direct bilateral pairs (A<->B) without multi-hop transitive simplification.
 */
function computeRawPairwiseDebts(members, bilateral) {
  const memberIds = members.map((m) => m.id).sort((a, b) => a - b);
  const nameById = new Map(members.map((m) => [m.id, m.name]));
  const raw = [];

  for (let i = 0; i < memberIds.length; i += 1) {
    for (let j = i + 1; j < memberIds.length; j += 1) {
      const a = memberIds[i];
      const b = memberIds[j];
      const aToB = bilateral.get(`${a}->${b}`) || 0;
      const bToA = bilateral.get(`${b}->${a}`) || 0;
      const diff = aToB - bToA;
      if (diff > 0) {
        raw.push({
          fromMemberId: a,
          fromName: nameById.get(a),
          toMemberId: b,
          toName: nameById.get(b),
          amountCents: diff,
        });
      } else if (diff < 0) {
        raw.push({
          fromMemberId: b,
          fromName: nameById.get(b),
          toMemberId: a,
          toName: nameById.get(a),
          amountCents: -diff,
        });
      }
    }
  }

  return raw.sort((x, y) => y.amountCents - x.amountCents || x.fromMemberId - y.fromMemberId);
}

/**
 * Simplifies non-zero net balances into the minimum (or near-minimum) set of transfers.
 *
 * @param {Array<{ memberId: number, name: string, netCents: number }>} balances
 * @returns {{ transfers: Array, algorithmUsed: string }}
 */
export function simplifyDebts(balances) {
  const active = balances
    .filter((b) => b.netCents !== 0)
    .map((b) => ({ memberId: b.memberId, name: b.name, netCents: b.netCents }));

  if (active.length === 0) {
    return { transfers: [], algorithmUsed: 'exact-subset-dp' };
  }

  const checksum = active.reduce((sum, item) => sum + item.netCents, 0);
  if (checksum !== 0) {
    throw new Error(`Ledger invariant violated: net balances sum to ${checksum} instead of 0.`);
  }

  // Step 1: Safe greedy pre-pass extracting exact opposite pairs (+X and -X).
  // Extracting 2-element zero-sum subsets is always optimal-preserving.
  const transfers = [];
  const remaining = extractExactOppositePairs(active, transfers);

  if (remaining.length === 0) {
    return {
      transfers: sortTransfers(transfers),
      algorithmUsed: 'exact-subset-dp',
    };
  }

  // Step 2: Optimal zero-sum subset partitioning for k <= EXACT_SOLVER_MAX_NONZERO
  if (remaining.length <= EXACT_SOLVER_MAX_NONZERO) {
    const subsets = findMaxZeroSumPartition(remaining);
    if (subsets) {
      for (const subset of subsets) {
        greedySettleSubset(subset, transfers);
      }
      return {
        transfers: sortTransfers(transfers),
        algorithmUsed: 'exact-subset-dp',
      };
    }
  }

  // Step 3: O(k log k) greedy min-cash-flow fallback for large groups
  greedySettleSubset(remaining, transfers);
  return {
    transfers: sortTransfers(transfers),
    algorithmUsed: 'greedy-min-cash-flow',
  };
}

function extractExactOppositePairs(nodes, transfers) {
  const creditorsByAmt = new Map();
  const debtorsByAmt = new Map();
  const matched = new Set();

  // Deterministic ordering by memberId
  const sorted = [...nodes].sort((a, b) => a.memberId - b.memberId);

  for (const node of sorted) {
    if (node.netCents > 0) {
      const list = creditorsByAmt.get(node.netCents) || [];
      list.push(node);
      creditorsByAmt.set(node.netCents, list);
    } else if (node.netCents < 0) {
      const list = debtorsByAmt.get(-node.netCents) || [];
      list.push(node);
      debtorsByAmt.set(-node.netCents, list);
    }
  }

  for (const [amt, creditors] of creditorsByAmt.entries()) {
    const debtors = debtorsByAmt.get(amt);
    if (!debtors) continue;
    const pairCount = Math.min(creditors.length, debtors.length);
    for (let i = 0; i < pairCount; i += 1) {
      const creditor = creditors[i];
      const debtor = debtors[i];
      matched.add(creditor.memberId);
      matched.add(debtor.memberId);
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.name,
        toMemberId: creditor.memberId,
        toName: creditor.name,
        amountCents: amt,
      });
    }
  }

  return sorted.filter((n) => !matched.has(n.memberId));
}

/**
 * Finds the maximum partition of `nodes` (whose sum is 0) into disjoint zero-sum subsets.
 * Uses lowest-set-bit anchor pruning over minimal zero-sum subsets.
 */
function findMaxZeroSumPartition(nodes) {
  const n = nodes.length;
  const totalMasks = 1 << n;
  // Float64Array represents all integers up to 2^53 - 1 exactly, avoiding 32-bit overflow.
  const subsetSum = new Float64Array(totalMasks);

  // Precompute subset sums in O(2^n)
  for (let mask = 1; mask < totalMasks; mask += 1) {
    const lsb = mask & -mask;
    const bitIdx = Math.clz32(lsb) ^ 31;
    subsetSum[mask] = subsetSum[mask ^ lsb] + nodes[bitIdx].netCents;
  }

  const minimalZeroByAnchor = Array.from({ length: n }, () => []);
  const minimalZeroAll = [];
  const isZero = new Uint8Array(totalMasks);

  for (let mask = 1; mask < totalMasks; mask += 1) {
    if (subsetSum[mask] === 0) {
      isZero[mask] = 1;
    }
  }

  for (let mask = 1; mask < totalMasks; mask += 1) {
    if (!isZero[mask]) continue;

    let reducible = false;
    // Check already-found minimal zero-sum subsets when the list is small
    if (minimalZeroAll.length <= 512) {
      for (let i = 0; i < minimalZeroAll.length; i += 1) {
        const m = minimalZeroAll[i];
        if ((m & mask) === m) {
          reducible = true;
          break;
        }
      }
    } else {
      for (let sub = (mask - 1) & mask; sub > 0; sub = (sub - 1) & mask) {
        if (sub < (mask ^ sub) && isZero[sub]) {
          reducible = true;
          break;
        }
      }
    }

    if (!reducible) {
      minimalZeroAll.push(mask);
      const lsb = mask & -mask;
      const anchor = Math.clz32(lsb) ^ 31;
      minimalZeroByAnchor[anchor].push(mask);
    }
  }

  const memoCount = new Map();
  const memoChoice = new Map();
  memoCount.set(0, 0);
  let visited = 0;

  function solve(mask) {
    if (memoCount.has(mask)) {
      return memoCount.get(mask);
    }
    visited += 1;
    if (visited > MAX_DP_STATES) {
      return -1;
    }

    const lsb = mask & -mask;
    const anchor = Math.clz32(lsb) ^ 31;
    const candidates = minimalZeroByAnchor[anchor];

    let best = -1;
    let bestSub = 0;

    for (let i = 0; i < candidates.length; i += 1) {
      const sub = candidates[i];
      if ((sub & mask) === sub) {
        const subResult = solve(mask ^ sub);
        if (subResult !== -1 && subResult + 1 > best) {
          best = subResult + 1;
          bestSub = sub;
        }
      }
    }

    memoCount.set(mask, best);
    if (bestSub !== 0) {
      memoChoice.set(mask, bestSub);
    }
    return best;
  }

  const fullMask = totalMasks - 1;
  const maxSubsets = solve(fullMask);
  if (maxSubsets <= 0) {
    return null;
  }

  const partition = [];
  let cursor = fullMask;
  while (cursor > 0) {
    const chosen = memoChoice.get(cursor);
    if (!chosen) return null;
    const group = [];
    for (let i = 0; i < n; i += 1) {
      if (chosen & (1 << i)) {
        group.push({ ...nodes[i] });
      }
    }
    partition.push(group);
    cursor ^= chosen;
  }

  return partition;
}

/**
 * Matches creditors and debtors within a zero-sum group greedily (largest creditor <-> largest debtor).
 */
function greedySettleSubset(nodes, transfers) {
  const creditors = nodes
    .filter((n) => n.netCents > 0)
    .map((n) => ({ ...n }));
  const debtors = nodes
    .filter((n) => n.netCents < 0)
    .map((n) => ({ ...n, oweCents: -n.netCents }));

  while (creditors.length > 0 && debtors.length > 0) {
    creditors.sort((a, b) => b.netCents - a.netCents || a.memberId - b.memberId);
    debtors.sort((a, b) => b.oweCents - a.oweCents || a.memberId - b.memberId);

    const c = creditors[0];
    const d = debtors[0];
    const settle = Math.min(c.netCents, d.oweCents);

    transfers.push({
      fromMemberId: d.memberId,
      fromName: d.name,
      toMemberId: c.memberId,
      toName: c.name,
      amountCents: settle,
    });

    c.netCents -= settle;
    d.oweCents -= settle;

    if (c.netCents === 0) creditors.shift();
    if (d.oweCents === 0) debtors.shift();
  }
}

function sortTransfers(transfers) {
  return transfers.sort(
    (a, b) =>
      b.amountCents - a.amountCents ||
      a.fromMemberId - b.fromMemberId ||
      a.toMemberId - b.toMemberId,
  );
}
