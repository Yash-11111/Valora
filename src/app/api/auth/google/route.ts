import { randomBytes } from 'node:crypto';
import { connection, NextRequest, NextResponse } from 'next/server';
import { safeNextPath } from '@/lib/auth-next';
import { getAuthEnvReadiness, getGoogleRedirectUri, isAuthProduction, sanitizeEnvValue } from '@/lib/server/auth-config';
import { getAppBaseUrl } from '@/lib/server/auth-http';
import { logAuthEvent } from '@/lib/server/auth-logger';


const STATE_COOKIE = 'valora_google_state';
const NONCE_COOKIE = 'valora_google_nonce';
const NEXT_COOKIE = 'valora_google_next';

function loginRedirect(request: NextRequest, code: string): NextResponse {
  const baseUrl = getAppBaseUrl(request);
  if (!baseUrl) {
    return NextResponse.json({ error: 'Google sign-in is unavailable on this server.' }, { status: 500 });
  }
  return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(code)}`, baseUrl));
}

export async function GET(request: NextRequest) {
  // OAuth starts are request-specific; keep env checks and state generation out
  // of the build-time prerender where local APP_URL values are intentionally HTTP.
  await connection();

  const readiness = getAuthEnvReadiness(request);
  if (!readiness.ready) {
    logAuthEvent('error', 'google.start_not_configured', { issues: readiness.issues });
    return loginRedirect(request, 'google-not-configured');
  }

  const redirectUri = getGoogleRedirectUri(request);
  if (!redirectUri) {
    logAuthEvent('error', 'google.start_origin_unresolved', {});
    return loginRedirect(request, 'google-auth-failed');
  }

  const clientId = sanitizeEnvValue(process.env.GOOGLE_CLIENT_ID);
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const authorizationUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authorizationUrl.searchParams.set('client_id', clientId);
  authorizationUrl.searchParams.set('redirect_uri', redirectUri);
  authorizationUrl.searchParams.set('response_type', 'code');
  authorizationUrl.searchParams.set('scope', 'openid email profile');
  authorizationUrl.searchParams.set('state', state);
  authorizationUrl.searchParams.set('nonce', nonce);
  authorizationUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authorizationUrl);
  const cookieOptions = {
    httpOnly: true,
    secure: isAuthProduction(),
    sameSite: 'lax' as const,
    path: '/api/auth/google',
    maxAge: 10 * 60,
  };
  response.cookies.set(STATE_COOKIE, state, cookieOptions);
  response.cookies.set(NONCE_COOKIE, nonce, cookieOptions);
  response.cookies.set(NEXT_COOKIE, safeNextPath(request.nextUrl.searchParams.get('next')), cookieOptions);
  return response;
}
