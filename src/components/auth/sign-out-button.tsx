'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut } from 'lucide-react';

export function SignOutButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function signOut() {
    setBusy(true);
    setError(false);
    try {
      const response = await fetch('/api/auth/logout', { method: 'POST' });
      if (!response.ok) throw new Error('Sign-out request failed.');
      router.replace('/login');
      router.refresh();
    } catch {
      setBusy(false);
      setError(true);
    }
  }

  return (
    <button
      type="button"
      onClick={signOut}
      disabled={busy}
      title={error ? 'Could not sign out. Please try again.' : undefined}
      className="border-line text-muted hover:text-ink flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors disabled:opacity-50"
    >
      <LogOut className="h-3.5 w-3.5" aria-hidden />
      {busy ? 'Signing out…' : 'Sign out'}
      {error ? <span className="sr-only">Could not sign out. Please try again.</span> : null}
    </button>
  );
}
