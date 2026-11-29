'use client';

import { useEffect } from 'react';
import { Compass, Layers, X } from 'lucide-react';
import type { Mode, Stream } from '@/lib/types';
import { STREAM_ACCENTS, STREAM_HOOKS } from '@/lib/types';

interface Props {
  stream: Stream;
  topic?: { id: string; title: string } | null;
  onClose: () => void;
  onChoose: (mode: Mode) => void;
}

const MODE_COPY: Record<Mode, { title: string; description: string; detail: string }> = {
  'deep-dive': {
    title: 'Deep Dive',
    description: 'A guided curriculum, one idea at a time.',
    detail: 'Structured graph · study reader · progress tracking',
  },
  explore: {
    title: 'Explore',
    description: 'Wander a living web of related concepts.',
    detail: 'Force graph · floating notes · surprising connections',
  },
};

export function ModeModal({ stream, topic, onClose, onChoose }: Props) {
  const accent = STREAM_ACCENTS[stream];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="valora-glass valora-scroll relative max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-3xl p-5 shadow-2xl shadow-black/60 sm:p-7">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-muted hover:text-ink absolute right-3 top-3 flex h-11 w-11 items-center justify-center rounded-lg sm:right-5 sm:top-5"
        >
          <X className="h-5 w-5" />
        </button>

        <p className="text-muted text-xs font-medium uppercase tracking-[0.18em]">Choose your path</p>
        <h2 className="mt-2 break-words pr-10 text-xl font-semibold tracking-tight sm:text-2xl">
          {topic ? topic.title : <span style={{ color: accent }}>{stream[0].toUpperCase() + stream.slice(1)}</span>}
        </h2>
        <p className="text-muted mt-2 text-sm">{STREAM_HOOKS[stream]}</p>

        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          {(['deep-dive', 'explore'] as Mode[]).map((mode) => {
            const copy = MODE_COPY[mode];
            const Icon = mode === 'deep-dive' ? Layers : Compass;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onChoose(mode)}
                className="border-line hover:border-current group min-h-[120px] rounded-2xl border p-4 text-left transition-colors sm:p-5"
                style={{ '--mode-accent': accent } as React.CSSProperties}
              >
                <Icon className="h-6 w-6" style={{ color: accent }} aria-hidden />
                <h3 className="mt-3 text-base font-semibold">{copy.title}</h3>
                <p className="text-muted mt-1 text-sm">{copy.description}</p>
                <p className="mt-4 text-[11px] uppercase tracking-wide" style={{ color: accent }}>
                  {copy.detail}
                </p>
              </button>
            );
          })}
        </div>

        <p className="text-muted mt-6 text-center text-[11px]">
          Everything runs locally. No account, no network, no tracking.
        </p>
      </div>
    </div>
  );
}
