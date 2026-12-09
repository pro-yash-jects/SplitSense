import {
  computeExpenseSplits,
  fromMinorUnits,
  getCurrencyConfig,
  toMinorUnits,
} from '../domain/money.js';
import { computeGroupLedger } from '../domain/simplifier.js';
import { ConflictError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';

const AVATAR_PALETTE = [
  '#4f46e5',
  '#0891b2',
  '#059669',
  '#d97706',
  '#db2777',
  '#7c3aed',
  '#2563eb',
  '#dc2626',
  '#0d9488',
  '#ca8a04',
];

export const GROUP_PRESETS = {
  'tahoe-trip': {
    key: 'tahoe-trip',
    name: 'Lake Tahoe Weekend',
    description: 'Cabin stay, carpool fuel, groceries & ski rentals — demonstrates graph simplification',
    currency: 'USD',
    members: ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah'],
    expenses: [
      {
        paidBy: 'Aarav',
        amount: 640.0,
        description: 'Lakefront cabin booking (2 nights)',
        category: 'Lodging',
        splitType: 'equal',
        participants: ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah'],
        daysAgo: 4,
      },
      {
        paidBy: 'Maya',
        amount: 185.5,
        description: 'Trader Joe’s cabin groceries & snacks',
        category: 'Groceries',
        splitType: 'shares',
        splits: [
          { name: 'Aarav', value: 1 },
          { name: 'Maya', value: 1 },
          { name: 'Liam', value: 1.5 },
          { name: 'Sophia', value: 1 },
          { name: 'Noah', value: 1.5 },
        ],
        daysAgo: 3,
      },
      {
        paidBy: 'Liam',
        amount: 142.0,
        description: 'SUV rental fuel & bridge tolls',
        category: 'Travel & Transit',
        splitType: 'equal',
        participants: ['Maya', 'Liam', 'Sophia', 'Noah'],
        daysAgo: 3,
      },
      {
        paidBy: 'Sophia',
        amount: 210.0,
        description: 'Fireside dinner & hot chocolate',
        category: 'Food & Dining',
        splitType: 'percentage',
        splits: [
          { name: 'Aarav', value: 25 },
          { name: 'Maya', value: 20 },
          { name: 'Liam', value: 20 },
          { name: 'Sophia', value: 20 },
          { name: 'Noah', value: 15 },
        ],
        daysAgo: 2,
      },
      {
        paidBy: 'Noah',
        amount: 175.0,
        description: 'Kayak & paddleboard group pass',
        category: 'Entertainment',
        splitType: 'exact',
        splits: [
          { name: 'Aarav', amount: 45 },
          { name: 'Maya', amount: 35 },
          { name: 'Liam', amount: 35 },
          { name: 'Sophia', amount: 25 },
          { name: 'Noah', amount: 35 },
        ],
        daysAgo: 1,
      },
      {
        paidBy: 'Maya',
        amount: 68.0,
        description: 'Morning espresso & bakery run',
        category: 'Food & Dining',
        splitType: 'equal',
        participants: ['Aarav', 'Maya', 'Sophia'],
        daysAgo: 0,
      },
    ],
    settlements: [
      {
        from: 'Liam',
        to: 'Aarav',
        amount: 50.0,
        method: 'PayPal / Venmo',
        note: 'Partial cabin advance',
        daysAgo: 1,
      },
    ],
  },
  'goa-trip': {
    key: 'goa-trip',
    name: 'Goa Coastal Escape',
    description: 'Villa, scooter rentals, beach shack dinners in INR',
    currency: 'INR',
    members: ['Rohan', 'Ananya', 'Kabir', 'Diya'],
    expenses: [
      {
        paidBy: 'Rohan',
        amount: 18000,
        description: 'Anjuna heritage villa (3 nights)',
        category: 'Lodging',
        splitType: 'equal',
        participants: ['Rohan', 'Ananya', 'Kabir', 'Diya'],
        daysAgo: 3,
      },
      {
        paidBy: 'Ananya',
        amount: 4200,
        description: 'Scooter rentals & petrol',
        category: 'Travel & Transit',
        splitType: 'equal',
        participants: ['Rohan', 'Ananya', 'Kabir', 'Diya'],
        daysAgo: 2,
      },
      {
        paidBy: 'Kabir',
        amount: 5600,
        description: 'Thalassa sunset dinner',
        category: 'Food & Dining',
        splitType: 'equal',
        participants: ['Rohan', 'Ananya', 'Kabir', 'Diya'],
        daysAgo: 1,
      },
      {
        paidBy: 'Diya',
        amount: 3400,
        description: 'Parasailing & water sports',
        category: 'Entertainment',
        splitType: 'equal',
        participants: ['Ananya', 'Kabir', 'Diya'],
        daysAgo: 0,
      },
    ],
    settlements: [],
  },
  'apartment-4b': {
    key: 'apartment-4b',
    name: 'Apartment 4B Shared',
    description: 'Monthly rent, fiber internet, electricity & household supplies',
    currency: 'USD',
    members: ['Elena', 'Marcus', 'Priya'],
    expenses: [
      {
        paidBy: 'Elena',
        amount: 2400.0,
        description: 'Monthly apartment rent (master vs standard rooms)',
        category: 'Utilities & Rent',
        splitType: 'percentage',
        splits: [
          { name: 'Elena', value: 40 },
          { name: 'Marcus', value: 30 },
          { name: 'Priya', value: 30 },
        ],
        daysAgo: 5,
      },
      {
        paidBy: 'Marcus',
        amount: 114.6,
        description: 'Electricity + gigabit fiber bill',
        category: 'Utilities & Rent',
        splitType: 'equal',
        participants: ['Elena', 'Marcus', 'Priya'],
        daysAgo: 2,
      },
      {
        paidBy: 'Priya',
        amount: 87.3,
        description: 'Household cleaning & paper supplies',
        category: 'Shopping',
        splitType: 'equal',
        participants: ['Elena', 'Marcus', 'Priya'],
        daysAgo: 1,
      },
    ],
    settlements: [],
  },
};

export class GroupService {
  constructor(repo) {
    this.repo = repo;
  }

  listPresets() {
    return Object.values(GROUP_PRESETS).map(({ key, name, description, currency, members, expenses }) => ({
      key,
      name,
      description,
      currency,
      memberCount: members.length,
      expenseCount: expenses.length,
    }));
  }

  listGroups() {
    return this.repo.listGroupsWithSummary();
  }

  ensureDemoSeeded() {
    const existing = this.repo.listGroupsWithSummary();
    if (existing.length > 0) return null;
    return this.createGroupFromPreset('tahoe-trip');
  }

  createGroup({ name, description = '', currency = 'USD', preset }) {
    if (preset) {
      return this.createGroupFromPreset(preset, { nameOverride: name, descriptionOverride: description, currencyOverride: currency });
    }
    const cfg = getCurrencyConfig(currency);
    return this.repo.runInTransaction(() => {
      const group = this.repo.createGroup({
        name,
        description,
        currency: cfg.code,
      });
      this.repo.addActivity(group.id, {
        action: 'GROUP_CREATED',
        entityType: 'group',
        entityId: group.id,
        summary: `Created group "${group.name}" (${cfg.code})`,
      });
      return this.getGroupDashboard(group.id);
    });
  }

  createGroupFromPreset(presetKey, overrides = {}) {
    const preset = GROUP_PRESETS[presetKey];
    if (!preset) {
      throw new ValidationError(`Unknown preset "${presetKey}".`);
    }

    const groupName = overrides.nameOverride || preset.name;
    const groupDesc = overrides.descriptionOverride || preset.description;
    const currencyCfg = getCurrencyConfig(overrides.currencyOverride || preset.currency);

    const groupId = this.repo.runInTransaction(() => {
      const group = this.repo.createGroup({
        name: groupName,
        description: groupDesc,
        currency: currencyCfg.code,
      });

      const memberIdByName = new Map();
      preset.members.forEach((memberName, idx) => {
        const created = this.repo.addMember(group.id, {
          name: memberName,
          avatarColor: AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
        });
        memberIdByName.set(memberName, created.id);
      });

      const nowMs = Date.now();
      for (const exp of preset.expenses) {
        const paidByMemberId = memberIdByName.get(exp.paidBy);
        const amountCents = toMinorUnits(exp.amount, currencyCfg.minorUnitDigits);
        const participantIds = (exp.participants || []).map((n) => memberIdByName.get(n));
        const rawSplits = (exp.splits || []).map((s) => ({
          memberId: memberIdByName.get(s.name),
          amount: s.amount,
          value: s.value,
        }));

        const computedSplits = computeExpenseSplits({
          amountCents,
          splitType: exp.splitType,
          participantIds,
          splits: rawSplits,
          minorUnitDigits: currencyCfg.minorUnitDigits,
        });

        const incurredAt = new Date(nowMs - (exp.daysAgo || 0) * 86400_000).toISOString();
        const createdExp = this.repo.createExpense(group.id, {
          paidByMemberId,
          amountCents,
          description: exp.description,
          category: exp.category,
          splitType: exp.splitType,
          incurredAt,
          splits: computedSplits,
        });

        this.repo.addActivity(group.id, {
          action: 'EXPENSE_ADDED',
          entityType: 'expense',
          entityId: createdExp.id,
          summary: `${exp.paidBy} paid ${exp.amount.toFixed(currencyCfg.minorUnitDigits)} for "${exp.description}"`,
        });
      }

      for (const st of preset.settlements || []) {
        const fromId = memberIdByName.get(st.from);
        const toId = memberIdByName.get(st.to);
        const amountCents = toMinorUnits(st.amount, currencyCfg.minorUnitDigits);
        const settledAt = new Date(nowMs - (st.daysAgo || 0) * 86400_000).toISOString();
        const createdSettlement = this.repo.createSettlement(group.id, {
          fromMemberId: fromId,
          toMemberId: toId,
          amountCents,
          method: st.method,
          note: st.note,
          settledAt,
        });

        this.repo.addActivity(group.id, {
          action: 'SETTLEMENT_RECORDED',
          entityType: 'settlement',
          entityId: createdSettlement.id,
          summary: `${st.from} settled ${st.amount.toFixed(currencyCfg.minorUnitDigits)} with ${st.to}`,
        });
      }

      return group.id;
    });

    return this.getGroupDashboard(groupId);
  }

  updateGroup(groupId, payload) {
    const group = this.#requireGroup(groupId);
    if (payload.currency) {
      getCurrencyConfig(payload.currency);
    }
    const updated = this.repo.updateGroup(group.id, payload);
    this.repo.addActivity(group.id, {
      action: 'GROUP_UPDATED',
      entityType: 'group',
      entityId: group.id,
      summary: `Updated group settings for "${updated.name}"`,
    });
    return this.getGroupDashboard(group.id);
  }

  deleteGroup(groupId) {
    this.#requireGroup(groupId);
    return this.repo.deleteGroup(groupId);
  }

  getGroupDashboard(groupId) {
    return this.repo.runInTransaction(() => {
      const group = this.#requireGroup(groupId);
      const currency = getCurrencyConfig(group.currency);
      const members = this.repo.listMembers(groupId);
      const expenses = this.repo.listExpenses(groupId);
      const settlements = this.repo.listSettlements(groupId);
      const activity = this.repo.listActivity(groupId, 40);

      const ledger = computeGroupLedger({ members, expenses, settlements });
      const categoryBreakdown = computeCategoryBreakdown(expenses, ledger.metrics.totalSpendCents);

      return {
        group: {
          ...group,
          currencyConfig: currency,
        },
        members,
        expenses,
        settlements,
        ledger,
        categoryBreakdown,
        activity,
      };
    });
  }

  addMember(groupId, { name, avatarColor }) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const existing = this.repo.getMemberByName(groupId, name);
      if (existing) {
        throw new ConflictError(`Member "${name}" already exists in this group.`);
      }
      const currentMembers = this.repo.listMembers(groupId);
      const color = avatarColor || AVATAR_PALETTE[currentMembers.length % AVATAR_PALETTE.length];
      const member = this.repo.addMember(groupId, { name, avatarColor: color });
      this.repo.addActivity(groupId, {
        action: 'MEMBER_ADDED',
        entityType: 'member',
        entityId: member.id,
        summary: `Added member "${member.name}"`,
      });
      return member;
    });
  }

  removeMember(groupId, memberId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const member = this.repo.getMemberById(groupId, memberId);
      if (!member) {
        throw new NotFoundError('Member not found in this group.');
      }

      const refs = this.repo.countMemberReferences(memberId);
      const totalRefs = refs.paidCount + refs.splitCount + refs.settlementCount;
      if (totalRefs > 0) {
        throw new ConflictError(
          `Cannot remove "${member.name}" while they appear in ${refs.paidCount + refs.splitCount} expense record(s) and ${refs.settlementCount} settlement(s).`,
        );
      }

      this.repo.deleteMember(groupId, memberId);
      this.repo.addActivity(groupId, {
        action: 'MEMBER_REMOVED',
        entityType: 'member',
        entityId: memberId,
        summary: `Removed member "${member.name}"`,
      });
      return true;
    });
  }

  createExpense(groupId, payload) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const memberMap = new Map(members.map((m) => [m.id, m]));
      const payer = memberMap.get(payload.paidByMemberId);
      if (!payer) {
        throw new ValidationError('Selected payer does not belong to this group.');
      }
      if (members.length < 1) {
        throw new ValidationError('Add at least one member before logging expenses.');
      }

      const amountCents =
        payload.amountCents !== undefined
          ? payload.amountCents
          : toMinorUnits(payload.amount, currency.minorUnitDigits);

      if (amountCents <= 0) {
        throw new ValidationError('Expense amount must be greater than zero.');
      }

      const participantIds =
        payload.participantIds && payload.participantIds.length > 0
          ? payload.participantIds
          : members.map((m) => m.id);

      for (const pid of participantIds) {
        if (!memberMap.has(pid)) {
          throw new ValidationError(`Participant ID ${pid} does not belong to this group.`);
        }
      }
      for (const s of payload.splits || []) {
        if (!memberMap.has(s.memberId)) {
          throw new ValidationError(`Split participant ID ${s.memberId} does not belong to this group.`);
        }
      }

      const computedSplits = computeExpenseSplits({
        amountCents,
        splitType: payload.splitType || 'equal',
        participantIds,
        splits: payload.splits || [],
        minorUnitDigits: currency.minorUnitDigits,
      });

      const incurredAt = normalizeIsoDate(payload.incurredAt);
      const expense = this.repo.createExpense(groupId, {
        paidByMemberId: payer.id,
        amountCents,
        description: payload.description,
        category: payload.category || 'Other',
        splitType: payload.splitType || 'equal',
        incurredAt,
        splits: computedSplits,
      });

      const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(currency.minorUnitDigits);
      this.repo.addActivity(groupId, {
        action: 'EXPENSE_ADDED',
        entityType: 'expense',
        entityId: expense.id,
        summary: `${payer.name} paid ${currency.symbol}${displayAmt} for "${expense.description}"`,
      });

      return expense;
    });
  }

  updateExpense(groupId, expenseId, payload) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const existing = this.repo.getExpenseById(groupId, expenseId);
      if (!existing) {
        throw new NotFoundError('Expense not found.');
      }

      const members = this.repo.listMembers(groupId);
      const memberMap = new Map(members.map((m) => [m.id, m]));
      const payer = memberMap.get(payload.paidByMemberId);
      if (!payer) {
        throw new ValidationError('Selected payer does not belong to this group.');
      }

      const amountCents =
        payload.amountCents !== undefined
          ? payload.amountCents
          : toMinorUnits(payload.amount, currency.minorUnitDigits);

      const participantIds =
        payload.participantIds && payload.participantIds.length > 0
          ? payload.participantIds
          : members.map((m) => m.id);

      for (const pid of participantIds) {
        if (!memberMap.has(pid)) {
          throw new ValidationError(`Participant ID ${pid} does not belong to this group.`);
        }
      }
      for (const s of payload.splits || []) {
        if (!memberMap.has(s.memberId)) {
          throw new ValidationError(`Split participant ID ${s.memberId} does not belong to this group.`);
        }
      }

      const computedSplits = computeExpenseSplits({
        amountCents,
        splitType: payload.splitType || 'equal',
        participantIds,
        splits: payload.splits || [],
        minorUnitDigits: currency.minorUnitDigits,
      });

      const incurredAt = normalizeIsoDate(payload.incurredAt || existing.incurredAt);
      const updated = this.repo.updateExpense(groupId, expenseId, {
        paidByMemberId: payer.id,
        amountCents,
        description: payload.description,
        category: payload.category || 'Other',
        splitType: payload.splitType || 'equal',
        incurredAt,
        splits: computedSplits,
      });

      const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(currency.minorUnitDigits);
      this.repo.addActivity(groupId, {
        action: 'EXPENSE_UPDATED',
        entityType: 'expense',
        entityId: updated.id,
        summary: `Updated "${updated.description}" (${currency.symbol}${displayAmt})`,
      });

      return updated;
    });
  }

  deleteExpense(groupId, expenseId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const existing = this.repo.getExpenseById(groupId, expenseId);
      if (!existing) {
        throw new NotFoundError('Expense not found.');
      }
      this.repo.deleteExpense(groupId, expenseId);
      this.repo.addActivity(groupId, {
        action: 'EXPENSE_DELETED',
        entityType: 'expense',
        entityId: expenseId,
        summary: `Deleted expense "${existing.description}"`,
      });
      return true;
    });
  }

  createSettlement(groupId, payload) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const fromMember = this.repo.getMemberById(groupId, payload.fromMemberId);
      const toMember = this.repo.getMemberById(groupId, payload.toMemberId);
      if (!fromMember || !toMember) {
        throw new ValidationError('Both settlement members must belong to this group.');
      }
      if (fromMember.id === toMember.id) {
        throw new ValidationError('Payer and recipient must be different members.');
      }

      const amountCents =
        payload.amountCents !== undefined
          ? payload.amountCents
          : toMinorUnits(payload.amount, currency.minorUnitDigits);

      if (amountCents <= 0) {
        throw new ValidationError('Settlement amount must be greater than zero.');
      }

      const settledAt = normalizeIsoDate(payload.settledAt);
      const settlement = this.repo.createSettlement(groupId, {
        fromMemberId: fromMember.id,
        toMemberId: toMember.id,
        amountCents,
        method: payload.method || 'Other',
        note: payload.note || '',
        settledAt,
      });

      const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(currency.minorUnitDigits);
      this.repo.addActivity(groupId, {
        action: 'SETTLEMENT_RECORDED',
        entityType: 'settlement',
        entityId: settlement.id,
        summary: `${fromMember.name} settled ${currency.symbol}${displayAmt} with ${toMember.name}`,
      });

      return settlement;
    });
  }

  deleteSettlement(groupId, settlementId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const existing = this.repo.getSettlementById(groupId, settlementId);
      if (!existing) {
        throw new NotFoundError('Settlement not found.');
      }
      this.repo.deleteSettlement(groupId, settlementId);
      this.repo.addActivity(groupId, {
        action: 'SETTLEMENT_DELETED',
        entityType: 'settlement',
        entityId: settlementId,
        summary: `Reverted settlement from ${existing.fromName} to ${existing.toName}`,
      });
      return true;
    });
  }

  exportGroupCsv(groupId) {
    const dashboard = this.getGroupDashboard(groupId);
    const { group, expenses, settlements } = dashboard;
    const digits = group.currencyConfig.minorUnitDigits;

    const lines = [
      ['Type', 'Date', 'Description / Note', 'Category / Method', 'Paid By / From', 'To / Split Mode', `Amount (${group.currency})`, 'Split Breakdown'].map(escapeCsv).join(','),
    ];

    for (const exp of expenses) {
      const amt = fromMinorUnits(exp.amountCents, digits).toFixed(digits);
      const breakdown = exp.splits
        .map((s) => `${s.memberName}: ${fromMinorUnits(s.shareCents, digits).toFixed(digits)}`)
        .join('; ');
      lines.push(
        [
          'Expense',
          exp.incurredAt,
          exp.description,
          exp.category,
          exp.paidByName,
          exp.splitType,
          amt,
          breakdown,
        ]
          .map(escapeCsv)
          .join(','),
      );
    }

    for (const st of settlements) {
      const amt = fromMinorUnits(st.amountCents, digits).toFixed(digits);
      lines.push(
        [
          'Settlement',
          st.settledAt,
          st.note || 'Settlement payment',
          st.method,
          st.fromName,
          st.toName,
          amt,
          `${st.fromName} -> ${st.toName}`,
        ]
          .map(escapeCsv)
          .join(','),
      );
    }

    return {
      filename: `${slugify(group.name)}-ledger.csv`,
      csv: lines.join('\r\n'),
    };
  }

  // --- Legacy API Compatibility Layer ---
  getOrCreateLegacyDefaultGroup() {
    let group = this.repo.getFirstGroup();
    if (!group) {
      group = this.repo.createGroup({
        name: 'Default Group',
        description: 'Shared expenses workspace',
        currency: 'USD',
      });
    }
    return group;
  }

  legacyGetMembers() {
    const group = this.getOrCreateLegacyDefaultGroup();
    return this.repo.listMembers(group.id).map((m) => m.name);
  }

  legacyAddMember(name) {
    const group = this.getOrCreateLegacyDefaultGroup();
    this.addMember(group.id, { name });
    return this.repo.listMembers(group.id).map((m) => m.name);
  }

  legacyGetExpenses() {
    const group = this.getOrCreateLegacyDefaultGroup();
    const cfg = getCurrencyConfig(group.currency);
    return this.repo.listExpenses(group.id).map((e) => ({
      id: e.id,
      paidBy: e.paidByName,
      amount: fromMinorUnits(e.amountCents, cfg.minorUnitDigits),
      description: e.description,
      date: e.incurredAt,
    }));
  }

  legacyAddExpense({ paidBy, amount, description }) {
    const group = this.getOrCreateLegacyDefaultGroup();
    const members = this.repo.listMembers(group.id);
    if (members.length < 2) {
      throw new ValidationError('Need at least 2 members to share expenses.');
    }
    const payer = members.find((m) => m.name.toLowerCase() === paidBy.toLowerCase());
    if (!payer) {
      throw new ValidationError(`Member "${paidBy}" does not exist.`);
    }
    const exp = this.createExpense(group.id, {
      paidByMemberId: payer.id,
      amount,
      description: description || 'Shared expense',
      splitType: 'equal',
      participantIds: members.map((m) => m.id),
    });
    const cfg = getCurrencyConfig(group.currency);
    return {
      id: exp.id,
      paidBy: exp.paidByName,
      amount: fromMinorUnits(exp.amountCents, cfg.minorUnitDigits),
      description: exp.description,
      date: exp.incurredAt,
    };
  }

  legacyGetDebts(memberName = null) {
    const group = this.getOrCreateLegacyDefaultGroup();
    const cfg = getCurrencyConfig(group.currency);
    const dashboard = this.getGroupDashboard(group.id);
    const formatted = dashboard.ledger.simplifiedDebts.map((t) => ({
      ower: t.fromName,
      receiver: t.toName,
      amount: fromMinorUnits(t.amountCents, cfg.minorUnitDigits),
    }));
    if (!memberName) return formatted;
    return formatted.filter((d) => d.ower === memberName || d.receiver === memberName);
  }

  #requireGroup(groupId) {
    const group = this.repo.getGroupById(groupId);
    if (!group) {
      throw new NotFoundError(`Group ${groupId} not found.`);
    }
    return group;
  }
}

function computeCategoryBreakdown(expenses, totalSpendCents) {
  const byCategory = new Map();
  for (const exp of expenses) {
    byCategory.set(exp.category, (byCategory.get(exp.category) || 0) + exp.amountCents);
  }
  return [...byCategory.entries()]
    .map(([category, amountCents]) => ({
      category,
      amountCents,
      percent: totalSpendCents > 0 ? Math.round((amountCents / totalSpendCents) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.amountCents - a.amountCents);
}

function normalizeIsoDate(input) {
  if (!input) return new Date().toISOString();
  const parsed = new Date(input);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationError(`Invalid date format: "${input}".`);
  }
  return parsed.toISOString();
}

function escapeCsv(val) {
  const str = String(val ?? '');
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function slugify(text) {
  return String(text || 'group')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'group';
}
