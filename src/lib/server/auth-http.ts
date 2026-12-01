import { NextResponse } from 'next/server';
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from './auth';
import { isAuthProduction, resolveAppOrigin } from './auth-config';
import type { AuthUser } from './auth-db-types';
import { publicAuthUser } from './auth-db-types';
import { logAuthEvent } from './auth-logger';
import type { SessionUser } from '../types/auth';

export function publicUser(user: AuthUser): ReturnType<typeof publicAuthUser> {
  return publicAuthUser(user);
}

export function setSessionCookie(response: NextResponse, user: SessionUser): void {
  response.cookies.set(SESSION_COOKIE, createSessionToken(user), {
    httpOnly: true,
    secure: isAuthProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: isAuthProduction(),
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

/** Returns the canonical public origin, or null if no candidate is valid. */
export function getAppBaseUrl(request: Request): string | null {
  const origin = resolveAppOrigin(request);
  if (!origin) logAuthEvent('error', 'auth.origin_unresolved', {});
  return origin?.origin ?? null;
}

export function jsonError(message: string, status: number, code?: string): NextResponse {
  return NextResponse.json({ error: message, ...(code ? { code } : {}) }, { status });
}
