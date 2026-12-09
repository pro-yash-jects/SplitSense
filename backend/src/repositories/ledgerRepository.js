export class LedgerRepository {
  constructor(db) {
    this.db = db;
  }

  runInTransaction(fn) {
    return this.db.transaction(fn)();
  }

  // --- Users ---
  getUserById(userId) {
    return this.db
      .prepare(`
        SELECT id, name, email, is_demo AS isDemo, created_at AS createdAt
        FROM users
        WHERE id = ?
      `)
      .get(userId);
  }

  getUserAuthByEmail(email) {
    return this.db
      .prepare(`
        SELECT id, name, email, password_hash AS passwordHash, is_demo AS isDemo, created_at AS createdAt
        FROM users
        WHERE LOWER(email) = LOWER(?)
      `)
      .get(email);
  }

  createUser({ name, email, passwordHash, isDemo = false, now = new Date().toISOString() }) {
    const info = this.db
      .prepare(`
        INSERT INTO users (name, email, password_hash, is_demo, created_at)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(name, email.toLowerCase(), passwordHash, isDemo ? 1 : 0, now);
    return this.getUserById(Number(info.lastInsertRowid));
  }

  countUsers() {
    return this.db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  }

  // --- Groups ---
  listAllGroups() {
    return this.db
      .prepare(`
        SELECT id, name, description, currency, invite_code AS inviteCode, created_by_user_id AS createdByUserId
        FROM groups
        ORDER BY id ASC
      `)
      .all();
  }

  listGroupsForUser(userId) {
    return this.db
      .prepare(`
        SELECT
          g.id,
          g.name,
          g.description,
          g.currency,
          g.invite_code AS inviteCode,
          g.created_at AS createdAt,
          g.updated_at AS updatedAt,
          me.role AS myRole,
          me.id AS myMemberId,
          (SELECT COUNT(*) FROM members m WHERE m.group_id = g.id) AS memberCount,
          (SELECT COUNT(*) FROM expenses e WHERE e.group_id = g.id) AS expenseCount,
          (SELECT COALESCE(SUM(e.amount_cents), 0) FROM expenses e WHERE e.group_id = g.id) AS totalSpendCents,
          (SELECT COUNT(*) FROM settlements s WHERE s.group_id = g.id) AS settlementCount
        FROM groups g
        JOIN members me ON me.group_id = g.id AND me.user_id = ?
        ORDER BY g.updated_at DESC, g.id DESC
      `)
      .all(userId);
  }

  getFirstGroupForUser(userId) {
    return this.db
      .prepare(`
        SELECT
          g.id, g.name, g.description, g.currency, g.invite_code AS inviteCode,
          g.created_at AS createdAt, g.updated_at AS updatedAt
        FROM groups g
        JOIN members m ON m.group_id = g.id AND m.user_id = ?
        ORDER BY g.id ASC
        LIMIT 1
      `)
      .get(userId);
  }

  getGroupById(groupId) {
    return this.db
      .prepare(`
        SELECT
          id,
          name,
          description,
          currency,
          invite_code AS inviteCode,
          created_by_user_id AS createdByUserId,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM groups
        WHERE id = ?
      `)
      .get(groupId);
  }

  getGroupByInviteCode(inviteCode) {
    return this.db
      .prepare(`
        SELECT
          id,
          name,
          description,
          currency,
          invite_code AS inviteCode,
          created_by_user_id AS createdByUserId,
          created_at AS createdAt,
          updated_at AS updatedAt
        FROM groups
        WHERE UPPER(invite_code) = UPPER(?)
      `)
      .get(inviteCode);
  }

  createGroup({
    name,
    description = '',
    currency = 'USD',
    inviteCode = null,
    createdByUserId = null,
    now = new Date().toISOString(),
  }) {
    const info = this.db
      .prepare(`
        INSERT INTO groups (name, description, currency, invite_code, created_by_user_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .run(name, description, currency, inviteCode, createdByUserId, now, now);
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
    if (fields.inviteCode !== undefined) {
      sets.push('invite_code = ?');
      params.push(fields.inviteCode);
    }
    if (fields.createdByUserId !== undefined) {
      sets.push('created_by_user_id = ?');
      params.push(fields.createdByUserId);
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

  // --- Members ---
  listMembers(groupId) {
    return this.db
      .prepare(`
        SELECT
          m.id,
          m.group_id AS groupId,
          m.user_id AS userId,
          u.email AS userEmail,
          m.role,
          m.name,
          m.avatar_color AS avatarColor,
          m.created_at AS createdAt
        FROM members m
        LEFT JOIN users u ON u.id = m.user_id
        WHERE m.group_id = ?
        ORDER BY m.id ASC
      `)
      .all(groupId);
  }

  getMemberById(groupId, memberId) {
    return this.db
      .prepare(`
        SELECT
          m.id,
          m.group_id AS groupId,
          m.user_id AS userId,
          u.email AS userEmail,
          m.role,
          m.name,
          m.avatar_color AS avatarColor,
          m.created_at AS createdAt
        FROM members m
        LEFT JOIN users u ON u.id = m.user_id
        WHERE m.group_id = ? AND m.id = ?
      `)
      .get(groupId, memberId);
  }

  getMemberByUserId(groupId, userId) {
    return this.db
      .prepare(`
        SELECT id, group_id AS groupId, user_id AS userId, role, name, avatar_color AS avatarColor
        FROM members
        WHERE group_id = ? AND user_id = ?
      `)
      .get(groupId, userId);
  }

  getMemberByName(groupId, name) {
    return this.db
      .prepare(`
        SELECT id, group_id AS groupId, user_id AS userId, role, name, avatar_color AS avatarColor, created_at AS createdAt
        FROM members
        WHERE group_id = ? AND LOWER(name) = LOWER(?)
      `)
      .get(groupId, name);
  }

  addMember(
    groupId,
    { name, avatarColor, userId = null, role = 'member', now = new Date().toISOString() },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO members (group_id, user_id, role, name, avatar_color, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
      .run(groupId, userId, role, name, avatarColor, now);
    this.touchGroup(groupId, now);
    return this.getMemberById(groupId, Number(info.lastInsertRowid));
  }

  updateMember(groupId, memberId, { userId, role }, now = new Date().toISOString()) {
    const sets = [];
    const params = [];
    if (userId !== undefined) {
      sets.push('user_id = ?');
      params.push(userId);
    }
    if (role !== undefined) {
      sets.push('role = ?');
      params.push(role);
    }
    if (sets.length === 0) return this.getMemberById(groupId, memberId);
    params.push(groupId, memberId);
    this.db.prepare(`UPDATE members SET ${sets.join(', ')} WHERE group_id = ? AND id = ?`).run(...params);
    this.touchGroup(groupId, now);
    return this.getMemberById(groupId, memberId);
  }

  countMemberReferences(memberId) {
    return this.db
      .prepare(`
        SELECT
          (SELECT COUNT(*) FROM expenses WHERE paid_by_member_id = ?) AS paidCount,
          (SELECT COUNT(*) FROM expense_splits WHERE member_id = ?) AS splitCount,
          (SELECT COUNT(*) FROM settlements WHERE from_member_id = ? OR to_member_id = ?) AS settlementCount
      `)
      .get(memberId, memberId, memberId, memberId);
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

  // --- Expenses ---
  listExpenses(groupId) {
    const expenses = this.db
      .prepare(`
        SELECT
          e.id,
          e.group_id AS groupId,
          e.paid_by_member_id AS paidByMemberId,
          m.name AS paidByName,
          m.user_id AS paidByUserId,
          e.created_by_user_id AS createdByUserId,
          e.amount_cents AS amountCents,
          e.description,
          e.notes,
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
          m.user_id AS paidByUserId,
          e.created_by_user_id AS createdByUserId,
          e.amount_cents AS amountCents,
          e.description,
          e.notes,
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
    {
      paidByMemberId,
      createdByUserId = null,
      amountCents,
      description,
      notes = '',
      category,
      splitType,
      incurredAt,
      splits,
      now = new Date().toISOString(),
    },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO expenses (
          group_id, paid_by_member_id, created_by_user_id, amount_cents, description, notes, category, split_type, incurred_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        groupId,
        paidByMemberId,
        createdByUserId,
        amountCents,
        description,
        notes,
        category,
        splitType,
        incurredAt,
        now,
        now,
      );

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
    {
      paidByMemberId,
      amountCents,
      description,
      notes = '',
      category,
      splitType,
      incurredAt,
      splits,
      now = new Date().toISOString(),
    },
  ) {
    this.db
      .prepare(`
        UPDATE expenses
        SET paid_by_member_id = ?,
            amount_cents = ?,
            description = ?,
            notes = ?,
            category = ?,
            split_type = ?,
            incurred_at = ?,
            updated_at = ?
        WHERE group_id = ? AND id = ?
      `)
      .run(
        paidByMemberId,
        amountCents,
        description,
        notes,
        category,
        splitType,
        incurredAt,
        now,
        groupId,
        expenseId,
      );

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

  // --- Settlements ---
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
          s.created_by_user_id AS createdByUserId,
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
          s.created_by_user_id AS createdByUserId,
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
    {
      fromMemberId,
      toMemberId,
      createdByUserId = null,
      amountCents,
      method,
      note,
      settledAt,
      now = new Date().toISOString(),
    },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO settlements (
          group_id, from_member_id, to_member_id, created_by_user_id, amount_cents, method, note, settled_at, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(groupId, fromMemberId, toMemberId, createdByUserId, amountCents, method, note, settledAt, now);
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

  // --- Recurring Expenses ---
  listRecurring(groupId) {
    return this.db
      .prepare(`
        SELECT
          r.id,
          r.group_id AS groupId,
          r.created_by_user_id AS createdByUserId,
          r.paid_by_member_id AS paidByMemberId,
          m.name AS paidByName,
          r.amount_cents AS amountCents,
          r.description,
          r.category,
          r.split_type AS splitType,
          r.split_config_json AS splitConfigJson,
          r.frequency,
          r.next_due_at AS nextDueAt,
          r.last_generated_at AS lastGeneratedAt,
          r.active,
          r.created_at AS createdAt
        FROM recurring_expenses r
        JOIN members m ON m.id = r.paid_by_member_id
        WHERE r.group_id = ?
        ORDER BY r.active DESC, r.next_due_at ASC, r.id DESC
      `)
      .all(groupId)
      .map((row) => ({
        ...row,
        active: Boolean(row.active),
        splitConfig: JSON.parse(row.splitConfigJson),
      }));
  }

  getRecurringById(groupId, recurringId) {
    const row = this.db
      .prepare(`
        SELECT
          r.id,
          r.group_id AS groupId,
          r.created_by_user_id AS createdByUserId,
          r.paid_by_member_id AS paidByMemberId,
          m.name AS paidByName,
          r.amount_cents AS amountCents,
          r.description,
          r.category,
          r.split_type AS splitType,
          r.split_config_json AS splitConfigJson,
          r.frequency,
          r.next_due_at AS nextDueAt,
          r.last_generated_at AS lastGeneratedAt,
          r.active,
          r.created_at AS createdAt
        FROM recurring_expenses r
        JOIN members m ON m.id = r.paid_by_member_id
        WHERE r.group_id = ? AND r.id = ?
      `)
      .get(groupId, recurringId);
    if (!row) return null;
    return {
      ...row,
      active: Boolean(row.active),
      splitConfig: JSON.parse(row.splitConfigJson),
    };
  }

  createRecurring(
    groupId,
    {
      createdByUserId = null,
      paidByMemberId,
      amountCents,
      description,
      category,
      splitType,
      splitConfig,
      frequency,
      nextDueAt,
      now = new Date().toISOString(),
    },
  ) {
    const info = this.db
      .prepare(`
        INSERT INTO recurring_expenses (
          group_id, created_by_user_id, paid_by_member_id, amount_cents, description, category, split_type, split_config_json, frequency, next_due_at, active, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `)
      .run(
        groupId,
        createdByUserId,
        paidByMemberId,
        amountCents,
        description,
        category,
        splitType,
        JSON.stringify(splitConfig),
        frequency,
        nextDueAt,
        now,
      );
    this.touchGroup(groupId, now);
    return this.getRecurringById(groupId, Number(info.lastInsertRowid));
  }

  updateRecurring(groupId, recurringId, fields, now = new Date().toISOString()) {
    const sets = [];
    const params = [];
    if (fields.active !== undefined) {
      sets.push('active = ?');
      params.push(fields.active ? 1 : 0);
    }
    if (fields.frequency !== undefined) {
      sets.push('frequency = ?');
      params.push(fields.frequency);
    }
    if (fields.nextDueAt !== undefined) {
      sets.push('next_due_at = ?');
      params.push(fields.nextDueAt);
    }
    if (fields.lastGeneratedAt !== undefined) {
      sets.push('last_generated_at = ?');
      params.push(fields.lastGeneratedAt);
    }
    if (sets.length === 0) return this.getRecurringById(groupId, recurringId);
    params.push(groupId, recurringId);
    this.db
      .prepare(`UPDATE recurring_expenses SET ${sets.join(', ')} WHERE group_id = ? AND id = ?`)
      .run(...params);
    this.touchGroup(groupId, now);
    return this.getRecurringById(groupId, recurringId);
  }

  deleteRecurring(groupId, recurringId, now = new Date().toISOString()) {
    const info = this.db
      .prepare('DELETE FROM recurring_expenses WHERE group_id = ? AND id = ?')
      .run(groupId, recurringId);
    if (info.changes > 0) {
      this.touchGroup(groupId, now);
      return true;
    }
    return false;
  }

  // --- Idempotency Keys ---
  getIdempotencyRecord(userId, method, path, key) {
    return this.db
      .prepare(`
        SELECT status_code AS statusCode, response_body AS responseBody, request_hash AS requestHash
        FROM idempotency_keys
        WHERE user_id = ? AND method = ? AND path = ? AND idempotency_key = ?
      `)
      .get(userId, method, path, key);
  }

  saveIdempotencyRecord({
    userId,
    method,
    path,
    key,
    requestHash,
    statusCode,
    responseBody,
    now = new Date().toISOString(),
  }) {
    this.db
      .prepare(`
        INSERT INTO idempotency_keys (user_id, method, path, idempotency_key, request_hash, status_code, response_body, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(userId, method, path, key, requestHash, statusCode, responseBody, now);
  }

  // --- Activity ---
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
