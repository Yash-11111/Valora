// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/lib/server/auth-db-types';
import { hashPassword } from '@/lib/server/password';

const mocks = vi.hoisted(() => ({
  findUserByEmail: vi.fn(),
  findUserById: vi.fn(),
  countRecentLoginAttempts: vi.fn(),
  recordFailedLoginAttempt: vi.fn(),
  clearLoginAttempts: vi.fn(),
  logAuthEvent: vi.fn(),
}));

vi.mock('@/lib/server/auth-db', () => ({
  findUserByEmail: mocks.findUserByEmail,
  findUserById: mocks.findUserById,
  countRecentLoginAttempts: mocks.countRecentLoginAttempts,
  recordFailedLoginAttempt: mocks.recordFailedLoginAttempt,
  clearLoginAttempts: mocks.clearLoginAttempts,
}));
vi.mock('@/lib/server/auth-logger', () => ({
  logAuthEvent: mocks.logAuthEvent,
}));

import { POST } from './route';

function makeRequest(body: unknown): Request {
  return new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function makeUser(overrides: Partial<AuthUser> = {}): AuthUser {
  return {
    id: 'user-1',
    email: 'person@example.com',
    name: 'Person',
    passwordHash: null,
    googleSub: null,
    authProviders: ['password'],
    emailVerified: true,
    emailVerifiedAt: 1,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('NODE_ENV', 'test');
  vi.stubEnv('SESSION_SECRET', 'y'.repeat(40));
  mocks.countRecentLoginAttempts.mockResolvedValue(0);
  mocks.findUserByEmail.mockResolvedValue(null);
  mocks.recordFailedLoginAttempt.mockResolvedValue(undefined);
  mocks.clearLoginAttempts.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/auth/login', () => {
  it('signs in a password account with the shared session cookie', async () => {
    const passwordHash = await hashPassword('correct-password-123');
    mocks.findUserByEmail.mockResolvedValue(makeUser({
      email: 'person@example.com',
      passwordHash,
    }));

    const response = await POST(makeRequest({
      email: ' Person@Example.com ',
      password: 'correct-password-123',
    }));
    const body = await response.json() as { user?: Record<string, unknown>; authenticated?: boolean };

    expect(response.status).toBe(200);
    expect(body.authenticated).toBe(true);
    expect(body.user).toEqual({
      id: 'user-1',
      email: 'person@example.com',
      name: 'Person',
      authProviders: ['password'],
      emailVerified: true,
    });
    expect(JSON.stringify(body)).not.toContain(passwordHash);

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('valora_session=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie).toContain('Path=/');
    expect(mocks.clearLoginAttempts).toHaveBeenCalled();
    expect(JSON.stringify(mocks.logAuthEvent.mock.calls)).not.toContain(passwordHash);
  });

  it('returns a generic 401 and records a failed attempt for the wrong password', async () => {
    const passwordHash = await hashPassword('correct-password-123');
    mocks.findUserByEmail.mockResolvedValue(makeUser({ passwordHash }));

    const response = await POST(makeRequest({
      email: 'person@example.com',
      password: 'wrong-password',
    }));
    const body = await response.json() as { code?: string; error?: string };

    expect(response.status).toBe(401);
    expect(body.code).toBe('INVALID_CREDENTIALS');
    expect(body.error).toBe('Email or password is incorrect.');
    expect(mocks.recordFailedLoginAttempt).toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('returns a clear 401 for a Google-only account without a password', async () => {
    mocks.findUserByEmail.mockResolvedValue(makeUser({
      email: 'student@college.ac.in',
      name: 'Student',
      googleSub: 'google-sub-1',
      authProviders: ['google'],
      passwordHash: null,
    }));

    const response = await POST(makeRequest({
      email: 'student@college.ac.in',
      password: 'any-password',
    }));
    const body = await response.json() as { code?: string; error?: string };

    expect(response.status).toBe(401);
    expect(body.code).toBe('PASSWORD_NOT_SET');
    expect(body.error).toContain('Google sign-in');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(JSON.stringify(mocks.logAuthEvent.mock.calls)).not.toContain('any-password');
  });

  it('returns a generic 401 for an unknown account', async () => {
    const response = await POST(makeRequest({
      email: 'unknown@example.com',
      password: 'any-password',
    }));
    const body = await response.json() as { code?: string };

    expect(response.status).toBe(401);
    expect(body.code).toBe('INVALID_CREDENTIALS');
    expect(mocks.recordFailedLoginAttempt).toHaveBeenCalled();
    expect(response.headers.get('set-cookie')).toBeNull();
  });
});
