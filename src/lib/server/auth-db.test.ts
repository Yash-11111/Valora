// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publicAuthUser } from './auth-db-types';
import { hashPassword } from './password';

type AuthDb = typeof import('./auth-db');

let directory: string;
let authDb: AuthDb;

beforeEach(async () => {
  directory = mkdtempSync(join(tmpdir(), 'valora-auth-db-'));
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('MONGODB_URI', '');
  vi.stubEnv('VALORA_DATABASE_PATH', join(directory, 'auth.sqlite'));
  vi.resetModules();
  authDb = await import('./auth-db');
}, 30_000);

afterEach(() => {
  const database = (globalThis as typeof globalThis & {
    valoraAuthDatabase?: { close?: () => void };
  }).valoraAuthDatabase;
  database?.close?.();
  (globalThis as typeof globalThis & { valoraAuthDatabase?: unknown }).valoraAuthDatabase = undefined;
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe('local auth repository', () => {
  it('normalizes email and records password-only provider metadata', async () => {
    const user = await authDb.createPasswordUser({
      email: '  Person@Example.COM ',
      name: '  Person  ',
      passwordHash: 'hash-value',
    });

    expect(user.email).toBe('person@example.com');
    expect(user.name).toBe('  Person  ');
    expect(user.authProviders).toEqual(['password']);
    expect(user.emailVerified).toBe(true);
    expect(user.emailVerifiedAt).toBeTypeOf('number');
    expect(user.updatedAt).toBeTypeOf('number');
  });

  it('rejects duplicate emails case-insensitively', async () => {
    await authDb.createPasswordUser({
      email: 'duplicate@example.com',
      name: 'First',
      passwordHash: 'hash-one',
    });

    await expect(
      authDb.createPasswordUser({
        email: 'DUPLICATE@example.com',
        name: 'Second',
        passwordHash: 'hash-two',
      }),
    ).rejects.toThrow('EMAIL_ALREADY_EXISTS');
  });

  it('links a verified password to an existing Google-only account', async () => {
    const googleUser = await authDb.findOrCreateGoogleUser({
      email: 'Student@College.ac.in',
      name: 'Student',
      googleSub: 'google-sub-123',
    });
    expect(googleUser.email).toBe('student@college.ac.in');
    expect(googleUser.authProviders).toEqual(['google']);
    expect(googleUser.passwordHash).toBeNull();

    await authDb.replacePendingRegistration({
      email: googleUser.email,
      name: googleUser.name,
      tokenHash: 'token-hash',
      expiresAt: Date.now() + 60_000,
    });
    const passwordHash = await hashPassword('new-password-123');
    const linked = await authDb.consumeVerificationToken('token-hash', passwordHash);

    expect(linked?.authProviders).toEqual(['google', 'password']);
    expect(linked?.passwordHash).toBe(passwordHash);
    expect(publicAuthUser(linked!)).toEqual({
      id: linked!.id,
      email: 'student@college.ac.in',
      name: 'Student',
      authProviders: ['google', 'password'],
      emailVerified: true,
    });
    expect(JSON.stringify(publicAuthUser(linked!))).not.toContain(passwordHash);
  });
});
