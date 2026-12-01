import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { consumeVerificationToken, findPendingRegistrationByTokenHash } from '@/lib/server/auth-db';
import { hashPassword } from '@/lib/server/auth';
import { setSessionCookie, getAppBaseUrl, jsonError, publicUser } from '@/lib/server/auth-http';


export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  const baseUrl = getAppBaseUrl(request);
  if (!baseUrl) return jsonError('This server has no valid public URL configured.', 500);
  if (!token || token.length > 256) {
    return NextResponse.redirect(new URL('/login?error=invalid-verification-link', baseUrl));
  }

  // Do not consume the token on GET: email security scanners often prefetch links.
  const url = new URL('/verify-email', baseUrl);
  url.searchParams.set('token', token);
  return NextResponse.redirect(url);
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return jsonError('This verification link is invalid.', 400, 'INVALID_VERIFICATION_LINK');
  }

  const data = body && typeof body === 'object' ? (body as { token?: unknown; password?: unknown }) : {};
  const token = typeof data.token === 'string' ? data.token : '';
  const password = typeof data.password === 'string' ? data.password : '';
  if (!token || token.length > 256) {
    return jsonError('This verification link is invalid.', 400, 'INVALID_VERIFICATION_LINK');
  }
  if (password.length < 8 || password.length > 128) {
    return jsonError('Your password must be between 8 and 128 characters.', 400, 'INVALID_PASSWORD');
  }

  const tokenHash = createHash('sha256').update(token).digest('hex');
  if (!(await findPendingRegistrationByTokenHash(tokenHash))) {
    return jsonError('This verification link has expired or was already used. Request a new one.', 410, 'VERIFICATION_LINK_EXPIRED');
  }
  const passwordHash = await hashPassword(password);
  const user = await consumeVerificationToken(tokenHash, passwordHash);
  if (!user) {
    return jsonError('This verification link has expired or was already used. Request a new one.', 410, 'VERIFICATION_LINK_EXPIRED');
  }

  const response = NextResponse.json({ success: true, user: publicUser(user), authenticated: true });
  setSessionCookie(response, user);
  return response;
}
