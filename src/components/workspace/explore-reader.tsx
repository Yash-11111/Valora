'use client';

import { useState } from 'react';
import { ArrowUpRight, Bookmark, ChevronDown, ChevronUp, Moon, Sun } from 'lucide-react';
import { STREAM_ACCENTS, type Recommendation, type Stream, type ValoraNode } from '@/lib/types';
import { ReaderContent } from './reader-content';

interface Props {
  node: ValoraNode;
  stream: Stream;
  recommendations: Array<Recommendation & { title?: string }>;
  visitedCount: number;
  totalCount: number;
  entryNodeId: string;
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
  visitedCount,
  totalCount,
  entryNodeId,
  paperMode,
  bookmarked,
  onTogglePaper,
  onToggleBookmark,
  onFocus,
  onStudy,
}: Props) {
  const accent = STREAM_ACCENTS[stream];
  const [expanded, setExpanded] = useState(true);
  const isEntry = node.id === entryNodeId;

  if (!expanded) {
    return (
      <button
        type="button"
        onClick={() => setExpanded(true)}
        aria-expanded={false}
        className="valora-glass valora-safe-bottom absolute inset-x-0 bottom-0 z-20 flex min-h-[64px] w-full items-center justify-center gap-2 rounded-t-3xl border-b-0 text-sm font-medium shadow-2xl shadow-black/50 md:hidden"
      >
        <ChevronUp className="text-muted h-4 w-4" aria-hidden />
        Field notes
      </button>
    );
  }

  return (
    <aside
      aria-label="Explore field notes"
      className="valora-glass absolute inset-x-0 bottom-0 z-20 flex max-h-[72%] flex-col overflow-hidden rounded-t-3xl border-b-0 shadow-2xl shadow-black/50 md:inset-x-auto md:bottom-4 md:right-4 md:top-4 md:max-h-none md:w-[420px] md:rounded-3xl md:border-b"
    >
      <div className="shrink-0 px-4 pt-3 md:px-4 md:pt-3">
        <button
          type="button"
          onClick={() => setExpanded(false)}
          aria-label="Collapse field notes"
          className="mx-auto mb-2 flex h-5 w-12 items-center justify-center rounded-full md:hidden"
        >
          <span className="bg-line h-1 w-10 rounded-full" />
        </button>
        <div className="flex min-h-[44px] items-center justify-between gap-2">
          <span className="text-muted text-[11px] font-medium uppercase tracking-[0.16em]">
            Field notes
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={onToggleBookmark}
              aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark concept'}
              className="text-muted hover:text-ink flex h-11 w-11 items-center justify-center rounded-lg transition-colors"
            >
              <Bookmark
                className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
                style={bookmarked ? { color: accent } : undefined}
              />
            </button>
            <button
              type="button"
              onClick={onTogglePaper}
              aria-label="Toggle paper mode"
              className="text-muted hover:text-ink flex h-11 w-11 items-center justify-center rounded-lg transition-colors"
            >
              {paperMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Collapse field notes"
              className="text-muted hover:text-ink flex h-11 w-11 items-center justify-center rounded-lg transition-colors md:hidden"
            >
              <ChevronDown className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="valora-scroll valora-safe-bottom min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <section className="border-line bg-panel/60 mt-2 rounded-xl border p-3">
          <p className="text-muted text-[10px] font-semibold uppercase tracking-[0.16em]">Orientation</p>
          <p className="text-ink/90 mt-1.5 text-xs leading-relaxed">
            {isEntry
              ? 'You’re at the center of this map. Follow a branch below to bloom the next layer.'
              : `You’re following ${node.pillar}. Choose another path to keep the map growing.`}
          </p>
          <p className="text-muted mt-2 text-[11px] tabular-nums">
            {visitedCount} / {totalCount} concepts explored
          </p>
        </section>

        <div className="mt-3">
          <ReaderContent node={node} paperMode={paperMode} />
        </div>

        {recommendations.length > 0 && (
          <section className="mt-5">
            <h2 className="text-muted text-[11px] font-semibold uppercase tracking-wider">Next steps</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {recommendations.map((rec) => (
                <button
                  key={rec.nodeId}
                  type="button"
                  onClick={() => onFocus(rec.nodeId)}
                  title={rec.reason}
                  className="border-line hover:border-current flex min-h-[44px] max-w-full items-center gap-2 rounded-full border px-3 py-2 text-left transition-colors"
                >
                  <span className="text-ink min-w-0 text-xs font-medium">
                    {rec.title ?? rec.nodeId}
                  </span>
                  <ArrowUpRight className="text-muted h-3.5 w-3.5 shrink-0" aria-hidden />
                </button>
              ))}
            </div>
            <p className="text-muted mt-2 text-[10px] leading-relaxed">
              {recommendations[0].reason}
            </p>
          </section>
        )}

        <button
          type="button"
          onClick={onStudy}
          className="mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: accent }}
        >
          Study this in Deep Dive →
        </button>
      </div>
    </aside>
  );
}
