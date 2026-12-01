import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  clearLoginAttempts,
  countRecentLoginAttempts,
  findUserByEmail,
  recordFailedLoginAttempt,
} from '@/lib/server/auth-db';
import { hasAuthProvider } from '@/lib/server/auth-db-types';
import { DUMMY_PASSWORD_HASH, verifyPassword } from '@/lib/server/auth';
import { getAuthStorageKind } from '@/lib/server/auth-config';
import { jsonError, publicUser, setSessionCookie } from '@/lib/server/auth-http';
import { logAuthEvent } from '@/lib/server/auth-logger';
import { isValidEmail, normalizeEmail } from '@/lib/server/auth-validation';


export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Please submit valid login details.', 400, 'INVALID_BODY');
  }

  const data = body && typeof body === 'object'
    ? (body as { email?: unknown; password?: unknown })
    : {};
  const email = normalizeEmail(data.email);
  const password = typeof data.password === 'string' ? data.password : '';

  const attemptKey = createHash('sha256').update(email).digest('hex');
  const windowStart = Date.now() - 15 * 60 * 1000;
  if ((await countRecentLoginAttempts(attemptKey, windowStart)) >= 10) {
    logAuthEvent('warn', 'password.sign_in_rate_limited', { reason: 'too_many_attempts' });
    return jsonError('Too many sign-in attempts. Please wait 15 minutes and try again.', 429, 'LOGIN_RATE_LIMITED');
  }

  const user = isValidEmail(email) ? await findUserByEmail(email) : null;
  // Always run one scrypt verification, even for unknown accounts, so invalid
  // credentials cannot be distinguished by response timing.
  const passwordValid = await verifyPassword(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);

  if (!user || !user.passwordHash || !passwordValid) {
    await recordFailedLoginAttempt(attemptKey);
    const reason = !user ? 'user_missing' : !user.passwordHash ? 'password_not_set' : 'invalid_password';
    logAuthEvent('warn', 'password.sign_in_failed', { reason, database: getAuthStorageKind() });

    if (user && !user.passwordHash && hasAuthProvider(user, 'google')) {
      return jsonError(
        'This account uses Google sign-in. Continue with Google, or verify your email to add a password.',
        401,
        'PASSWORD_NOT_SET',
      );
    }
    return jsonError('Email or password is incorrect.', 401, 'INVALID_CREDENTIALS');
  }

  if (!user.emailVerified) {
    logAuthEvent('warn', 'password.sign_in_failed', { reason: 'email_not_verified' });
    return jsonError('Verify your email address before signing in.', 403, 'EMAIL_NOT_VERIFIED');
  }

  await clearLoginAttempts(attemptKey);
  const response = NextResponse.json({ user: publicUser(user), authenticated: true });
  setSessionCookie(response, user);
  logAuthEvent('info', 'password.sign_in_succeeded', {
    database: getAuthStorageKind(),
    providerCount: user.authProviders.length,
  });
  return response;
}
