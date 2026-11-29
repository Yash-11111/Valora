'use client';

import { ArrowRight, Bookmark, Moon, Sun } from 'lucide-react';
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
  recommendations: Recommendation[];
  visitedCount: number;
  totalCount: number;
  paperMode: boolean;
  bookmarked: boolean;
  onTogglePaper: () => void;
  onToggleBookmark: () => void;
  onFocus: (nodeId: string) => void;
  onMarkUnderstood: () => void;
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

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col">
      <div className="border-line shrink-0 border-b px-6 py-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-muted text-[11px] font-medium uppercase tracking-[0.16em]">Curriculum progress</p>
            <p className="mt-1 text-sm font-medium">
              {visitedCount} of {totalCount} concepts explored
            </p>
          </div>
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
        <div className="bg-line mt-3 h-1.5 w-full overflow-hidden rounded-full">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{ width: `${percent}%`, backgroundColor: accent }}
          />
        </div>
      </div>

      <div className="valora-scroll min-h-0 flex-1 overflow-y-auto px-6 py-5">
        <ReaderContent node={node} paperMode={paperMode} />

        {recommendations.length > 0 && (
          <section className="mt-6">
            <h2 className="text-muted text-[11px] font-semibold uppercase tracking-wider">Suggested next</h2>
            <div className="mt-2 space-y-2">
              {recommendations.map((rec) => (
                <button
                  key={rec.nodeId}
                  type="button"
                  onClick={() => onFocus(rec.nodeId)}
                  className="border-line hover:border-current flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition-colors"
                >
                  <span className="min-w-0">
                    <span className="text-ink block truncate text-sm font-medium">
                      {rec.nodeId.split(':')[1]?.replace(/-/g, ' ') ?? rec.nodeId}
                    </span>
                    <span className="text-muted block truncate text-[11px]">{rec.reason}</span>
                  </span>
                  <ArrowRight className="text-muted h-4 w-4 shrink-0" aria-hidden />
                </button>
              ))}
            </div>
          </section>
        )}
        <div className="h-24" />
      </div>

      <div className="border-line bg-panel/95 absolute bottom-0 left-0 right-0 border-t px-6 py-4 backdrop-blur">
        <button
          type="button"
          onClick={onMarkUnderstood}
          className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ backgroundColor: accent }}
        >
          Mark Understood & Next <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
