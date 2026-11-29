'use client';

import { ArrowUpRight, Bookmark, Moon, Sun } from 'lucide-react';
import { STREAM_ACCENTS, type Recommendation, type Stream, type ValoraNode } from '@/lib/types';
import { ReaderContent } from './reader-content';

interface Props {
  node: ValoraNode;
  stream: Stream;
  recommendations: Recommendation[];
  paperMode: boolean;
  bookmarked: boolean;
  onTogglePaper: () => void;
  onToggleBookmark: () => void;
  onFocus: (nodeId: string) => void;
  onStudy: () => void;
}

export function ExploreReader({
  node,
  stream,
  recommendations,
  paperMode,
  bookmarked,
  onTogglePaper,
  onToggleBookmark,
  onFocus,
  onStudy,
}: Props) {
  const accent = STREAM_ACCENTS[stream];

  return (
    <aside className="valora-glass valora-scroll absolute bottom-4 right-4 top-4 z-10 w-[420px] overflow-y-auto rounded-3xl p-4 shadow-2xl shadow-black/50">
      <div className="mb-3 flex items-center justify-between gap-2 px-1">
        <span className="text-muted text-[11px] font-medium uppercase tracking-[0.16em]">Field notes</span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleBookmark}
            aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark concept'}
            className="text-muted hover:text-ink rounded-lg p-1.5 transition-colors"
          >
            <Bookmark className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`} style={bookmarked ? { color: accent } : undefined} />
          </button>
          <button
            type="button"
            onClick={onTogglePaper}
            aria-label="Toggle paper mode"
            className="text-muted hover:text-ink rounded-lg p-1.5 transition-colors"
          >
            {paperMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <ReaderContent node={node} paperMode={paperMode} />

      {recommendations.length > 0 && (
        <section className="mt-5 px-1 pb-2">
          <h2 className="text-muted text-[11px] font-semibold uppercase tracking-wider">Wander next</h2>
          <div className="mt-2 space-y-2">
            {recommendations.map((rec) => (
              <button
                key={rec.nodeId}
                type="button"
                onClick={() => onFocus(rec.nodeId)}
                className="border-line hover:border-current flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors"
              >
                <span className="min-w-0">
                  <span className="text-ink block truncate text-sm font-medium">{rec.nodeId.split(':')[1]?.replace(/-/g, ' ') ?? rec.nodeId}</span>
                  <span className="text-muted block truncate text-[11px]">{rec.reason}</span>
                </span>
                <ArrowUpRight className="text-muted h-4 w-4 shrink-0" aria-hidden />
              </button>
            ))}
          </div>
        </section>
      )}

      <button
        type="button"
        onClick={onStudy}
        className="mt-4 w-full rounded-xl px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
        style={{ backgroundColor: accent }}
      >
        Study this in Deep Dive →
      </button>
    </aside>
  );
}
