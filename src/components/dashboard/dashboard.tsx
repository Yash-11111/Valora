'use client';

import { useCallback, useState } from 'react';
import { useRouter } from 'next/navigation';
import { RotateCcw } from 'lucide-react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import type { SessionUser } from '@/lib/types/auth';
import { randomConcept, type SearchEntry } from '@/data/seeds';
import { useValora } from '@/lib/store/valora-context';
import { STREAMS } from '@/lib/types';
import type { Mode, Stream } from '@/lib/types';
import { ModeModal } from './mode-modal';
import { SearchBar } from './search-bar';
import { StreamCard } from './stream-card';

interface Selection {
  stream: Stream;
  topic?: { id: string; title: string };
}

export function Dashboard({ user }: { user: SessionUser }) {
  const router = useRouter();
  const { resetJourney } = useValora();
  const [selection, setSelection] = useState<Selection | null>(null);

  const selectStream = useCallback((stream: Stream) => {
    setSelection({ stream });
  }, []);

  const selectEntry = useCallback((entry: SearchEntry) => {
    setSelection({ stream: entry.stream, topic: { id: entry.id, title: entry.title } });
  }, []);

  const surprise = useCallback(() => {
    const entry = randomConcept();
    setSelection({ stream: entry.stream, topic: { id: entry.id, title: entry.title } });
  }, []);

  const launch = useCallback(
    (mode: Mode) => {
      if (!selection) return;
      const params = new URLSearchParams({
        stream: selection.stream,
        mode,
        topic: selection.topic?.id ?? '',
      });
      router.push(`/workspace?${params.toString()}`);
    },
    [router, selection],
  );

  return (
    <main className="valora-dot-grid relative min-h-screen overflow-hidden">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_-10%,rgba(167,139,250,0.12),transparent_55%)]" />

      <header className="relative flex items-center justify-between px-6 py-6 md:px-10">
        <div className="flex items-baseline gap-3">
          <span className="text-xl font-bold tracking-[0.2em]">VALORA</span>
          <span className="text-muted hidden text-xs tracking-wide sm:inline">Knowledge, as a living map.</span>
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden text-right sm:block">
            <p className="text-xs font-medium text-ink">{user.name}</p>
            <p className="text-[10px] text-muted">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={resetJourney}
            className="border-line text-muted hover:text-ink flex items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            Reset journey
          </button>
          <SignOutButton />
        </div>
      </header>

      <section className="relative mx-auto flex max-w-4xl flex-col items-center px-6 pb-16 pt-16 text-center md:pt-24">
        <span className="border-line text-muted rounded-full border px-3 py-1 text-[11px] uppercase tracking-[0.2em]">
          Local-first · Deterministic · Yours
        </span>
        <h1 className="mt-8 text-4xl font-semibold tracking-tight md:text-6xl">
          Follow the thread of <span className="text-psych">understanding.</span>
        </h1>
        <p className="text-muted mt-5 max-w-xl text-base leading-relaxed md:text-lg">
          Pick a stream, then dive deep or wander wide. VALORA builds a visual map of ideas as you learn — and quietly remembers what you already know.
        </p>

        <div className="mt-10 w-full max-w-2xl">
          <SearchBar onPick={selectEntry} onSurprise={surprise} />
        </div>

      </section>

      <section className="relative mx-auto max-w-6xl px-6 pb-24">
        <div className="mb-6 flex items-end justify-between">
          <h2 className="text-lg font-semibold tracking-tight">Four streams. One map.</h2>
          <span className="text-muted text-xs">Choose where to begin</span>
        </div>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STREAMS.map((stream) => (
            <StreamCard key={stream} stream={stream} onSelect={selectStream} />
          ))}
        </div>
      </section>

      <footer className="text-muted relative border-t border-line px-6 py-8 text-center text-xs">
        VALORA · Your learning progress is stored locally in this browser
      </footer>

      {selection && (
        <ModeModal
          stream={selection.stream}
          topic={selection.topic}
          onClose={() => setSelection(null)}
          onChoose={launch}
        />
      )}
    </main>
  );
}
