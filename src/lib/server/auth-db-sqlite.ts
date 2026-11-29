import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import type { AuthUser } from './auth-db-types';

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  google_sub: string | null;
  email_verified_at: number | null;
  created_at: number;
}

interface PendingRegistrationRow {
  email: string;
  name: string;
  expires_at: number;
}

const databasePath = process.env.VALORA_DATABASE_PATH
  ? resolve(process.env.VALORA_DATABASE_PATH)
  : resolve(process.cwd(), '.data', 'valora.sqlite');

mkdirSync(dirname(databasePath), { recursive: true });

const globalDatabase = globalThis as typeof globalThis & { valoraAuthDatabase?: DatabaseSync };
const database =
  globalDatabase.valoraAuthDatabase ?? new DatabaseSync(databasePath, { timeout: 5_000 });
globalDatabase.valoraAuthDatabase = database;

database.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE UNIQUE,
    name TEXT NOT NULL,
    password_hash TEXT,
    google_sub TEXT UNIQUE,
    email_verified_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS pending_registrations (
    email TEXT PRIMARY KEY COLLATE NOCASE,
    name TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL,
    last_sent_at INTEGER
  );

  CREATE INDEX IF NOT EXISTS idx_pending_registration_token
    ON pending_registrations(token_hash);

  CREATE TABLE IF NOT EXISTS login_attempts (
    attempt_key TEXT NOT NULL,
    attempted_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_login_attempt_key_time
    ON login_attempts(attempt_key, attempted_at);
`);

// Add the delivery timestamp to existing local databases created by older versions.
const pendingColumns = database.prepare('PRAGMA table_info(pending_registrations)').all() as Array<{ name: string }>;
if (!pendingColumns.some((column) => column.name === 'last_sent_at')) {
  database.exec('ALTER TABLE pending_registrations ADD COLUMN last_sent_at INTEGER');
}

function mapUser(row: UserRow | undefined): AuthUser | null {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    googleSub: row.google_sub,
    emailVerifiedAt: row.email_verified_at,
    createdAt: row.created_at,
  };
}

export function findUserByEmail(email: string): AuthUser | null {
  const row = database
    .prepare('SELECT * FROM users WHERE email = ?')
    .get(email) as unknown as UserRow | undefined;
  return mapUser(row);
}

export function findUserById(id: string): AuthUser | null {
  const row = database
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(id) as unknown as UserRow | undefined;
  return mapUser(row);
}

export function createVerifiedEmailUser(input: { email: string; name: string; passwordHash: string }): AuthUser {
  const now = Date.now();
  const id = randomUUID();
  database
    .prepare(
      `INSERT INTO users (id, email, name, password_hash, email_verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.email, input.name, input.passwordHash, now, now, now);
  return findUserById(id)!;
}

export function replacePendingRegistration(input: {
  email: string;
  name: string;
  tokenHash: string;
  expiresAt: number;
}): void {
  database
    .prepare(
      `INSERT INTO pending_registrations (email, name, token_hash, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET
         name = excluded.name,
         token_hash = excluded.token_hash,
         expires_at = excluded.expires_at`,
    )
    .run(input.email, input.name, input.tokenHash, input.expiresAt, Date.now());
}

export function markPendingRegistrationEmailSent(email: string, sentAt = Date.now()): void {
  database
    .prepare('UPDATE pending_registrations SET last_sent_at = ? WHERE email = ?')
    .run(sentAt, email.trim().toLowerCase());
}

export function findPendingRegistrationByTokenHash(tokenHash: string): boolean {
  const row = database
    .prepare('SELECT 1 AS found FROM pending_registrations WHERE token_hash = ? AND expires_at > ?')
    .get(tokenHash, Date.now());
  return Boolean(row);
}

export function findPendingRegistrationByEmail(
  email: string,
): { email: string; name: string; createdAt: number; lastSentAt: number | null } | null {
  const row = database
    .prepare('SELECT email, name, created_at, last_sent_at FROM pending_registrations WHERE email = ?')
    .get(email) as unknown as { email: string; name: string; created_at: number; last_sent_at: number | null } | undefined;
  return row
    ? { email: row.email, name: row.name, createdAt: row.created_at, lastSentAt: row.last_sent_at }
    : null;
}

export function consumeVerificationToken(tokenHash: string, passwordHash: string): AuthUser | null {
  database.exec('BEGIN IMMEDIATE');
  try {
    const pending = database
      .prepare('SELECT email, name, expires_at FROM pending_registrations WHERE token_hash = ?')
      .get(tokenHash) as unknown as PendingRegistrationRow | undefined;

    if (!pending) {
      database.exec('COMMIT');
      return null;
    }

    database.prepare('DELETE FROM pending_registrations WHERE token_hash = ?').run(tokenHash);
    if (pending.expires_at < Date.now()) {
      database.exec('COMMIT');
      return null;
    }

    const existing = findUserByEmail(pending.email);
    if (existing) {
      if (!existing.emailVerifiedAt) {
        database
          .prepare('UPDATE users SET email_verified_at = ?, updated_at = ? WHERE id = ?')
          .run(Date.now(), Date.now(), existing.id);
      }
      if (!existing.passwordHash) {
        database
          .prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
          .run(passwordHash, Date.now(), existing.id);
      }
      const updated = findUserById(existing.id);
      database.exec('COMMIT');
      return updated;
    }

    const created = createVerifiedEmailUser({ email: pending.email, name: pending.name, passwordHash });
    database.exec('COMMIT');
    return created;
  } catch (error) {
    database.exec('ROLLBACK');
    throw error;
  }
}


export function countRecentLoginAttempts(attemptKey: string, since: number): number {
  const row = database
    .prepare('SELECT COUNT(*) AS count FROM login_attempts WHERE attempt_key = ? AND attempted_at >= ?')
    .get(attemptKey, since) as unknown as { count: number };
  return row.count;
}

export function recordFailedLoginAttempt(attemptKey: string): void {
  const now = Date.now();
  database.prepare('INSERT INTO login_attempts (attempt_key, attempted_at) VALUES (?, ?)').run(attemptKey, now);
  database.prepare('DELETE FROM login_attempts WHERE attempted_at < ?').run(now - 24 * 60 * 60 * 1000);
}

export function clearLoginAttempts(attemptKey: string): void {
  database.prepare('DELETE FROM login_attempts WHERE attempt_key = ?').run(attemptKey);
}

export function findOrCreateGoogleUser(input: {
  email: string;
  name: string;
  googleSub: string;
}): AuthUser {
  const existingGoogleUser = database
    .prepare('SELECT * FROM users WHERE google_sub = ?')
    .get(input.googleSub) as unknown as UserRow | undefined;
  if (existingGoogleUser) return mapUser(existingGoogleUser)!;

  const existingEmailUser = findUserByEmail(input.email);
  const now = Date.now();

  if (existingEmailUser) {
    if (existingEmailUser.googleSub && existingEmailUser.googleSub !== input.googleSub) {
      throw new Error('GOOGLE_ACCOUNT_CONFLICT');
    }
    database
      .prepare(
        `UPDATE users
         SET google_sub = ?, email_verified_at = COALESCE(email_verified_at, ?), updated_at = ?
         WHERE id = ?`,
      )
      .run(input.googleSub, now, now, existingEmailUser.id);
    return findUserById(existingEmailUser.id)!;
  }

  const id = randomUUID();
  database
    .prepare(
      `INSERT INTO users (id, email, name, google_sub, email_verified_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, input.email, input.name, input.googleSub, now, now, now);
  return findUserById(id)!;
}
