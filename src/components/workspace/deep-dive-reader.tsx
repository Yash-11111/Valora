'use client';

import { useState } from 'react';
import { ArrowRight, Bookmark, Check, Moon, Sun } from 'lucide-react';
import {
  STREAM_ACCENTS,
  type Recommendation,
  type Stream,
  type ValoraNode,
} from '@/lib/types';
import { ReaderContent } from './reader-content';

interface Props {
  node: ValoraNode;
  stream: Stream;
  recommendations: Array<Recommendation & { title?: string }>;
  visitedCount: number;
  totalCount: number;
  paperMode: boolean;
  bookmarked: boolean;
  onTogglePaper: () => void;
  onToggleBookmark: () => void;
  onFocus: (nodeId: string) => void;
  onMarkUnderstood: () => string | null;
}

export function DeepDiveReader({
  node,
  stream,
  recommendations,
  visitedCount,
  totalCount,
  paperMode,
  bookmarked,
  onTogglePaper,
  onToggleBookmark,
  onFocus,
  onMarkUnderstood,
}: Props) {
  const accent = STREAM_ACCENTS[stream];
  const percent = totalCount > 0 ? Math.round((visitedCount / totalCount) * 100) : 0;
  const [completed, setCompleted] = useState(false);

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col">
      <div className="border-line shrink-0 border-b px-4 py-3 sm:px-6 sm:py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-muted text-[10px] font-medium uppercase tracking-[0.16em] sm:text-[11px]">
              Curriculum progress
            </p>
            <p className="mt-1 truncate text-xs font-medium tabular-nums sm:text-sm">
              <span className="text-ink font-semibold">{visitedCount}</span> / {totalCount} concepts explored
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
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
          </div>
        </div>
        <div className="bg-line mt-3 h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${percent}%`, backgroundColor: accent }}
          />
        </div>
      </div>

      <div className="valora-scroll min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        <ReaderContent node={node} paperMode={paperMode} />

        {recommendations.length > 0 && (
          <section className="mt-5 sm:mt-6">
            <h2 className="text-muted text-[11px] font-semibold uppercase tracking-wider">
              Suggested next
            </h2>
            <div className="mt-2 space-y-2">
              {recommendations.map((rec) => (
                <button
                  key={rec.nodeId}
                  type="button"
                  onClick={() => onFocus(rec.nodeId)}
                  title={rec.reason}
                  className="border-line hover:border-current flex min-h-[44px] w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors"
                >
                  <span className="min-w-0">
                    <span className="text-ink block text-sm font-medium">
                      {rec.title ?? rec.nodeId}
                    </span>
                    <span className="text-muted mt-0.5 block text-[11px] leading-snug">
                      {rec.reason}
                    </span>
                  </span>
                  <ArrowRight className="text-muted h-4 w-4 shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="h-4" />
      </div>

      <div className="border-line bg-panel/95 valora-safe-bottom shrink-0 border-t px-4 pt-3 backdrop-blur sm:px-6">
        {completed ? (
          <div
            role="status"
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-semibold"
            style={{ borderColor: accent, color: accent }}
          >
            <Check className="h-4 w-4" aria-hidden />
            You’ve reached the end of this path
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setCompleted(onMarkUnderstood() === null)}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: accent }}
          >
            Mark Understood & Next <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>
    </div>
  );
}
