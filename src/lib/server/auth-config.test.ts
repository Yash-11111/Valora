import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getAuthEnvReadiness,
  getGoogleRedirectUri,
  parseSafeUrl,
  resolveAppOrigin,
  sanitizeEnvValue,
} from './auth-config';

const AUTH_ENV_KEYS = [
  'NODE_ENV',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GOOGLE_REDIRECT_URI',
  'APP_URL',
  'SESSION_SECRET',
  'VERCEL_URL',
] as const;

type AuthEnvKey = (typeof AUTH_ENV_KEYS)[number];

function stubAuthEnv(overrides: Partial<Record<AuthEnvKey, string>> = {}): void {
  for (const key of AUTH_ENV_KEYS) {
    vi.stubEnv(key, overrides[key] ?? '');
  }
}

function makeRequest(url: string, headers: Record<string, string> = {}): Request {
  return { url, headers: new Headers(headers) } as Request;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('auth environment sanitization', () => {
  it('strips copy/paste wrappers and rejects malformed URLs without throwing', () => {
    expect(sanitizeEnvValue('  "[https://app.example.com](https://app.example.com)"  ')).toBe(
      'https://app.example.com',
    );
    expect(sanitizeEnvValue('`valora-pink.vercel.app`')).toBe('valora-pink.vercel.app');
    expect(parseSafeUrl('[app.example.com](https://app.example.com)')?.origin).toBe(
      'https://app.example.com',
    );
    expect(parseSafeUrl('https://%')).toBeNull();
    expect(parseSafeUrl('javascript:alert(1)')).toBeNull();
    expect(parseSafeUrl('https://user:password@app.example.com')).toBeNull();
  });
});

describe('canonical origin resolution', () => {
  it('prefers APP_URL over forwarded headers, request origin, and VERCEL_URL', () => {
    stubAuthEnv({
      APP_URL: ' "https://app.example.com" ',
      VERCEL_URL: 'deployment.vercel.app',
    });
    const request = makeRequest('https://request.example.com/api/auth/google/callback', {
      'x-forwarded-host': 'forwarded.example.com',
      'x-forwarded-proto': 'https',
    });

    expect(resolveAppOrigin(request)?.origin).toBe('https://app.example.com');
  });

  it('uses forwarded headers before the request origin and VERCEL_URL', () => {
    stubAuthEnv({ VERCEL_URL: 'deployment.vercel.app' });
    const request = makeRequest('https://request.example.com/api/auth/google/callback', {
      'x-forwarded-host': 'forwarded.example.com',
      'x-forwarded-proto': 'https',
    });

    expect(resolveAppOrigin(request)?.origin).toBe('https://forwarded.example.com');
  });

  it('uses the request origin before VERCEL_URL', () => {
    stubAuthEnv({ VERCEL_URL: 'deployment.vercel.app' });
    const request = makeRequest('https://request.example.com/api/auth/google/callback');

    expect(resolveAppOrigin(request)?.origin).toBe('https://request.example.com');
  });

  it('falls back to a sanitized VERCEL_URL only when no other origin is valid', () => {
    stubAuthEnv({ VERCEL_URL: '[deployment](https://deployment.vercel.app)' });
    const request = makeRequest('not a url');

    expect(resolveAppOrigin(request)?.origin).toBe('https://deployment.vercel.app');
  });

  it('keeps callback redirects on the canonical origin despite a stale configured redirect URI', () => {
    stubAuthEnv({
      NODE_ENV: 'production',
      APP_URL: 'https://valora-pink.vercel.app',
      GOOGLE_REDIRECT_URI: 'https://old-deployment.vercel.app/api/auth/google/callback',
    });
    const request = makeRequest('https://internal-deployment.vercel.app/api/auth/google/callback', {
      'x-forwarded-host': 'internal-deployment.vercel.app',
      'x-forwarded-proto': 'https',
    });

    expect(getGoogleRedirectUri(request)).toBe('https://valora-pink.vercel.app/api/auth/google/callback');
  });
});

describe('auth configuration readiness', () => {
  it('reports readiness for every required variable without returning values', () => {
    stubAuthEnv({
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'client-id-value',
      GOOGLE_CLIENT_SECRET: 'client-secret-value',
      GOOGLE_REDIRECT_URI: 'https://valora-pink.vercel.app/api/auth/google/callback',
      APP_URL: 'https://valora-pink.vercel.app',
      SESSION_SECRET: 'x'.repeat(32),
    });

    const readiness = getAuthEnvReadiness();
    expect(readiness.ready).toBe(true);
    expect(readiness.missing).toEqual([]);
    expect(readiness.issues).toEqual([]);
    expect(Object.values(readiness.checks).every((check) => check === 'ok')).toBe(true);
    expect(JSON.stringify(readiness)).not.toContain('client-secret-value');
  });

  it('flags short session secrets and redirect origin drift with safe issue codes', () => {
    stubAuthEnv({
      NODE_ENV: 'production',
      GOOGLE_CLIENT_ID: 'client-id-value',
      GOOGLE_CLIENT_SECRET: 'client-secret-value',
      GOOGLE_REDIRECT_URI: 'https://stale.vercel.app/api/auth/google/callback',
      APP_URL: 'https://valora-pink.vercel.app',
      SESSION_SECRET: 'short',
    });

    const readiness = getAuthEnvReadiness();
    expect(readiness.ready).toBe(false);
    expect(readiness.checks.SESSION_SECRET).toBe('too-short');
    expect(readiness.checks.GOOGLE_REDIRECT_URI).toBe('origin-mismatch');
    expect(readiness.issues).toContain('SESSION_SECRET_TOO_SHORT');
    expect(readiness.issues).toContain('GOOGLE_REDIRECT_URI_ORIGIN_MISMATCH');
    expect(JSON.stringify(readiness)).not.toContain('client-secret-value');
  });
});
