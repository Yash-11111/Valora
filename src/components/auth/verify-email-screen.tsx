'use client';

import { useState } from 'react';
import type { FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, LoaderCircle, MailCheck } from 'lucide-react';

export function VerifyEmailScreen({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    token ? '' : 'This verification link is missing. Open the link from your email or request another one.',
  );

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }

    setBusy(true);
    try {
      const response = await fetch('/api/auth/verify-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(result.error ?? 'This verification link could not be used.');
        return;
      }
      router.replace('/');
      router.refresh();
    } catch {
      setError('Unable to reach VALORA. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="valora-dot-grid relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(167,139,250,0.14),transparent_52%)]" />
      <section className="relative w-full max-w-md rounded-[26px] border border-line bg-panel/95 p-7 shadow-[0_30px_100px_rgba(0,0,0,0.35)] sm:p-10">
        <div className="mb-7 flex h-14 w-14 items-center justify-center rounded-2xl border border-psych/25 bg-psych/10 text-psych">
          <MailCheck className="h-7 w-7" />
        </div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-psych">One last step</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight">Verify your email</h1>
        <p className="mt-3 text-sm leading-6 text-muted">
          Confirm that you own this email address and create your password to activate your VALORA account. This link can only be used once and expires after 30 minutes.
        </p>

        <form onSubmit={verify} className="mt-8 space-y-4">
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">Create password</span>
            <input
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              placeholder="At least 8 characters"
              className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-psych"
            />
          </label>
          <label className="block">
            <span className="mb-2 block text-xs font-medium text-muted">Confirm password</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              maxLength={128}
              placeholder="Enter your password again"
              className="h-12 w-full rounded-xl border border-line bg-canvas px-4 text-sm outline-none transition-colors placeholder:text-muted/60 focus:border-psych"
            />
          </label>
          {error && (
            <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/5 px-4 py-3 text-xs leading-5 text-rose-200">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={busy || !token}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-psych px-4 text-sm font-semibold text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
            {busy ? 'Verifying…' : 'Verify email & create account'}
          </button>
        </form>
        <p className="mt-6 text-center text-xs text-muted">
          Link expired?{' '}
          <Link href="/login?error=verification-link-expired" className="font-semibold text-psych hover:underline">
            Request a new verification email
          </Link>
        </p>
      </section>
    </main>
  );
}
