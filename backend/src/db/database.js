import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

export function initDatabase(dbPath = ':memory:') {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  if (dbPath !== ':memory:') {
    db.pragma('journal_mode = WAL');
  }
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');

  applyMigrations(db);
  return db;
}

function hasColumn(db, table, column) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  return cols.some((c) => c.name === column);
}

const MIGRATIONS = [
  {
    version: 1,
    name: '001_initial_ledger',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS groups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          currency TEXT NOT NULL DEFAULT 'USD',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS members (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          group_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          avatar_color TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_members_group_name_nocase
          ON members(group_id, LOWER(name));

        CREATE TABLE IF NOT EXISTS expenses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          group_id INTEGER NOT NULL,
          paid_by_member_id INTEGER NOT NULL,
          amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
          description TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Other',
          split_type TEXT NOT NULL DEFAULT 'equal',
          incurred_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
          FOREIGN KEY (paid_by_member_id) REFERENCES members(id) ON DELETE RESTRICT
        );

        CREATE INDEX IF NOT EXISTS idx_expenses_group_incurred
          ON expenses(group_id, incurred_at DESC, id DESC);

        CREATE TABLE IF NOT EXISTS expense_splits (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          expense_id INTEGER NOT NULL,
          member_id INTEGER NOT NULL,
          share_cents INTEGER NOT NULL CHECK (share_cents >= 0),
          share_value REAL NOT NULL DEFAULT 1,
          FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
          FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE RESTRICT,
          UNIQUE (expense_id, member_id)
        );

        CREATE INDEX IF NOT EXISTS idx_expense_splits_expense
          ON expense_splits(expense_id);

        CREATE TABLE IF NOT EXISTS settlements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          group_id INTEGER NOT NULL,
          from_member_id INTEGER NOT NULL,
          to_member_id INTEGER NOT NULL,
          amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
          method TEXT NOT NULL DEFAULT 'Other',
          note TEXT NOT NULL DEFAULT '',
          settled_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
          FOREIGN KEY (from_member_id) REFERENCES members(id) ON DELETE RESTRICT,
          FOREIGN KEY (to_member_id) REFERENCES members(id) ON DELETE RESTRICT,
          CHECK (from_member_id != to_member_id)
        );

        CREATE INDEX IF NOT EXISTS idx_settlements_group_settled
          ON settlements(group_id, settled_at DESC, id DESC);

        CREATE TABLE IF NOT EXISTS activity_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          group_id INTEGER NOT NULL,
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id INTEGER,
          summary TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_activity_group_created
          ON activity_logs(group_id, id DESC);
      `);
    },
  },
  {
    version: 2,
    name: '002_auth_rbac_idempotency_recurring',
    up(db) {
      db.exec(`
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          is_demo INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL
        );

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_nocase
          ON users(LOWER(email));

        CREATE TABLE IF NOT EXISTS idempotency_keys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          method TEXT NOT NULL,
          path TEXT NOT NULL,
          idempotency_key TEXT NOT NULL,
          request_hash TEXT NOT NULL,
          status_code INTEGER NOT NULL,
          response_body TEXT NOT NULL,
          created_at TEXT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          UNIQUE (user_id, method, path, idempotency_key)
        );

        CREATE TABLE IF NOT EXISTS recurring_expenses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          group_id INTEGER NOT NULL,
          created_by_user_id INTEGER,
          paid_by_member_id INTEGER NOT NULL,
          amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
          description TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Utilities & Rent',
          split_type TEXT NOT NULL DEFAULT 'equal',
          split_config_json TEXT NOT NULL,
          frequency TEXT NOT NULL CHECK (frequency IN ('weekly', 'biweekly', 'monthly')),
          next_due_at TEXT NOT NULL,
          last_generated_at TEXT,
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          FOREIGN KEY (group_id) REFERENCES groups(id) ON DELETE CASCADE,
          FOREIGN KEY (created_by_user_id) REFERENCES users(id) ON DELETE SET NULL,
          FOREIGN KEY (paid_by_member_id) REFERENCES members(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_recurring_group_active
          ON recurring_expenses(group_id, active, next_due_at);
      `);

      if (!hasColumn(db, 'groups', 'invite_code')) {
        db.exec('ALTER TABLE groups ADD COLUMN invite_code TEXT');
      }
      if (!hasColumn(db, 'groups', 'created_by_user_id')) {
        db.exec(
          'ALTER TABLE groups ADD COLUMN created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL',
        );
      }
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_invite_code
          ON groups(invite_code)
          WHERE invite_code IS NOT NULL;
      `);

      if (!hasColumn(db, 'members', 'user_id')) {
        db.exec(
          'ALTER TABLE members ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL',
        );
      }
      if (!hasColumn(db, 'members', 'role')) {
        db.exec("ALTER TABLE members ADD COLUMN role TEXT NOT NULL DEFAULT 'member'");
      }
      db.exec(`
        CREATE UNIQUE INDEX IF NOT EXISTS idx_members_group_user
          ON members(group_id, user_id)
          WHERE user_id IS NOT NULL;
      `);

      if (!hasColumn(db, 'expenses', 'created_by_user_id')) {
        db.exec(
          'ALTER TABLE expenses ADD COLUMN created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL',
        );
      }
      if (!hasColumn(db, 'expenses', 'notes')) {
        db.exec("ALTER TABLE expenses ADD COLUMN notes TEXT NOT NULL DEFAULT ''");
      }

      if (!hasColumn(db, 'settlements', 'created_by_user_id')) {
        db.exec(
          'ALTER TABLE settlements ADD COLUMN created_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL',
        );
      }
    },
  },
];

function applyMigrations(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all();
  const applied = new Set(appliedRows.map((r) => r.version));

  const runMigration = db.transaction((migration) => {
    migration.up(db);
    db.prepare(
      'INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
    ).run(migration.version, migration.name, new Date().toISOString());
  });

  for (const migration of MIGRATIONS) {
    if (!applied.has(migration.version)) {
      runMigration(migration);
    }
  }
}
