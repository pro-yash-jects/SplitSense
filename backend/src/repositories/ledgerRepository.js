export class LedgerRepository {
  constructor(db) {
    this.db = db;
  }

  runInTransaction(fn) {
    return this.db.transaction(fn)();
  }

  listGroupsWithSummary() {
    const rows = this.db
      .prepare(`
        SELECT
          g.id,
          g.name,
          g.description,
          g.currency,
          g.created_at AS createdAt,
          g.updated_at AS updatedAt,
          (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS memberCount,
          (SELECT COUNT(*) FROM expenses e WHERE e.group_id = g.id) AS expenseCount,
          (SELECT COALESCE(SUM(e.amount_cents), 0) FROM expenses e WHERE e.group_id = g.id) AS totalSpendCents,
          (SELECT COUNT(*) FROM settlements s WHERE s.group_id = g.id) AS settlementCount
        FROM groups g
        ORDER BY g.updated_at DESC, g.id DESC
      `)
      .all();
    return rows;
  }

  getFirstGroup() {
    return this.db
      .prepare(`
        SELECT id, name, description, currency, created_at AS createdAt, updated_at AS updatedAt
        FROM groups
        ORDER BY id ASC
        LIMIT 1
      `)
      .get();
  }

  getGroupById(groupId) {
    return this.db
      .prepare(`
        SELECT id, name, description, currency, created_at AS createdAt, updated_at AS updatedAt
        FROM groups
        WHERE id = ?
      `)
      .get(groupId);
  }

  createGroup({ name, description = '', currency = 'USD', now = new Date().toISOString() }) {
    const info = this.db
      .prepare(`
        INSERT INTO groups (name, description, currency, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(name, description, currency, now, now);
    return this.getGroupById(Number(info.lastInsertRowid));
  }

  updateGroup(groupId, fields, now = new Date().toISOString()) {
    const sets = [];
    const params = [];
    if (fields.name !== undefined) {
      sets.push('name = ?');
      params.push(fields.name);
    }
    if (fields.description !== undefined) {
      sets.push('description = ?');
      params.push(fields.description);
    }
    if (fields.currency !== undefined) {
      sets.push('currency = ?');
      params.push(fields.currency);
    }
    sets.push('updated_at = ?');
    params.push(now, groupId);

    this.db.prepare(`UPDATE groups SET ${sets.join(', ')} WHERE id = ?`).run(...params);
    return this.getGroupById(groupId);
  }

  touchGroup(groupId, now = new Date().toISOString()) {
    this.db.prepare('UPDATE groups SET updated_at = ? WHERE id = ?').run(now, groupId);
  }

  deleteGroup(groupId) {
    const info = this.db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
    return info.changes > 0;
  }

  listMembers(groupId) {
    return this.db
      .prepare(`
        SELECT id, group_id AS groupId, name, avatar_color AS avatarColor, created_at AS createdAt
        FROM members
        WHERE group_id = ?
        ORDER BY id ASC
      `)
      .all(groupId);
  }

  getMemberById(groupId, memberId) {
    return this.db
      .prepare(`
        SELECT id, group_id AS groupId, name, avatar_color AS avatarColor, created_at AS createdAt
        FROM members
        WHERE group_id = ? AND id = ?
      `)
      .get(groupId, memberId);
  }

  getMemberByName(groupId, name) {
    return this.db
      .prepare(`
        SELECT id, group_id AS groupId, name, avatar_color AS avatarColor, created_at AS createdAt
        FROM members
        WHERE group_id = ? AND LOWER(name) = LOWER(?)
      `)
      .get(groupId, name);
  }

  addMember(groupId, { name, avatarColor, now = new Date().toISOString() }) {
    const info = this.db
      .prepare(`
        INSERT INTO members (group_id, name, avatar_color, created_at)
        VALUES (?, ?, ?, ?)
      `)
      .run(groupId, name, avatarColor, now);
    this.touchGroup(groupId, now);
    return this.getMemberById(groupId, Number(info.lastInsertRowid));
  }

  countMemberReferences(memberId) {
    const row = this.db
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM expenses WHERE paid_by_member_id = ?) AS paidCount,
          (SELECT COUNT(*) FROM expense_splits WHERE member_id = ?) AS splitCount,
          (SELECT COUNT(*) FROM settlements WHERE from_member_id = ? OR to_member_id = ?) AS settlementCount
      `)
      .get(memberId, memberId, memberId, memberId);
    return row;
  }

  deleteMember(groupId, memberId, now = new Date().toISOString()) {
    const info = this.db
      .prepare('DELETE FROM members WHERE group_id = ? AND id = ?')
      .run(groupId, memberId);
    if (info.changes > 0) {
      this.touchGroup(groupId, now);
      return true;
    }
    return false;
  }

  listExpenses(groupId) {
    const expenses = this.db
      .prepare(`
        SELECT
          e.id,
          e.group_id AS groupId,
          e.paid_by_member_id AS paidByMemberId,
          m.name AS paidByName,
          e.amount_cents AS amountCents,
          e.description,
          e.category,
          e.split_type AS splitType,
          e.incurred_at AS incurredAt,
          e.created_at AS createdAt,
          e.updated_at AS updatedAt
        FROM expenses e
        JOIN members m ON m.id = e.paid_by_member_id
        WHERE e.group_id = ?
        ORDER BY e.incurred_at DESC, e.id DESC
      `)
      .all(groupId);

    if (expenses.length === 0) return [];

    const splits = this.db
      .prepare(`
        SELECT
          es.expense_id AS expenseId,
          es.member_id AS memberId,
          m.name AS memberName,
          es.share_cents AS shareCents,
          es.share_value AS shareValue
        FROM expense_splits es
        JOIN expenses e ON e.id = es.expense_id
        JOIN members m ON m.id = es.member_id
        WHERE e.group_id = ?
        ORDER BY es.id ASC
      `)
      .all(groupId);

    const splitsByExpense = new Map();
    for (const s of splits) {
      const list = splitsByExpense.get(s.expenseId) || [];
      list.push({
        memberId: s.memberId,
        memberName: s.memberName,
        shareCents: s.shareCents,
        shareValue: s.shareValue,
      });
      splitsByExpense.set(s.expenseId, list);
    }

    return expenses.map((e) => ({
      ...e,
      splits: splitsByExpense.get(e.id) || [],
    }));
  }

  getExpenseById(groupId, expenseId) {
    const expense = this.db
      .prepare(`
        SELECT
          e.id,
          e.group_id AS groupId,
          e.paid_by_member_id AS paidByMemberId,
          m.name AS paidByName,
          e.amount_cents AS amountCents,
          e.description,
          e.category,
          e.split_type AS splitType,
          e.incurred_at AS incurredAt,
          e.created_at AS createdAt,
          e.updated_at AS updatedAt
        FROM expenses e
        JOIN members m ON m.id = e.paid_by_member_id
        WHERE e.group_id = ? AND e.id = ?
      `)
      .get(groupId, expenseId);

    if (!expense) return null;

    const splits = this.db
      .prepare(`
        SELECT
          es.member_id AS memberId,
          m.name AS memberName,
          es.share_cents AS shareCents,
          es.share_value AS shareValue
        FROM expense_splits es
        JOIN members m ON m.id = es.member_id
        WHERE es.expense_id = ?
        ORDER BY es.id ASC
      `)
      .all(expenseId);

    return { ...expense, splits };
  }

  createExpense(
    groupId,
    { paidByMemberId, amountCents, description, category, splitType, incurredAt, splits, now = new Date().toISOString() },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO expenses (
          group_id, paid_by_member_id, amount_cents, description, category, split_type, incurred_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(groupId, paidByMemberId, amountCents, description, category, splitType, incurredAt, now, now);

    const expenseId = Number(info.lastInsertRowid);
    const insertSplit = this.db.prepare(`
      INSERT INTO expense_splits (expense_id, member_id, share_cents, share_value)
      VALUES (?, ?, ?, ?)
    `);

    for (const s of splits) {
      insertSplit.run(expenseId, s.memberId, s.shareCents, s.shareValue);
    }

    this.touchGroup(groupId, now);
    return this.getExpenseById(groupId, expenseId);
  }

  updateExpense(
    groupId,
    expenseId,
    { paidByMemberId, amountCents, description, category, splitType, incurredAt, splits, now = new Date().toISOString() },
  ) {
    this.db
      .prepare(`
        UPDATE expenses
        SET paid_by_member_id = ?,
            amount_cents = ?,
            description = ?,
            category = ?,
            split_type = ?,
            incurred_at = ?,
            updated_at = ?
        WHERE group_id = ? AND id = ?
      `)
      .run(paidByMemberId, amountCents, description, category, splitType, incurredAt, now, groupId, expenseId);

    this.db.prepare('DELETE FROM expense_splits WHERE expense_id = ?').run(expenseId);

    const insertSplit = this.db.prepare(`
      INSERT INTO expense_splits (expense_id, member_id, share_cents, share_value)
      VALUES (?, ?, ?, ?)
    `);
    for (const s of splits) {
      insertSplit.run(expenseId, s.memberId, s.shareCents, s.shareValue);
    }

    this.touchGroup(groupId, now);
    return this.getExpenseById(groupId, expenseId);
  }

  deleteExpense(groupId, expenseId, now = new Date().toISOString()) {
    const info = this.db
      .prepare('DELETE FROM expenses WHERE group_id = ? AND id = ?')
      .run(groupId, expenseId);
    if (info.changes > 0) {
      this.touchGroup(groupId, now);
      return true;
    }
    return false;
  }

  listSettlements(groupId) {
    return this.db
      .prepare(`
        SELECT
          s.id,
          s.group_id AS groupId,
          s.from_member_id AS fromMemberId,
          mf.name AS fromName,
          s.to_member_id AS toMemberId,
          mt.name AS toName,
          s.amount_cents AS amountCents,
          s.method,
          s.note,
          s.settled_at AS settledAt,
          s.created_at AS createdAt
        FROM settlements s
        JOIN members mf ON mf.id = s.from_member_id
        JOIN members mt ON mt.id = s.to_member_id
        WHERE s.group_id = ?
        ORDER BY s.settled_at DESC, s.id DESC
      `)
      .all(groupId);
  }

  getSettlementById(groupId, settlementId) {
    return this.db
      .prepare(`
        SELECT
          s.id,
          s.group_id AS groupId,
          s.from_member_id AS fromMemberId,
          mf.name AS fromName,
          s.to_member_id AS toMemberId,
          mt.name AS toName,
          s.amount_cents AS amountCents,
          s.method,
          s.note,
          s.settled_at AS settledAt,
          s.created_at AS createdAt
        FROM settlements s
        JOIN members mf ON mf.id = s.from_member_id
        JOIN members mt ON mt.id = s.to_member_id
        WHERE s.group_id = ? AND s.id = ?
      `)
      .get(groupId, settlementId);
  }

  createSettlement(
    groupId,
    { fromMemberId, toMemberId, amountCents, method, note, settledAt, now = new Date().toISOString() },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO settlements (
          group_id, from_member_id, to_member_id, amount_cents, method, note, settled_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(groupId, fromMemberId, toMemberId, amountCents, method, note, settledAt, now);
    this.touchGroup(groupId, now);
    return this.getSettlementById(groupId, Number(info.lastInsertRowid));
  }

  deleteSettlement(groupId, settlementId, now = new Date().toISOString()) {
    const info = this.db
      .prepare('DELETE FROM settlements WHERE group_id = ? AND id = ?')
      .run(groupId, settlementId);
    if (info.changes > 0) {
      this.touchGroup(groupId, now);
      return true;
    }
    return false;
  }

  addActivity(groupId, { action, entityType, entityId = null, summary, now = new Date().toISOString() }) {
    this.db
      .prepare(`
        INSERT INTO activity_logs (group_id, action, entity_type, entity_id, summary, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(groupId, action, entityType, entityId, summary, now);
  }

  listActivity(groupId, limit = 40) {
    return this.db
      .prepare(`
        SELECT
          id,
          group_id AS groupId,
          action,
          entity_type AS entityType,
          entity_id AS entityId,
          summary,
          created_at AS createdAt
        FROM activity_logs
        WHERE group_id = ?
        ORDER BY id DESC
        LIMIT ?
      `)
      .all(groupId, limit);
  }
}
