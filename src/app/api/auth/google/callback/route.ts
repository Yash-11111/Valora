import {
  createPublicKey,
  timingSafeEqual,
  verify as verifySignature,
  type JsonWebKey as NodeJsonWebKey,
} from 'node:crypto';
import { connection, NextRequest, NextResponse } from 'next/server';
import { safeNextPath } from '@/lib/auth-next';
import { findOrCreateGoogleUser } from '@/lib/server/auth-db';
import {
  getAuthStorageKind,
  getGoogleRedirectUri,
  getSessionSecretIssue,
  isAuthProduction,
  sanitizeEnvValue,
} from '@/lib/server/auth-config';
import { getAppBaseUrl, setSessionCookie } from '@/lib/server/auth-http';
import { logAuthEvent } from '@/lib/server/auth-logger';


const STATE_COOKIE = 'valora_google_state';
const NONCE_COOKIE = 'valora_google_nonce';
const NEXT_COOKIE = 'valora_google_next';

interface GoogleTokenInfo {
  aud?: string | string[];
  azp?: string;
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

type IdTokenFailureReason =
  | 'malformed_token'
  | 'invalid_header'
  | 'keys_unavailable'
  | 'signing_key_not_found'
  | 'signing_key_invalid'
  | 'invalid_signature'
  | 'audience_mismatch'
  | 'issuer_mismatch'
  | 'claims_missing'
  | 'email_unverified'
  | 'nonce_mismatch'
  | 'expired'
  | 'issued_in_future'
  | 'verification_error';

type IdTokenVerification =
  | { ok: true; claims: VerifiedGoogleToken }
  | { ok: false; reason: IdTokenFailureReason; status?: number };

function matchesSecret(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  return leftBuffer.length === rightBuffer.length && timingSafeEqual(leftBuffer, rightBuffer);
}

async function verifyGoogleIdToken(
  idToken: string,
  clientId: string,
  expectedNonce: string,
): Promise<IdTokenVerification> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return { ok: false, reason: 'malformed_token' };

  try {
    const [encodedHeader, encodedPayload, encodedSignature] = parts;
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return { ok: false, reason: 'invalid_header' };

    const keysResponse = await fetch('https://www.googleapis.com/oauth2/v3/certs', {
      cache: 'no-store',
    });
    if (!keysResponse.ok) {
      return { ok: false, reason: 'keys_unavailable', status: keysResponse.status };
    }
    const keySet = (await keysResponse.json()) as { keys?: GoogleJwk[] };
    const jwk = keySet.keys?.find(
      (key) => key.kid === header.kid && key.kty === 'RSA' && key.use === 'sig' && key.alg === 'RS256',
    );
    if (!jwk) return { ok: false, reason: 'signing_key_not_found' };

    let publicKey: ReturnType<typeof createPublicKey>;
    try {
      publicKey = createPublicKey({ key: jwk as unknown as NodeJsonWebKey, format: 'jwk' });
    } catch {
      return { ok: false, reason: 'signing_key_invalid' };
    }

    const validSignature = verifySignature(
      'RSA-SHA256',
      Buffer.from(`${encodedHeader}.${encodedPayload}`),
      publicKey,
      Buffer.from(encodedSignature, 'base64url'),
    );
    if (!validSignature) return { ok: false, reason: 'invalid_signature' };

    const claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as GoogleTokenInfo;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Math.floor(Date.now() / 1000);

    if (!audiences.includes(clientId) || (audiences.length > 1 && claims.azp !== clientId)) {
      return { ok: false, reason: 'audience_mismatch' };
    }
    if (claims.iss !== 'accounts.google.com' && claims.iss !== 'https://accounts.google.com') {
      return { ok: false, reason: 'issuer_mismatch' };
    }
    if (!claims.sub || !claims.email) return { ok: false, reason: 'claims_missing' };
    if (claims.email_verified !== true && claims.email_verified !== 'true') {
      return { ok: false, reason: 'email_unverified' };
    }
    if (claims.nonce !== expectedNonce) return { ok: false, reason: 'nonce_mismatch' };
    if (typeof claims.exp !== 'number' || claims.exp <= now) return { ok: false, reason: 'expired' };
    if (typeof claims.iat !== 'number' || claims.iat > now + 60) {
      return { ok: false, reason: 'issued_in_future' };
    }

    return { ok: true, claims: claims as VerifiedGoogleToken };
  } catch {
    return { ok: false, reason: 'verification_error' };
  }
}

function clearGoogleCookies(response: NextResponse): void {
  const options = {
    httpOnly: true,
    secure: isAuthProduction(),
    sameSite: 'lax' as const,
    path: '/api/auth/google',
    maxAge: 0,
  };
  response.cookies.set(STATE_COOKIE, '', options);
  response.cookies.set(NONCE_COOKIE, '', options);
  response.cookies.set(NEXT_COOKIE, '', options);
}

function loginError(request: NextRequest, code: string, baseUrl: string | null): NextResponse {
  const response = baseUrl
    ? NextResponse.redirect(new URL(`/login?error=${encodeURIComponent(code)}`, baseUrl))
    : NextResponse.json({ error: 'Google sign-in is unavailable on this server.' }, { status: 500 });
  clearGoogleCookies(response);
  return response;
}

function safeProviderError(value: unknown): string {
  if (typeof value !== 'string') return 'unknown';
  const normalized = value.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 64);
  return normalized || 'unknown';
}

function readProviderError(details: string): string {
  try {
    const parsed = JSON.parse(details) as { error?: unknown };
    return typeof parsed.error === 'string' ? parsed.error : '';
  } catch {
    return '';
  }
}

function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

function mongoErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object' || !('code' in error)) return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'number' || typeof code === 'string' ? String(code).slice(0, 32) : null;
}

export async function GET(request: NextRequest) {
  // The OAuth callback depends on query params and cookies; keep it out of the
  // build-time prerender so local HTTP APP_URL values remain valid in dev builds.
  await connection();

  const baseUrl = getAppBaseUrl(request);
  if (!baseUrl) return loginError(request, 'google-auth-failed', baseUrl);

  const sessionIssue = getSessionSecretIssue();
  if (sessionIssue) {
    const production = isAuthProduction();
    logAuthEvent(production ? 'error' : 'warn', 'google.session_secret_invalid', {
      reason: sessionIssue,
      environment: production ? 'production' : 'development',
    });
    if (production) return loginError(request, 'google-session-unavailable', baseUrl);
  }

  const code = request.nextUrl.searchParams.get('code');
  const state = request.nextUrl.searchParams.get('state');
  const expectedState = request.cookies.get(STATE_COOKIE)?.value;
  const expectedNonce = request.cookies.get(NONCE_COOKIE)?.value;
  const clientId = sanitizeEnvValue(process.env.GOOGLE_CLIENT_ID);
  const clientSecret = sanitizeEnvValue(process.env.GOOGLE_CLIENT_SECRET);
  const redirectUri = getGoogleRedirectUri(request);

  const requestIssues: string[] = [];
  if (!code) requestIssues.push('missing_code');
  if (!state || !expectedState) requestIssues.push('missing_state');
  else if (!matchesSecret(state, expectedState)) requestIssues.push('state_mismatch');
  if (!expectedNonce) requestIssues.push('missing_nonce');
  if (!clientId || !clientSecret) requestIssues.push('missing_client_config');
  if (!redirectUri) requestIssues.push('redirect_uri_unresolved');

  if (
    !code ||
    !state ||
    !expectedState ||
    !expectedNonce ||
    !clientId ||
    !clientSecret ||
    !redirectUri ||
    !matchesSecret(state, expectedState)
  ) {
    logAuthEvent('error', 'google.callback_invalid_request', { reasons: requestIssues });
    return loginError(
      request,
      !clientId || !clientSecret ? 'google-not-configured' : 'google-auth-failed',
      baseUrl,
    );
  }

  let tokenResponse: Response;
  try {
    tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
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
  } catch (error) {
    logAuthEvent('error', 'google.token_exchange_transport_failed', { errorName: errorName(error) });
    return loginError(request, 'google-token-exchange-failed', baseUrl);
  }

  if (!tokenResponse.ok) {
    const details = await tokenResponse.text().catch(() => '');
    // Log only a bounded provider error code; never the response body, code, or secret.
    const providerError = safeProviderError(readProviderError(details));
    logAuthEvent('error', 'google.token_exchange_failed', {
      status: tokenResponse.status,
      providerError,
    });
    return loginError(
      request,
      providerError === 'redirect_uri_mismatch' ? 'google-redirect-mismatch' : 'google-token-exchange-failed',
      baseUrl,
    );
  }

  let tokenData: { id_token?: unknown };
  try {
    tokenData = (await tokenResponse.json()) as { id_token?: unknown };
  } catch (error) {
    logAuthEvent('error', 'google.token_response_invalid', { errorName: errorName(error) });
    return loginError(request, 'google-auth-failed', baseUrl);
  }
  if (typeof tokenData.id_token !== 'string' || !tokenData.id_token) {
    logAuthEvent('error', 'google.token_response_invalid', { reason: 'missing_id_token' });
    return loginError(request, 'google-auth-failed', baseUrl);
  }

  const verification = await verifyGoogleIdToken(tokenData.id_token, clientId, expectedNonce);
  if (!verification.ok) {
    logAuthEvent('error', 'google.id_token_verification_failed', {
      reason: verification.reason,
      status: verification.status,
    });
    return loginError(
      request,
      verification.reason === 'email_unverified' ? 'google-email-unverified' : 'google-id-token-invalid',
      baseUrl,
    );
  }

  const email = verification.claims.email.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    logAuthEvent('error', 'google.claims_invalid', { reason: 'email_invalid' });
    return loginError(request, 'google-id-token-invalid', baseUrl);
  }
  const name = (verification.claims.name || email.split('@')[0]).trim().slice(0, 80) || 'VALORA learner';

  let user;
  try {
    user = await findOrCreateGoogleUser({ email, name, googleSub: verification.claims.sub });
  } catch (error) {
    const conflict = error instanceof Error && error.message === 'GOOGLE_ACCOUNT_CONFLICT';
    logAuthEvent('error', 'google.user_upsert_failed', {
      reason: conflict ? 'account_conflict' : 'storage_error',
      errorName: errorName(error),
      mongoCode: mongoErrorCode(error),
      database: getAuthStorageKind(),
    });
    return loginError(request, conflict ? 'google-account-conflict' : 'google-user-storage-failed', baseUrl);
  }

  const nextPath = safeNextPath(request.cookies.get(NEXT_COOKIE)?.value);
  const response = NextResponse.redirect(new URL(nextPath, baseUrl));
  clearGoogleCookies(response);
  try {
    setSessionCookie(response, user);
  } catch (error) {
    logAuthEvent('error', 'google.session_signing_failed', {
      reason: getSessionSecretIssue() ?? 'unknown',
      errorName: errorName(error),
    });
    return loginError(request, 'google-session-unavailable', baseUrl);
  }

  logAuthEvent('info', 'google.sign_in_succeeded', { database: getAuthStorageKind() });
  return response;
}
