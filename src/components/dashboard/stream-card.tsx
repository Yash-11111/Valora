'use client';

import { ArrowUpRight } from 'lucide-react';
import { streamConceptCount } from '@/data/seeds';
import { STREAM_ACCENTS, STREAM_HOOKS } from '@/lib/types';
import type { Stream } from '@/lib/types';

interface Props {
  stream: Stream;
  onSelect: (stream: Stream) => void;
}

export function StreamCard({ stream, onSelect }: Props) {
  const accent = STREAM_ACCENTS[stream];
  const label = stream[0].toUpperCase() + stream.slice(1);
  const count = streamConceptCount(stream);

  return (
    <button
      type="button"
      onClick={() => onSelect(stream)}
      className="valora-glass group relative min-h-[190px] overflow-hidden rounded-3xl p-5 text-left transition-transform duration-300 hover:-translate-y-1 sm:p-6"
    >
      <div
        className="valora-ambient pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full opacity-20 blur-3xl"
        style={{ background: accent }}
      />
      <div className="relative flex items-start justify-between">
        <span
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-lg font-semibold"
          style={{ color: accent, backgroundColor: `${accent}1f` }}
        >
          {label[0]}
        </span>
        <ArrowUpRight className="text-muted group-hover:text-ink h-5 w-5 transition-colors" aria-hidden />
      </div>
      <h2 className="font-brand relative mt-5 text-base font-bold uppercase tracking-[0.22em] sm:mt-6 sm:text-lg">
        {label}
      </h2>
      <p className="text-muted relative mt-2 min-h-10 text-sm leading-relaxed">{STREAM_HOOKS[stream]}</p>
      <div className="relative mt-5 flex items-center justify-between gap-2 border-t border-line pt-4 sm:mt-6">
        <span className="text-muted text-xs">{count} bundled concepts</span>
        <span className="text-xs font-medium" style={{ color: accent }}>
          Open →
        </span>
      </div>
    </button>
  );
}
