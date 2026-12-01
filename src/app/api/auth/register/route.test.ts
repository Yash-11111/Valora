// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AuthUser } from '@/lib/server/auth-db-types';

const mocks = vi.hoisted(() => ({
  findUserByEmail: vi.fn(),
  findPendingRegistrationByEmail: vi.fn(),
  createPasswordUser: vi.fn(),
  findUserById: vi.fn(),
  replacePendingRegistration: vi.fn(),
  markPendingRegistrationEmailSent: vi.fn(),
  sendVerificationEmail: vi.fn(),
  logAuthEvent: vi.fn(),
}));

vi.mock('@/lib/server/auth-db', () => ({
  findUserByEmail: mocks.findUserByEmail,
  findPendingRegistrationByEmail: mocks.findPendingRegistrationByEmail,
  createPasswordUser: mocks.createPasswordUser,
  findUserById: mocks.findUserById,
  replacePendingRegistration: mocks.replacePendingRegistration,
  markPendingRegistrationEmailSent: mocks.markPendingRegistrationEmailSent,
}));
vi.mock('@/lib/server/email', () => ({
  sendVerificationEmail: mocks.sendVerificationEmail,
}));
vi.mock('@/lib/server/auth-logger', () => ({
  logAuthEvent: mocks.logAuthEvent,
}));

import { POST } from './route';

function makeRequest(body: unknown): Request {
  return new Request('http://localhost:3000/api/auth/register', {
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
  vi.stubEnv('APP_URL', 'http://localhost:3000');
  vi.stubEnv('SESSION_SECRET', 'x'.repeat(40));
  mocks.findUserByEmail.mockResolvedValue(null);
  mocks.findPendingRegistrationByEmail.mockResolvedValue(null);
  mocks.sendVerificationEmail.mockResolvedValue('sent');
  mocks.replacePendingRegistration.mockResolvedValue(undefined);
  mocks.markPendingRegistrationEmailSent.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('POST /api/auth/register', () => {
  it('validates name, email syntax, and password length before touching storage', async () => {
    const response = await POST(makeRequest({ name: '  ', email: 'person@example.com', password: 'long-enough' }));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('INVALID_NAME');
    expect(mocks.findUserByEmail).not.toHaveBeenCalled();

    const shortPassword = await POST(makeRequest({ name: 'Person', email: 'person@example.com', password: 'short' }));
    expect(shortPassword.status).toBe(400);
    expect((await shortPassword.json()).code).toBe('INVALID_PASSWORD');
  });

  it('returns 409 for an existing password account without exposing a hash', async () => {
    mocks.findUserByEmail.mockResolvedValue(makeUser({ passwordHash: 'scrypt$existing$hash' }));

    const response = await POST(makeRequest({
      name: 'Person',
      email: 'person@example.com',
      password: 'new-password-123',
    }));

    expect(response.status).toBe(409);
    expect((await response.json()).code).toBe('ACCOUNT_EXISTS');
    expect(JSON.stringify(mocks.logAuthEvent.mock.calls)).not.toContain('scrypt$existing$hash');
    expect(mocks.createPasswordUser).not.toHaveBeenCalled();
  });

  it('sends a verification link instead of setting a password on a Google-only account', async () => {
    mocks.findUserByEmail.mockResolvedValue(makeUser({
      email: 'student@college.ac.in',
      passwordHash: null,
      googleSub: 'google-sub-1',
      authProviders: ['google'],
    }));

    const response = await POST(makeRequest({
      name: 'Student',
      email: 'Student@College.ac.in',
      password: 'new-password-123',
    }));
    const body = await response.json() as { requiresVerification?: boolean; code?: string; message?: string };

    expect(response.status).toBe(202);
    expect(body.requiresVerification).toBe(true);
    expect(body.code).toBe('GOOGLE_LINK_VERIFICATION_SENT');
    expect(body.message).toContain('Google');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(mocks.replacePendingRegistration).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'student@college.ac.in', name: 'Student' }),
    );
    expect(mocks.createPasswordUser).not.toHaveBeenCalled();
  });

  it('hashes the password, creates the user, and issues the shared session cookie', async () => {
    let storedHash = '';
    mocks.createPasswordUser.mockImplementation(async (input: { passwordHash: string }) => {
      storedHash = input.passwordHash;
      return makeUser({ email: 'new@example.com', name: 'New Person', passwordHash: input.passwordHash });
    });

    const response = await POST(makeRequest({
      name: 'New Person',
      email: 'New@Example.com',
      password: 'correct-password-123',
    }));
    const body = await response.json() as { user?: Record<string, unknown>; authenticated?: boolean };

    expect(response.status).toBe(201);
    expect(body.authenticated).toBe(true);
    expect(body.user).toEqual({
      id: 'user-1',
      email: 'new@example.com',
      name: 'New Person',
      authProviders: ['password'],
      emailVerified: true,
    });
    expect(JSON.stringify(body)).not.toContain(storedHash);
    expect(storedHash).toMatch(/^scrypt\$16384\$8\$1\$/);

    const cookie = response.headers.get('set-cookie') ?? '';
    expect(cookie).toContain('valora_session=');
    expect(cookie.toLowerCase()).toContain('httponly');
    expect(cookie).toContain('Path=/');
    expect(JSON.stringify(mocks.logAuthEvent.mock.calls)).not.toContain(storedHash);
  });
});
