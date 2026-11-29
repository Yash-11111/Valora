import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import {
  clearLoginAttempts,
  countRecentLoginAttempts,
  findUserByEmail,
  recordFailedLoginAttempt,
} from '@/lib/server/auth-db';
import { verifyPassword } from '@/lib/server/auth';
import { jsonError, setSessionCookie } from '@/lib/server/auth-http';


export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('Please submit valid login details.', 400);
  }

  const data = body && typeof body === 'object'
    ? (body as { email?: unknown; password?: unknown })
    : {};
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  const password = typeof data.password === 'string' ? data.password : '';

  if (!email || !password) return jsonError('Enter your email and password.', 400);

  const attemptKey = createHash('sha256').update(email).digest('hex');
  const windowStart = Date.now() - 15 * 60 * 1000;
  if ((await countRecentLoginAttempts(attemptKey, windowStart)) >= 10) {
    return jsonError('Too many sign-in attempts. Please wait 15 minutes and try again.', 429, 'LOGIN_RATE_LIMITED');
  }

  const user = await findUserByEmail(email);
  if (!user?.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    await recordFailedLoginAttempt(attemptKey);
    return jsonError('Email or password is incorrect.', 401, 'INVALID_CREDENTIALS');
  }
  if (!user.emailVerifiedAt) {
    return jsonError('Verify your email address before signing in.', 403, 'EMAIL_NOT_VERIFIED');
  }

  await clearLoginAttempts(attemptKey);
  const response = NextResponse.json({
    user: { id: user.id, email: user.email, name: user.name },
  });
  setSessionCookie(response, user);
  return response;
}
