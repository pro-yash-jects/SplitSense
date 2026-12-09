import {
  computeExpenseSplits,
  fromMinorUnits,
  getCurrencyConfig,
  toMinorUnits,
} from '../domain/money.js';
import { computeGroupLedger } from '../domain/simplifier.js';
import { ConflictError, NotFoundError, ValidationError } from '../middleware/errorHandler.js';
import { generateInviteCode } from '../security/authCrypto.js';
import {
  assertCanCreateExpense,
  assertCanCreateSettlement,
  assertCanDeleteGroup,
  assertCanDeleteSettlement,
  assertCanManageMembers,
  assertCanManageRecurring,
  assertCanModifyExpense,
  assertCanRemoveMember,
  assertCanUpdateGroup,
  assertCanUpdateMemberRole,
  assertGroupMember,
} from './authorization.js';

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
    description:
      'Cabin stay, carpool fuel, groceries & ski rentals — demonstrates graph simplification',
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
    recurring: [
      {
        paidBy: 'Aarav',
        amount: 45.0,
        description: 'Cabin Wi-Fi & trash pass',
        category: 'Utilities & Rent',
        splitType: 'equal',
        participants: ['Aarav', 'Maya', 'Liam', 'Sophia', 'Noah'],
        frequency: 'monthly',
        daysAhead: 26,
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
    recurring: [],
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
    recurring: [
      {
        paidBy: 'Elena',
        amount: 2400.0,
        description: 'Monthly apartment rent',
        category: 'Utilities & Rent',
        splitType: 'percentage',
        splits: [
          { name: 'Elena', value: 40 },
          { name: 'Marcus', value: 30 },
          { name: 'Priya', value: 30 },
        ],
        frequency: 'monthly',
        daysAhead: 25,
      },
    ],
  },
};

export class GroupService {
  constructor(repo) {
    this.repo = repo;
  }

  listPresets() {
    return Object.values(GROUP_PRESETS).map(
      ({ key, name, description, currency, members, expenses }) => ({
        key,
        name,
        description,
        currency,
        memberCount: members.length,
        expenseCount: expenses.length,
      }),
    );
  }

  listGroups(userId) {
    return this.repo.listGroupsForUser(userId);
  }

  ensureDemoSeeded(authService) {
    const demoUsers = authService.ensureDemoUsers();
    if (!demoUsers) return null;

    const existing = this.repo.listAllGroups();
    if (existing.length === 0) {
      return this.createGroupFromPreset('tahoe-trip', {
        ownerUser: demoUsers.aarav,
        coDemoUser: demoUsers.maya,
      });
    }

    // Backfill invite codes & demo ownership links on upgraded pre-auth volumes
    this.repo.runInTransaction(() => {
      for (const g of existing) {
        if (!g.inviteCode) {
          this.repo.updateGroup(g.id, {
            inviteCode: generateInviteCode(),
            createdByUserId: g.createdByUserId || demoUsers.aarav.id,
          });
        }
        const members = this.repo.listMembers(g.id);
        const hasAnyUser = members.some((m) => m.userId !== null);
        if (!hasAnyUser && members.length > 0) {
          const aaravMember = members.find((m) => m.name.toLowerCase() === 'aarav') || members[0];
          this.repo.updateMember(g.id, aaravMember.id, {
            userId: demoUsers.aarav.id,
            role: 'owner',
          });
          const mayaMember = members.find((m) => m.name.toLowerCase() === 'maya');
          if (mayaMember && mayaMember.id !== aaravMember.id) {
            this.repo.updateMember(g.id, mayaMember.id, {
              userId: demoUsers.maya.id,
              role: 'member',
            });
          }
        }
      }
    });
    return null;
  }

  createGroup({ name, description = '', currency = 'USD', preset }, user) {
    if (preset) {
      return this.createGroupFromPreset(preset, {
        nameOverride: name,
        descriptionOverride: description,
        currencyOverride: currency,
        ownerUser: user,
      });
    }

    const cfg = getCurrencyConfig(currency);
    const groupId = this.repo.runInTransaction(() => {
      const group = this.repo.createGroup({
        name,
        description,
        currency: cfg.code,
        inviteCode: generateInviteCode(),
        createdByUserId: user.id,
      });
      this.repo.addMember(group.id, {
        name: user.name,
        avatarColor: AVATAR_PALETTE[0],
        userId: user.id,
        role: 'owner',
      });
      this.repo.addActivity(group.id, {
        action: 'GROUP_CREATED',
        entityType: 'group',
        entityId: group.id,
        summary: `${user.name} created group "${group.name}" (${cfg.code})`,
      });
      return group.id;
    });

    return this.getGroupDashboard(groupId, user.id);
  }

  createGroupFromPreset(presetKey, overrides = {}) {
    const preset = GROUP_PRESETS[presetKey];
    if (!preset) {
      throw new ValidationError(`Unknown preset "${presetKey}".`);
    }

    const ownerUser = overrides.ownerUser || null;
    const coDemoUser = overrides.coDemoUser || null;
    const groupName = overrides.nameOverride || preset.name;
    const groupDesc = overrides.descriptionOverride || preset.description;
    const currencyCfg = getCurrencyConfig(overrides.currencyOverride || preset.currency);

    const groupId = this.repo.runInTransaction(() => {
      const group = this.repo.createGroup({
        name: groupName,
        description: groupDesc,
        currency: currencyCfg.code,
        inviteCode: generateInviteCode(),
        createdByUserId: ownerUser?.id || null,
      });

      const memberIdByName = new Map();
      let ownerAssigned = false;

      preset.members.forEach((memberName, idx) => {
        let userId = null;
        let role = 'member';

        if (ownerUser) {
          if (
            (ownerUser.email === 'aarav@splitsense.dev' && memberName === 'Aarav') ||
            (!ownerAssigned && idx === 0 && ownerUser.email !== 'maya@splitsense.dev')
          ) {
            userId = ownerUser.id;
            role = 'owner';
            ownerAssigned = true;
          }
        }
        if (!userId && coDemoUser && memberName === 'Maya') {
          userId = coDemoUser.id;
          role = 'member';
        }
        if (!userId && ownerUser && ownerUser.email === 'maya@splitsense.dev' && memberName === 'Maya') {
          userId = ownerUser.id;
          role = 'owner';
          ownerAssigned = true;
        }

        const created = this.repo.addMember(group.id, {
          name: memberName,
          avatarColor: AVATAR_PALETTE[idx % AVATAR_PALETTE.length],
          userId,
          role,
        });
        memberIdByName.set(memberName, created.id);
      });

      // If preset members did not include creator (e.g. custom registered user loading preset), add creator as owner
      if (ownerUser && !ownerAssigned) {
        const existingByName = this.repo.getMemberByName(group.id, ownerUser.name);
        if (existingByName) {
          this.repo.updateMember(group.id, existingByName.id, {
            userId: ownerUser.id,
            role: 'owner',
          });
        } else {
          this.repo.addMember(group.id, {
            name: ownerUser.name,
            avatarColor: AVATAR_PALETTE[preset.members.length % AVATAR_PALETTE.length],
            userId: ownerUser.id,
            role: 'owner',
          });
        }
      }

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
          createdByUserId: ownerUser?.id || null,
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
          createdByUserId: ownerUser?.id || null,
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

      for (const rec of preset.recurring || []) {
        const paidByMemberId = memberIdByName.get(rec.paidBy);
        const amountCents = toMinorUnits(rec.amount, currencyCfg.minorUnitDigits);
        const participantIds = (rec.participants || []).map((n) => memberIdByName.get(n));
        const splits = (rec.splits || []).map((s) => ({
          memberId: memberIdByName.get(s.name),
          value: s.value,
        }));
        const nextDueAt = new Date(nowMs + (rec.daysAhead || 7) * 86400_000).toISOString();

        this.repo.createRecurring(group.id, {
          createdByUserId: ownerUser?.id || null,
          paidByMemberId,
          amountCents,
          description: rec.description,
          category: rec.category,
          splitType: rec.splitType,
          splitConfig: { participantIds, splits },
          frequency: rec.frequency,
          nextDueAt,
        });
      }

      return group.id;
    });

    if (ownerUser) {
      return this.getGroupDashboard(groupId, ownerUser.id);
    }
    return this.repo.getGroupById(groupId);
  }

  joinGroupByInviteCode(inviteCode, user) {
    return this.repo.runInTransaction(() => {
      const group = this.repo.getGroupByInviteCode(inviteCode);
      if (!group) {
        throw new NotFoundError('Invalid invite code. Check the code and try again.');
      }

      const existingLink = this.repo.getMemberByUserId(group.id, user.id);
      if (existingLink) {
        return this.getGroupDashboard(group.id, user.id);
      }

      const existingByName = this.repo.getMemberByName(group.id, user.name);
      if (existingByName && !existingByName.userId) {
        this.repo.updateMember(group.id, existingByName.id, { userId: user.id });
      } else {
        const members = this.repo.listMembers(group.id);
        let memberName = user.name;
        if (this.repo.getMemberByName(group.id, memberName)) {
          memberName = `${user.name} (${user.id})`;
        }
        this.repo.addMember(group.id, {
          name: memberName,
          avatarColor: AVATAR_PALETTE[members.length % AVATAR_PALETTE.length],
          userId: user.id,
          role: 'member',
        });
      }

      this.repo.addActivity(group.id, {
        action: 'MEMBER_JOINED',
        entityType: 'member',
        entityId: user.id,
        summary: `${user.name} joined the group via invite code`,
      });

      return this.getGroupDashboard(group.id, user.id);
    });
  }

  rotateInviteCode(groupId, userId) {
    const group = this.#requireGroup(groupId);
    const members = this.repo.listMembers(groupId);
    const actor = assertGroupMember(members, userId);
    assertCanManageMembers(actor);

    const newCode = generateInviteCode();
    this.repo.updateGroup(group.id, { inviteCode: newCode });
    this.repo.addActivity(group.id, {
      action: 'INVITE_ROTATED',
      entityType: 'group',
      entityId: group.id,
      summary: `${actor.name} rotated the group invite code`,
    });
    return this.getGroupDashboard(groupId, userId);
  }

  updateGroup(groupId, payload, userId) {
    const group = this.#requireGroup(groupId);
    const members = this.repo.listMembers(groupId);
    const actor = assertGroupMember(members, userId);
    assertCanUpdateGroup(actor);

    if (payload.currency) {
      getCurrencyConfig(payload.currency);
    }
    const updated = this.repo.updateGroup(group.id, payload);
    this.repo.addActivity(group.id, {
      action: 'GROUP_UPDATED',
      entityType: 'group',
      entityId: group.id,
      summary: `${actor.name} updated group settings for "${updated.name}"`,
    });
    return this.getGroupDashboard(group.id, userId);
  }

  deleteGroup(groupId, userId) {
    this.#requireGroup(groupId);
    const members = this.repo.listMembers(groupId);
    const actor = assertGroupMember(members, userId);
    assertCanDeleteGroup(actor);
    return this.repo.deleteGroup(groupId);
  }

  getGroupDashboard(groupId, userId) {
    return this.repo.runInTransaction(() => {
      const group = this.#requireGroup(groupId);
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);

      const currency = getCurrencyConfig(group.currency);
      const expenses = this.repo.listExpenses(groupId);
      const settlements = this.repo.listSettlements(groupId);
      const recurring = this.repo.listRecurring(groupId);
      const activity = this.repo.listActivity(groupId, 40);

      const ledger = computeGroupLedger({ members, expenses, settlements });
      const categoryBreakdown = computeCategoryBreakdown(expenses, ledger.metrics.totalSpendCents);

      return {
        group: {
          ...group,
          currencyConfig: currency,
        },
        myMembership: {
          memberId: actor.id,
          role: actor.role,
          name: actor.name,
        },
        members,
        expenses,
        settlements,
        recurring,
        ledger,
        categoryBreakdown,
        activity,
      };
    });
  }

  addMember(groupId, { name, email, role = 'member', avatarColor }, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageMembers(actor);

      let linkedUser = null;
      if (email) {
        linkedUser = this.repo.getUserAuthByEmail(email);
        if (!linkedUser) {
          throw new NotFoundError(
            `No registered SplitSense user found for "${email}". Leave email blank to add an offline participant, or share the group invite code.`,
          );
        }
        const alreadyLinked = this.repo.getMemberByUserId(groupId, linkedUser.id);
        if (alreadyLinked) {
          throw new ConflictError(`${linkedUser.name} is already linked to this group.`);
        }
      }

      const existing = this.repo.getMemberByName(groupId, name);
      if (existing) {
        throw new ConflictError(`Member "${name}" already exists in this group.`);
      }

      const color = avatarColor || AVATAR_PALETTE[members.length % AVATAR_PALETTE.length];
      const member = this.repo.addMember(groupId, {
        name,
        avatarColor: color,
        userId: linkedUser?.id || null,
        role: linkedUser ? role : 'member',
      });
      this.repo.addActivity(groupId, {
        action: 'MEMBER_ADDED',
        entityType: 'member',
        entityId: member.id,
        summary: `${actor.name} added member "${member.name}"${linkedUser ? ` (${member.role})` : ' (guest)'}`,
      });
      return member;
    });
  }

  updateMemberRole(groupId, memberId, { role }, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const target = members.find((m) => m.id === memberId);
      if (!target) {
        throw new NotFoundError('Member not found in this group.');
      }
      if (!target.userId) {
        throw new ValidationError('Guest participants without linked accounts cannot hold elevated roles.');
      }
      assertCanUpdateMemberRole(actor, target, role);

      if (target.role === 'owner' && role !== 'owner') {
        const ownerCount = members.filter((m) => m.role === 'owner').length;
        if (ownerCount <= 1) {
          throw new ConflictError('Group must retain at least one owner.');
        }
      }

      const updated = this.repo.updateMember(groupId, memberId, { role });
      this.repo.addActivity(groupId, {
        action: 'ROLE_UPDATED',
        entityType: 'member',
        entityId: memberId,
        summary: `${actor.name} updated ${updated.name}'s role to ${role}`,
      });
      return updated;
    });
  }

  removeMember(groupId, memberId, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const member = members.find((m) => m.id === memberId);
      if (!member) {
        throw new NotFoundError('Member not found in this group.');
      }
      assertCanRemoveMember(actor, member);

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
        summary: `${actor.name} removed member "${member.name}"`,
      });
      return true;
    });
  }

  createExpense(groupId, payload, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanCreateExpense(actor);

      return this.#insertExpenseInTx(groupId, currency, members, payload, userId);
    });
  }

  updateExpense(groupId, expenseId, payload, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const existing = this.repo.getExpenseById(groupId, expenseId);
      if (!existing) {
        throw new NotFoundError('Expense not found.');
      }
      assertCanModifyExpense(actor, existing, userId);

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
        notes: payload.notes ?? existing.notes ?? '',
        category: payload.category || 'Other',
        splitType: payload.splitType || 'equal',
        incurredAt,
        splits: computedSplits,
      });

      const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(
        currency.minorUnitDigits,
      );
      this.repo.addActivity(groupId, {
        action: 'EXPENSE_UPDATED',
        entityType: 'expense',
        entityId: updated.id,
        summary: `${actor.name} updated "${updated.description}" (${currency.symbol}${displayAmt})`,
      });

      return updated;
    });
  }

  deleteExpense(groupId, expenseId, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const existing = this.repo.getExpenseById(groupId, expenseId);
      if (!existing) {
        throw new NotFoundError('Expense not found.');
      }
      assertCanModifyExpense(actor, existing, userId);

      this.repo.deleteExpense(groupId, expenseId);
      this.repo.addActivity(groupId, {
        action: 'EXPENSE_DELETED',
        entityType: 'expense',
        entityId: expenseId,
        summary: `${actor.name} deleted expense "${existing.description}"`,
      });
      return true;
    });
  }

  createSettlement(groupId, payload, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const fromMember = members.find((m) => m.id === payload.fromMemberId);
      const toMember = members.find((m) => m.id === payload.toMemberId);
      if (!fromMember || !toMember) {
        throw new ValidationError('Both settlement members must belong to this group.');
      }
      if (fromMember.id === toMember.id) {
        throw new ValidationError('Payer and recipient must be different members.');
      }
      assertCanCreateSettlement(actor, fromMember, toMember);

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
        createdByUserId: userId,
        amountCents,
        method: payload.method || 'Other',
        note: payload.note || '',
        settledAt,
      });

      const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(
        currency.minorUnitDigits,
      );
      this.repo.addActivity(groupId, {
        action: 'SETTLEMENT_RECORDED',
        entityType: 'settlement',
        entityId: settlement.id,
        summary: `${fromMember.name} settled ${currency.symbol}${displayAmt} with ${toMember.name}`,
      });

      return settlement;
    });
  }

  deleteSettlement(groupId, settlementId, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      const existing = this.repo.getSettlementById(groupId, settlementId);
      if (!existing) {
        throw new NotFoundError('Settlement not found.');
      }
      assertCanDeleteSettlement(actor, existing, userId);

      this.repo.deleteSettlement(groupId, settlementId);
      this.repo.addActivity(groupId, {
        action: 'SETTLEMENT_DELETED',
        entityType: 'settlement',
        entityId: settlementId,
        summary: `${actor.name} reverted settlement from ${existing.fromName} to ${existing.toName}`,
      });
      return true;
    });
  }

  // --- Recurring Bills ---
  createRecurring(groupId, payload, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageRecurring(actor);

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

      // Validate split config up front
      computeExpenseSplits({
        amountCents,
        splitType: payload.splitType || 'equal',
        participantIds,
        splits: payload.splits || [],
        minorUnitDigits: currency.minorUnitDigits,
      });

      const nextDueAt = normalizeIsoDate(payload.nextDueAt);
      const recurring = this.repo.createRecurring(groupId, {
        createdByUserId: userId,
        paidByMemberId: payer.id,
        amountCents,
        description: payload.description,
        category: payload.category || 'Utilities & Rent',
        splitType: payload.splitType || 'equal',
        splitConfig: {
          participantIds,
          splits: payload.splits || [],
        },
        frequency: payload.frequency,
        nextDueAt,
      });

      this.repo.addActivity(groupId, {
        action: 'RECURRING_CREATED',
        entityType: 'recurring',
        entityId: recurring.id,
        summary: `${actor.name} scheduled ${payload.frequency} bill "${recurring.description}"`,
      });

      return recurring;
    });
  }

  updateRecurring(groupId, recurringId, payload, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageRecurring(actor);

      const existing = this.repo.getRecurringById(groupId, recurringId);
      if (!existing) {
        throw new NotFoundError('Recurring expense schedule not found.');
      }

      const nextFields = { ...payload };
      if (payload.nextDueAt) {
        nextFields.nextDueAt = normalizeIsoDate(payload.nextDueAt);
      }
      return this.repo.updateRecurring(groupId, recurringId, nextFields);
    });
  }

  deleteRecurring(groupId, recurringId, userId) {
    this.#requireGroup(groupId);
    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageRecurring(actor);

      const existing = this.repo.getRecurringById(groupId, recurringId);
      if (!existing) {
        throw new NotFoundError('Recurring expense schedule not found.');
      }
      this.repo.deleteRecurring(groupId, recurringId);
      this.repo.addActivity(groupId, {
        action: 'RECURRING_DELETED',
        entityType: 'recurring',
        entityId: recurringId,
        summary: `${actor.name} deleted recurring bill "${existing.description}"`,
      });
      return true;
    });
  }

  triggerRecurring(groupId, recurringId, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageRecurring(actor);

      const rec = this.repo.getRecurringById(groupId, recurringId);
      if (!rec) {
        throw new NotFoundError('Recurring expense schedule not found.');
      }

      const nowIso = new Date().toISOString();
      const created = this.#insertExpenseInTx(
        groupId,
        currency,
        members,
        {
          paidByMemberId: rec.paidByMemberId,
          amountCents: rec.amountCents,
          description: `${rec.description} (${rec.frequency})`,
          notes: `Generated from recurring schedule #${rec.id}`,
          category: rec.category,
          splitType: rec.splitType,
          participantIds: rec.splitConfig.participantIds,
          splits: rec.splitConfig.splits,
          incurredAt: nowIso,
        },
        userId,
      );

      const nextDueAt = advanceScheduleDate(rec.nextDueAt, rec.frequency);
      this.repo.updateRecurring(groupId, rec.id, {
        lastGeneratedAt: nowIso,
        nextDueAt,
      });

      return created;
    });
  }

  processDueRecurring(groupId, userId) {
    const group = this.#requireGroup(groupId);
    const currency = getCurrencyConfig(group.currency);

    return this.repo.runInTransaction(() => {
      const members = this.repo.listMembers(groupId);
      const actor = assertGroupMember(members, userId);
      assertCanManageRecurring(actor);

      const now = new Date();
      const nowIso = now.toISOString();
      const rules = this.repo.listRecurring(groupId);
      let postedCount = 0;

      for (const rec of rules) {
        if (!rec.active) continue;
        if (new Date(rec.nextDueAt).getTime() <= now.getTime()) {
          this.#insertExpenseInTx(
            groupId,
            currency,
            members,
            {
              paidByMemberId: rec.paidByMemberId,
              amountCents: rec.amountCents,
              description: `${rec.description} (${rec.frequency})`,
              notes: `Auto-posted due bill (schedule #${rec.id})`,
              category: rec.category,
              splitType: rec.splitType,
              participantIds: rec.splitConfig.participantIds,
              splits: rec.splitConfig.splits,
              incurredAt: nowIso,
            },
            userId,
          );
          const nextDueAt = advanceScheduleDate(rec.nextDueAt, rec.frequency);
          this.repo.updateRecurring(groupId, rec.id, {
            lastGeneratedAt: nowIso,
            nextDueAt,
          });
          postedCount += 1;
        }
      }

      return { postedCount };
    });
  }

  exportGroupCsv(groupId, userId) {
    const dashboard = this.getGroupDashboard(groupId, userId);
    const { group, expenses, settlements } = dashboard;
    const digits = group.currencyConfig.minorUnitDigits;

    const lines = [
      [
        'Type',
        'Date',
        'Description / Note',
        'Category / Method',
        'Paid By / From',
        'To / Split Mode',
        `Amount (${group.currency})`,
        'Split Breakdown',
      ]
        .map(escapeCsv)
        .join(','),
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

  // --- Legacy API Compatibility Layer (Authenticated & User-Scoped) ---
  getOrCreateLegacyDefaultGroup(user) {
    let group = this.repo.getFirstGroupForUser(user.id);
    if (!group) {
      const created = this.createGroup(
        { name: 'Default Group', description: 'Shared expenses workspace', currency: 'USD' },
        user,
      );
      return created.group;
    }
    return group;
  }

  legacyGetMembers(user) {
    const group = this.getOrCreateLegacyDefaultGroup(user);
    return this.repo.listMembers(group.id).map((m) => m.name);
  }

  legacyAddMember(name, user) {
    const group = this.getOrCreateLegacyDefaultGroup(user);
    this.addMember(group.id, { name }, user.id);
    return this.repo.listMembers(group.id).map((m) => m.name);
  }

  legacyGetExpenses(user) {
    const group = this.getOrCreateLegacyDefaultGroup(user);
    const cfg = getCurrencyConfig(group.currency);
    return this.repo.listExpenses(group.id).map((e) => ({
      id: e.id,
      paidBy: e.paidByName,
      amount: fromMinorUnits(e.amountCents, cfg.minorUnitDigits),
      description: e.description,
      date: e.incurredAt,
    }));
  }

  legacyAddExpense({ paidBy, amount, description }, user) {
    const group = this.getOrCreateLegacyDefaultGroup(user);
    const members = this.repo.listMembers(group.id);
    if (members.length < 2) {
      throw new ValidationError('Need at least 2 members to share expenses.');
    }
    const payer = members.find((m) => m.name.toLowerCase() === paidBy.toLowerCase());
    if (!payer) {
      throw new ValidationError(`Member "${paidBy}" does not exist.`);
    }
    const exp = this.createExpense(
      group.id,
      {
        paidByMemberId: payer.id,
        amount,
        description: description || 'Shared expense',
        splitType: 'equal',
        participantIds: members.map((m) => m.id),
      },
      user.id,
    );
    const cfg = getCurrencyConfig(group.currency);
    return {
      id: exp.id,
      paidBy: exp.paidByName,
      amount: fromMinorUnits(exp.amountCents, cfg.minorUnitDigits),
      description: exp.description,
      date: exp.incurredAt,
    };
  }

  legacyGetDebts(user, memberName = null) {
    const group = this.getOrCreateLegacyDefaultGroup(user);
    const cfg = getCurrencyConfig(group.currency);
    const dashboard = this.getGroupDashboard(group.id, user.id);
    const formatted = dashboard.ledger.simplifiedDebts.map((t) => ({
      ower: t.fromName,
      receiver: t.toName,
      amount: fromMinorUnits(t.amountCents, cfg.minorUnitDigits),
    }));
    if (!memberName) return formatted;
    return formatted.filter((d) => d.ower === memberName || d.receiver === memberName);
  }

  #insertExpenseInTx(groupId, currency, members, payload, userId) {
    const memberMap = new Map(members.map((m) => [m.id, m]));
    const payer = memberMap.get(payload.paidByMemberId);
    if (!payer) {
      throw new ValidationError('Selected payer does not belong to this group.');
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
      createdByUserId: userId,
      amountCents,
      description: payload.description,
      notes: payload.notes || '',
      category: payload.category || 'Other',
      splitType: payload.splitType || 'equal',
      incurredAt,
      splits: computedSplits,
    });

    const displayAmt = fromMinorUnits(amountCents, currency.minorUnitDigits).toFixed(
      currency.minorUnitDigits,
    );
    this.repo.addActivity(groupId, {
      action: 'EXPENSE_ADDED',
      entityType: 'expense',
      entityId: expense.id,
      summary: `${payer.name} paid ${currency.symbol}${displayAmt} for "${expense.description}"`,
    });

    return expense;
  }

  #requireGroup(groupId) {
    const group = this.repo.getGroupById(groupId);
    if (!group) {
      throw new NotFoundError(`Group ${groupId} not found.`);
    }
    return group;
  }
}

function advanceScheduleDate(isoDate, frequency) {
  const dt = new Date(isoDate);
  if (frequency === 'weekly') {
    dt.setUTCDate(dt.getUTCDate() + 7);
  } else if (frequency === 'biweekly') {
    dt.setUTCDate(dt.getUTCDate() + 14);
  } else {
    dt.setUTCMonth(dt.getUTCMonth() + 1);
  }
  return dt.toISOString();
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
  return (
    String(text || 'group')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'group'
  );
}
