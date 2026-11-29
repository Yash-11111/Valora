'use client';

import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, ChevronDown, ChevronUp, Moon, Sparkles, Sun } from 'lucide-react';
import {
  STREAM_ACCENTS,
  type DisplayNode,
  type Recommendation,
  type Stream,
  type ValoraNode,
} from '@/lib/types';
import { ReaderContent } from './reader-content';

interface Props {
  center: DisplayNode;
  topic: ValoraNode | null;
  level: 0 | 1 | 2;
  childNodes: DisplayNode[];
  topPickId?: string;
  isLeaf: boolean;
  stream: Stream;
  recommendations: Array<Recommendation & { title?: string }>;
  visitedCount: number;
  totalCount: number;
  paperMode: boolean;
  bookmarked: boolean;
  onTogglePaper: () => void;
  onToggleBookmark: () => void;
  onFocus: (nodeId: string) => void;
  onStudy: () => void;
}

const PANEL_ID = 'valora-explore-field-notes';

export function ExploreReader({
  center,
  topic,
  level,
  childNodes,
  topPickId,
  isLeaf,
  stream,
  recommendations,
  visitedCount,
  totalCount,
  paperMode,
  bookmarked,
  onTogglePaper,
  onToggleBookmark,
  onFocus,
  onStudy,
}: Props) {
  const accent = STREAM_ACCENTS[stream];
  const [expanded, setExpanded] = useState(true);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const collapseButtonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const previousExpanded = useRef(expanded);

  // Keep keyboard focus alive when the sheet collapses/expands. The collapse
  // handle is mobile-only, so the panel itself takes focus on desktop.
  useEffect(() => {
    if (previousExpanded.current === expanded) return;
    previousExpanded.current = expanded;
    const toggle = expanded ? collapseButtonRef.current : expandButtonRef.current;
    const target = toggle && toggle.getClientRects().length > 0 ? toggle : panelRef.current;
    target?.focus();
  }, [expanded]);

  const muted = paperMode ? 'text-paper-muted' : 'text-muted';
  const ink = paperMode ? 'text-paper-ink' : 'text-ink';

  const orientation =
    level === 0
      ? 'Choose a themed doorway to bloom this stream into a clean map of ideas.'
      : level === 1
        ? `You’re inside ${center.title}. Pick an entry point to center it and grow the next layer.`
        : isLeaf
          ? 'This is a core concept with no further branches in this cluster.'
          : `You’re following ${center.pillar}. Choose a connected branch to keep drilling down.`;

  if (!expanded) {
    return (
      <button
        ref={expandButtonRef}
        type="button"
        onClick={() => setExpanded(true)}
        aria-expanded={false}
        aria-controls={PANEL_ID}
        className={`valora-focus-ring ${paperMode ? 'valora-paper bg-paper text-paper-ink' : 'valora-glass'} valora-safe-bottom absolute inset-x-0 bottom-0 z-20 flex min-h-[64px] w-full items-center justify-center gap-2 rounded-t-3xl border-b-0 text-sm font-medium shadow-2xl shadow-black/50 md:hidden`}
      >
        <ChevronUp className={muted} aria-hidden />
        Field notes
      </button>
    );
  }

  return (
    <aside
      ref={panelRef}
      id={PANEL_ID}
      aria-label="Explore field notes"
      tabIndex={-1}
      className={`valora-focus-ring ${
        paperMode
          ? 'valora-paper bg-paper text-paper-ink'
          : 'valora-glass text-ink'
      } absolute inset-x-0 bottom-0 z-20 flex max-h-[72%] flex-col overflow-hidden rounded-t-3xl border-b-0 shadow-2xl shadow-black/50 md:inset-x-auto md:bottom-4 md:right-4 md:top-4 md:max-h-none md:w-[420px] md:rounded-3xl md:border-b`}
    >
      <div className="shrink-0 px-4 pt-3 md:px-4 md:pt-3">
        <button
          ref={collapseButtonRef}
          type="button"
          onClick={() => setExpanded(false)}
          aria-expanded
          aria-controls={PANEL_ID}
          aria-label="Collapse field notes"
          className="valora-focus-ring mx-auto mb-2 flex min-h-[44px] w-12 items-center justify-center rounded-full md:hidden"
        >
          <span className={`bg-line h-1 w-10 rounded-full`} aria-hidden />
        </button>
        <div className="flex min-h-[44px] items-center justify-between gap-2">
          <span className={`${muted} text-[11px] font-medium uppercase tracking-[0.16em]`}>
            Field notes
          </span>
          <div className="flex items-center gap-1">
            {topic && (
              <button
                type="button"
                onClick={onToggleBookmark}
                aria-label={bookmarked ? 'Remove bookmark' : 'Bookmark concept'}
                className={`valora-focus-ring ${muted} hover:text-current flex h-11 w-11 items-center justify-center rounded-lg transition-colors`}
              >
                <Bookmark
                  className={`h-4 w-4 ${bookmarked ? 'fill-current' : ''}`}
                  style={bookmarked ? { color: accent } : undefined}
                />
              </button>
            )}
            <button
              type="button"
              onClick={onTogglePaper}
              aria-label="Toggle paper mode"
              className={`valora-focus-ring ${muted} hover:text-current flex h-11 w-11 items-center justify-center rounded-lg transition-colors`}
            >
              {paperMode ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-expanded
              aria-controls={PANEL_ID}
              aria-label="Collapse field notes"
              className={`valora-focus-ring ${muted} hover:text-current flex h-11 w-11 items-center justify-center rounded-lg transition-colors md:hidden`}
            >
              <ChevronDown className="h-4 w-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <div className="valora-scroll valora-safe-bottom min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <section className={`border-line bg-panel/60 mt-2 rounded-xl border p-3 ${paperMode ? 'border-black/15 bg-black/[0.03]' : ''}`}>
          <div className="flex flex-wrap items-center gap-2">
            <p className={`${muted} text-[10px] font-semibold uppercase tracking-[0.16em]`}>
              {level === 0 ? 'Stream overview' : level === 1 ? 'Thematic doorway' : 'Subtopic'}
            </p>
            {isLeaf && (
              <span
                className="rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
                style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
              >
                Core Concept
              </span>
            )}
          </div>
          <h2 className={`${ink} mt-1.5 text-base font-semibold leading-snug`}>{center.title}</h2>
          <p className={`${muted} mt-1 text-xs leading-relaxed`}>{center.summary}</p>
          {center.kind === 'cluster' && typeof center.topicCount === 'number' && (
            <p className={`${muted} mt-2 text-[11px] tabular-nums`}>
              {center.topicCount} topics in this doorway
            </p>
          )}
          <p className={`${ink} mt-2 text-xs leading-relaxed opacity-90`}>{orientation}</p>
          <p className={`${muted} mt-2 text-[11px] tabular-nums`}>
            {visitedCount} / {totalCount} concepts explored
          </p>
        </section>

        {topic && (
          <div className="mt-3">
            <ReaderContent node={topic} paperMode={paperMode} headingLevel={3} />
          </div>
        )}

        {childNodes.length > 0 && (
          <section className="mt-5">
            <h3 className={`${muted} text-[11px] font-semibold uppercase tracking-wider`}>
              {level === 0 ? 'Doorways' : level === 1 ? 'Entry points' : 'Next branches'}
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {childNodes.map((child) => (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => onFocus(child.id)}
                  className={`valora-focus-ring border-line hover:border-current flex min-h-[44px] max-w-full items-center gap-2 rounded-full border px-3 py-2 text-left transition-colors ${ink}`}
                >
                  <span className="min-w-0 text-xs font-medium">{child.title}</span>
                  {child.id === topPickId && (
                    <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Top Pick" />
                  )}
                  <ArrowUpRight className={`${muted} h-3.5 w-3.5 shrink-0`} aria-hidden />
                </button>
              ))}
            </div>
          </section>
        )}

        {topic && recommendations.length > 0 && level === 2 && (
          <section className="mt-5">
            <h3 className={`${muted} text-[11px] font-semibold uppercase tracking-wider`}>
              Related ideas
            </h3>
            <div className="mt-2 flex flex-wrap gap-2">
              {recommendations.map((rec) => (
                <button
                  key={rec.nodeId}
                  type="button"
                  onClick={() => onFocus(rec.nodeId)}
                  title={rec.reason}
                  className={`valora-focus-ring border-line hover:border-current flex min-h-[44px] max-w-full items-center gap-2 rounded-full border px-3 py-2 text-left transition-colors ${ink}`}
                >
                  <span className="min-w-0 text-xs font-medium">
                    {rec.title ?? rec.nodeId}
                  </span>
                  <ArrowUpRight className={`${muted} h-3.5 w-3.5 shrink-0`} aria-hidden />
                </button>
              ))}
            </div>
          </section>
        )}

        {topic && (
          <button
            type="button"
            onClick={onStudy}
            className="valora-focus-ring mt-4 flex min-h-[44px] w-full items-center justify-center rounded-xl px-4 py-2.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: accent }}
          >
            {isLeaf ? 'Open Core Concept in Deep Dive →' : 'Study this in Deep Dive →'}
          </button>
        )}
      </div>
    </aside>
  );
}
