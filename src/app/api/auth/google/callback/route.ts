import {
  createPublicKey,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as NodeJsonWebKey,
} from 'node:crypto';
import { connection, NextRequest, NextResponse } from 'next/server';
import { findOrCreateGoogleUser } from '@/lib/server/auth-db';
import { getAppBaseUrl, setSessionCookie } from '@/lib/server/auth-http';


const STATE_COOKIE = 'valora_google_state';
const NONCE_COOKIE = 'valora_google_nonce';

interface GoogleTokenInfo {
  aud?: string | string[];
  iss?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  nonce?: string;
  exp?: number;
  iat?: number;
}

interface VerifiedGoogleToken extends GoogleTokenInfo {
  aud: string | string[];
  iss: string;
  sub: string;
  email: string;
  email_verified: boolean | 'true';
  nonce: string;
  exp: number;
  iat: number;
}

interface GoogleJwk {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

function matchesSecret(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  expectedNonce: string,
): Promise<VerifiedGoogleToken | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const keysResponse = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
      cache: 'no-store',
    });
    if (!keysResponse.ok) return null;
    const keySet = (await keysResponse.json()) as { keys?: GoogleJwk[] };
    const jwk = keySet.keys?.find(
      (key) => key.kid === header.kid && key.kty === 'RSA' && key.use === 'sig' && key.alg === 'RS256',
    );
    if (!jwk) return null;

    const publicKey = createPublicKey({ key: jwk as unknown as NodeJsonWebKey, format: 'jwk' });
    const validSignature = verifySignature(
      'RSA-SHA256',
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      publicKey,
      Buffer.from(encodedSignature, 'base64url'),
    );
    if (!validSignature) return null;

    const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as GoogleTokenInfo;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Math.floor(Date.now() / 1000);
    if (
      !audiences.includes(clientId) ||
      (audiences.length > 1 && (claims as GoogleTokenInfo & { azp?: string }).azp !== clientId) ||
      (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') ||
      !claims.sub ||
      !claims.email ||
      (claims.email_verified !== true && claims.email_verified !== 'true') ||
      claims.nonce !== expectedNonce ||
      typeof claims.exp !== 'number' ||
      claims.exp <= now ||
      typeof claims.iat !== 'number' ||
      claims.iat > now + 60
    ) {
      return null;
    }
    return claims as VerifiedGoogleToken;
  } catch {
    return null;
  }
}

function clearGoogleCookies(response: NextResponse): void {
  const options = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/api/auth/google',
    maxAge: 0,
  };
  response.cookies.set(STATE_COOKIE, '', options);
  response.cookies.set(NONCE_COOKIE, '', options);
}

function loginError(request: NextRequest, code: string): NextResponse {
  const response = NextResponse.redirect(
    new URL(`/login?error=${encodeURIComponent(code)}`, getAppBaseUrl(request)),
  );
  clearGoogleCookies(response);
  return response;
}

export async function GET(request: NextRequest) {
  // The OAuth callback depends on query params and cookies; keep it out of the
  // build-time prerender so local HTTP APP_URL values remain valid in dev builds.
  await connection();

  const baseUrl = getAppBaseUrl(request);
  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const expectedState = request.cookies.get(STATE_COOKIE)?.value;
  const expectedNonce = request.cookies.get(NONCE_COOKIE)?.value;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || new URL('/api/auth/google/callback', baseUrl).toString();

  if (
    !code ||
    !state ||
    !expectedState ||
    !expectedNonce ||
    !matchesSecret(state, expectedState) ||
    !clientId ||
    !clientSecret
  ) {
    return loginError(request, 'google-auth-failed');
  }

  try {
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
      cache: 'no-store',
    });

    if (!tokenResponse.ok) {
      const details = await tokenResponse.text().catch(() => '');
      let providerError = '';
      try {
        providerError = (JSON.parse(details) as { error?: string }).error ?? '';
      } catch {
        // Keep the provider response out of the browser; log a bounded diagnostic only.
      }
      console.error('Google token exchange failed:', tokenResponse.status, providerError, details.slice(0, 500));
      return loginError(
        request,
        providerError === 'redirect_uri_mismatch' ? 'google-redirect-mismatch' : 'google-token-exchange-failed',
      );
    }
    const tokenData = (await tokenResponse.json()) as { id_token?: string };
    if (!tokenData.id_token) return loginError(request, 'google-auth-failed');

    const info = await verifyGoogleIdToken(tokenData.id_token, clientId, expectedNonce);
    if (!info) {
      console.error('Google ID token validation failed. Check OAuth client ID, authorized domain, and Google account verification.');
      return loginError(request, 'google-id-token-invalid');
    }

    const email = info.email.trim().toLowerCase();
    const name = (info.name || email.split('@')[0]).trim().slice(0, 80) || 'VALORA learner';
    const user = await findOrCreateGoogleUser({ email, name, googleSub: info.sub });
    const response = NextResponse.redirect(new URL('/', baseUrl));
    clearGoogleCookies(response);
    setSessionCookie(response, user);
    return response;
  } catch (error) {
    console.error('Google sign-in failed:', error);
    return loginError(request, 'google-auth-failed');
  }
}
