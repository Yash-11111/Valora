import { randomBytes } from 'node:crypto';
import { connection, NextRequest, NextResponse } from 'next/server';
import { getAppBaseUrl } from '@/lib/server/auth-http';


const STATE_COOKIE = 'valora_google_state';
const NONCE_COOKIE = 'valora_google_nonce';

function googleRedirectUri(request: NextRequest): string {
  const configured = process.env.GOOGLE_REDIRECT_URI?.trim();
  return configured || new URL('/api/auth/google/callback', getAppBaseUrl(request)).toString();
}

export async function GET(request: NextRequest) {
  // OAuth starts are request-specific; keep env checks and state generation out
  // of the build-time prerender where local APP_URL values are intentionally HTTP.
  await connection();

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const baseUrl = getAppBaseUrl(request);

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(new URL('/login?error=google-not-configured', baseUrl));
  }

  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const authorizationUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authorizationUrl.searchParams.set('client_id', clientId);
  authorizationUrl.searchParams.set('redirect_uri', googleRedirectUri(request));
  authorizationUrl.searchParams.set('response_type', 'code');
  authorizationUrl.searchParams.set('scope', 'openid email profile');
  authorizationUrl.searchParams.set('state', state);
  authorizationUrl.searchParams.set('nonce', nonce);
  authorizationUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authorizationUrl);
  const cookieOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/auth/google',
    maxAge: 10 * 60,
  };
  response.cookies.set(STATE_COOKIE, state, cookieOptions);
  response.cookies.set(NONCE_COOKIE, nonce, cookieOptions);
  return response;
}
