import Database from 'better-sqlite3';

const db = new Database('./resume-rocket.db');

db.pragma('journal_mode = WAL');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    plan TEXT NOT NULL DEFAULT 'free',
    usage_count INTEGER NOT NULL DEFAULT 0,
    usage_reset_at TEXT,
    monthly_limit INTEGER NOT NULL DEFAULT 3,
    stripe_customer_id TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

export function resetUsageIfNeeded(user) {
  const now = new Date();
  const existing = user.usage_reset_at ? new Date(user.usage_reset_at) : null;
  if (!existing || existing <= now) {
    const next = new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString();
    db.prepare('UPDATE users SET usage_count = 0, usage_reset_at = ? WHERE id = ?').run(next, user.id);
    return { ...user, usage_count: 0, usage_reset_at: next };
  }
  return user;
}

export function toPublicUser(user) {
  const fresh = resetUsageIfNeeded(user);
  return {
    id: fresh.id,
    name: fresh.name,
    email: fresh.email,
    plan: fresh.plan,
    usage_count: fresh.usage_count,
    monthly_limit: fresh.monthly_limit,
    stripe_customer_id: fresh.stripe_customer_id,
    created_at: fresh.created_at
  };
}

export default db;
