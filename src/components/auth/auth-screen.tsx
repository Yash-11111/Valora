'use client';

import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, LoaderCircle, Mail, ShieldCheck } from 'lucide-react';
import { ValoraLogo } from '@/components/brand/valora-logo';

type AuthMode = 'login' | 'register';
type Notice = { kind: 'success' | 'error'; message: string } | null;

function GoogleMark() {
  return (
    <span
      aria-hidden
      className="bg-[conic-gradient(from_-45deg,#4285F4_0_25%,#34A853_25%_50%,#FBBC05_50%_75%,#EA4335_75%_100%)] bg-clip-text text-lg font-bold text-transparent"
    >
      G
    </span>
  );
}

const GOOGLE_ERRORS: Record<string, string> = {
  'google-not-configured': 'Google sign-in is not fully configured on this server. Check the server environment variables and restart or redeploy.',
  'google-email-unverified': 'Google did not confirm ownership of this email address. Please use a verified Google account.',
  'google-redirect-mismatch': 'Google rejected the redirect URI. Confirm GOOGLE_REDIRECT_URI matches the callback registered in Google Cloud Console.',
  'google-token-exchange-failed': 'Google rejected the OAuth code exchange. Check that the client ID, client secret, and redirect URI belong to the same Google OAuth Web application.',
  'google-id-token-invalid': 'Google returned an ID token that VALORA could not validate. Check the OAuth client ID and use a verified Google account.',
  'google-session-unavailable': 'VALORA could not create a secure session. Ask the site owner to set SESSION_SECRET to at least 32 random characters and redeploy.',
  'google-account-conflict': 'This Google email is already linked to a different VALORA account. Sign in with your existing method or contact support.',
  'google-user-storage-failed': 'VALORA could not save your account right now. Please try again in a moment.',
  'google-auth-failed': 'Google sign-in could not be completed. Check the Google OAuth settings and try again.',
  'invalid-verification-link': 'This verification link is invalid. Request a new one below.',
  'verification-link-expired': 'This verification link has expired or was already used. Request a new one below.',
};

export function AuthScreen({
  initialError,
}: {
  initialError?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [googleStatus, setGoogleStatus] = useState<'checking' | 'ready' | 'missing' | 'error'>('checking');
  const [googleMissing, setGoogleMissing] = useState<string[]>([]);
  const [googleIssues, setGoogleIssues] = useState<string[]>([]);
  const googleSettings = Array.from(new Set([...googleMissing, ...googleIssues]));
  const googleEnabled = googleStatus === 'ready';
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [notice, setNotice] = useState<Notice>(
    initialError
      ? { kind: 'error', message: GOOGLE_ERRORS[initialError] ?? 'Something went wrong. Please try again.' }
      : null,
  );
  const [verificationPending, setVerificationPending] = useState(
    Boolean(initialError?.includes('verification')),
  );

  useEffect(() => {
    let active = true;
    fetch('/api/auth/google/status', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not check Google OAuth configuration');
        return (await response.json()) as {
          configured?: boolean;
          ready?: boolean;
          missing?: string[];
          issues?: string[];
        };
      })
      .then((result) => {
        if (!active) return;
        setGoogleMissing(result.missing ?? []);
        setGoogleIssues(result.issues ?? []);
        setGoogleStatus((result.ready ?? result.configured) ? 'ready' : 'missing');
      })
      .catch(() => {
        if (active) setGoogleStatus('error');
      });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    setVerificationPending(false);

    try {
      const response = await fetch(`/api/auth/${mode === 'register' ? 'register' : 'login'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          mode === 'register' ? { name, email } : { email, password },
        ),
      });
      const result = (await response.json()) as { message?: string; error?: string; code?: string };

      if (!response.ok) {
        setNotice({ kind: 'error', message: result.error ?? 'We could not complete that request.' });
        if (result.code === 'EMAIL_NOT_VERIFIED' || result.code === 'EMAIL_DELIVERY_FAILED') {
          setVerificationPending(true);
        }
        return;
      }

      if (mode === 'register') {
        setVerificationPending(true);
        setNotice({ kind: 'success', message: result.message ?? 'Check your inbox to verify your email.' });
        return;
      }

      router.replace('/');
      router.refresh();
    } catch {
      setNotice({ kind: 'error', message: 'Unable to reach VALORA. Check your connection and try again.' });
    } finally {
      setBusy(false);
    }
  }

  async function resendVerification() {
    if (!email.trim()) {
      setNotice({ kind: 'error', message: 'Enter your email address first.' });
      return;
    }
    setResending(true);
    setNotice(null);
    try {
      const response = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      setNotice({
        kind: response.ok ? 'success' : 'error',
        message: response.ok
          ? result.message ?? 'If an unverified account exists, a new email has been sent.'
          : result.error ?? 'We could not send another verification email.',
      });
    } catch {
      setNotice({ kind: 'error', message: 'Unable to reach VALORA. Please try again.' });
    } finally {
      setResending(false);
    }
  }

  return (
    <main className="valora-dot-grid relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12 md:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_15%,rgba(167,139,250,0.13),transparent_42%),radial-gradient(ellipse_at_90%_85%,rgba(56,189,248,0.08),transparent_38%)]" />

      <div className="relative mx-auto grid w-full max-w-5xl overflow-hidden rounded-[28px] border border-line bg-panel/90 shadow-[0_30px_100px_rgba(0,0,0,0.35)] lg:grid-cols-[0.95fr_1.05fr]">
        <section className="relative hidden min-h-[680px] flex-col justify-between overflow-hidden border-r border-line p-10 lg:flex">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_25%_35%,rgba(167,139,250,0.14),transparent_45%)]" />
          <div className="relative">
            <Link
              href="/"
              aria-label="VALORA home"
              className="inline-flex min-h-[44px] items-center rounded-lg text-ink"
            >
              <ValoraLogo size={34} decorative />
            </Link>
            <p className="font-display mt-24 max-w-sm text-4xl font-semibold leading-[1.15] tracking-tight">
              Follow the thread of <span className="text-psych">understanding.</span>
            </p>
            <p className="mt-5 max-w-sm text-sm leading-7 text-muted">
              Explore ideas as a living map. Build connections, learn at your own pace, and pick up where curiosity takes you.
            </p>
          </div>

          <div className="relative space-y-4">
            <div className="flex items-center gap-3 rounded-2xl border border-line bg-canvas/55 p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-psych/10 text-psych">
                <ShieldCheck className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-medium">Your account, protected</p>
                <p className="mt-1 text-xs text-muted">Verified email and secure sign-in.</p>
              </div>
            </div>
            <p className="text-[11px] tracking-wide text-muted">KNOWLEDGE, AS A LIVING MAP.</p>
          </div>
        </section>

        <section className="flex min-h-[680px] flex-col justify-center px-6 py-10 sm:px-10 lg:px-12">
          <div className="mb-10 lg:hidden">
            <Link
              href="/"
              aria-label="VALORA home"
              className="-ml-1 inline-flex min-h-[44px] items-center gap-3 rounded-lg px-1"
            >
              <ValoraLogo size={30} decorative />
            </Link>
            <p className="mt-3 text-sm text-muted">Knowledge, as a living map.</p>
          </div>

          <div className="mb-8">
            <p className="font-brand text-[11px] font-bold uppercase tracking-[0.22em] text-psych">
              {mode === 'login' ? 'Welcome back' : 'Start your journey'}
            </p>
            <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight">
              {mode === 'login' ? 'Sign in to VALORA' : 'Create your account'}
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted">
              {mode === 'login'
                ? 'Continue exploring your map of knowledge.'
                : 'We will email you a verification link. Open it to set your password and activate your account.'}
            </p>
          </div>

          <div
            role="group"
            aria-label="Authentication mode"
            className="mb-6 grid grid-cols-2 rounded-xl border border-line bg-canvas p-1"
          >
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setPassword('');
                setNotice(null);
                setVerificationPending(false);
              }}
              aria-pressed={mode === 'login'}
              className={`flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors ${mode === 'login' ? 'bg-panel text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setPassword('');
                setNotice(null);
                setVerificationPending(false);
              }}
              aria-pressed={mode === 'register'}
              className={`flex min-h-[44px] items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors ${mode === 'register' ? 'bg-panel text-ink shadow-sm' : 'text-muted hover:text-ink'}`}
            >
              Create account
            </button>
          </div>

          {googleEnabled ? (
            <a
              href="/api/auth/google"
              className="flex min-h-[48px] items-center justify-center gap-3 rounded-xl border border-line bg-canvas text-sm font-medium transition-colors hover:border-muted hover:bg-white/[0.03]"
            >
              <GoogleMark />
              Continue with Google
            </a>
          ) : (
            <button
              type="button"
              disabled
              aria-describedby={googleStatus === 'missing' ? 'google-status-hint' : undefined}
              className="flex min-h-[48px] w-full cursor-not-allowed items-center justify-center gap-3 rounded-xl border border-line bg-canvas text-sm font-medium opacity-50"
            >
              <GoogleMark />
              {googleStatus === 'checking' ? 'Checking Google sign-in…' : 'Continue with Google'}
            </button>
          )}
          {googleStatus === 'missing' && (
            <p id="google-status-hint" className="mt-2 text-center text-[11px] text-muted">
              Google sign-in settings need attention: {googleSettings.join(', ') || 'configuration unavailable'}. Fix them in this environment and restart or redeploy.
            </p>
          )}
          {googleStatus === 'error' && (
            <p className="mt-2 text-center text-[11px] text-muted">
              Could not check Google sign-in configuration. Refresh the page or check the server logs.
            </p>
          )}

          <div className="my-6 flex items-center gap-3 text-[10px] uppercase tracking-[0.18em] text-muted">
            <span className="h-px flex-1 bg-line" />
            or continue with email
            <span className="h-px flex-1 bg-line" />
          </div>

          <form onSubmit={submit} className="space-y-4">
            {mode === 'register' && (
              <label htmlFor="auth-name" className="block">
                <span className="mb-2 block text-xs font-medium text-muted">Full name</span>
                <input
                  id="auth-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={80}
                  placeholder="Your name"
                  className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-psych"
                />
              </label>
            )}
            <label htmlFor="auth-email" className="block">
              <span className="mb-2 block text-xs font-medium text-muted">Email address</span>
              <span className="relative block">
                <Mail className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
                <input
                  id="auth-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  autoComplete="email"
                  required
                  maxLength={254}
                  placeholder="you@example.com"
                  className="h-12 w-full rounded-xl border border-line bg-canvas pl-11 pr-4 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-psych"
                />
              </span>
            </label>
            {mode === 'login' && (
              <label htmlFor="auth-password" className="block">
                <span className="mb-2 block text-xs font-medium text-muted">Password</span>
                <input
                  id="auth-password"
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                  maxLength={128}
                  placeholder="Your password"
                  className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-psych"
                />
              </label>
            )}

            {notice && (
              <div
                role={notice.kind === 'error' ? 'alert' : 'status'}
                className={`rounded-xl border px-4 py-3 text-xs leading-5 ${notice.kind === 'error' ? 'border-rose-400/25 bg-rose-400/5 text-rose-200' : 'border-emerald-400/25 bg-emerald-400/5 text-emerald-200'}`}
              >
                <div className="flex items-start gap-2">
                  {notice.kind === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
                  <span>{notice.message}</span>
                </div>
              </div>
            )}

            {verificationPending && (
              <button
                type="button"
                onClick={resendVerification}
                disabled={resending}
                className="inline-flex min-h-[44px] items-center px-1 text-xs font-semibold text-psych underline-offset-4 hover:underline disabled:opacity-50"
              >
                {resending ? 'Sending…' : 'Resend verification email'}
              </button>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-psych px-4 text-sm font-semibold text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden /> : null}
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Send verification email'}
              {!busy && <ArrowRight className="h-4 w-4" aria-hidden />}
            </button>
          </form>

          <p className="mt-7 text-center text-[11px] leading-5 text-muted">
            {mode === 'register'
              ? 'We will only activate your account after you verify that you own this email address.'
              : 'Your learning progress remains stored locally in this browser.'}
          </p>
        </section>
      </div>
    </main>
  );
}
