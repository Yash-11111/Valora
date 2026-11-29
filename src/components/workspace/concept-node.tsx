'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Check, CircleDot, Sparkles } from 'lucide-react';
import type { DisplayNode, Familiarity, Stream } from '@/lib/types';
import { STREAM_ACCENTS } from '@/lib/types';

export interface ConceptNodeData extends Record<string, unknown> {
  label: string;
  summary: string;
  pillar: string;
  difficulty: number;
  stream: Stream;
  kind: DisplayNode['kind'];
  topicCount?: number;
  isActive: boolean;
  isRecommended: boolean;
  badgeLabel?: string;
  recommendationReason?: string;
  familiarity: Familiarity;
  isLeaf?: boolean;
  /** Keyboard/mouse activation supplied by the graph wrapper. */
  onActivate?: () => void;
}

export type ConceptFlowNode = Node<ConceptNodeData, 'concept'>;

const HANDLE_POSITIONS = [
  { position: Position.Top, side: 'top' },
  { position: Position.Right, side: 'right' },
  { position: Position.Bottom, side: 'bottom' },
  { position: Position.Left, side: 'left' },
] as const;

export function ConceptNode({ data }: NodeProps<ConceptFlowNode>) {
  const accent = STREAM_ACCENTS[data.stream];
  const understood = data.familiarity === 'understood';
  const visited = data.familiarity === 'explored' || understood;
  const isCluster = data.kind === 'cluster';
  const isStream = data.kind === 'stream';
  const badgeLabel = data.badgeLabel ?? 'Recommended';
  const nodeRef = useRef<HTMLDivElement>(null);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [tooltipPosition, setTooltipPosition] = useState({ top: 0, left: 0 });

  const placeTooltip = useCallback(() => {
    const rect = nodeRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 230;
    const left =
      typeof window === 'undefined'
        ? rect.left
        : Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    setTooltipPosition({ top: rect.bottom + 8, left });
  }, []);

  const showTooltip = useCallback(() => {
    placeTooltip();
    setTooltipOpen(true);
  }, [placeTooltip]);

  const hideTooltip = useCallback(() => setTooltipOpen(false), []);

  useEffect(() => hideTooltip, [data.recommendationReason, hideTooltip]);

  const ariaLabel = [
    data.label,
    isStream ? 'stream root' : isCluster ? 'thematic doorway' : 'concept',
    data.pillar,
    understood ? 'understood' : visited ? 'explored' : 'unseen',
    data.isRecommended ? badgeLabel : null,
    data.isActive ? 'currently active' : null,
    'Press Enter or Space to open',
  ]
    .filter(Boolean)
    .join(', ');

  const tooltip =
    data.isRecommended && data.recommendationReason && tooltipOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            role="tooltip"
            className="valora-tooltip-portal valora-glass text-ink rounded-lg px-2.5 py-2 text-[11px] leading-snug shadow-xl shadow-black/40"
            style={{ top: tooltipPosition.top, left: tooltipPosition.left }}
          >
            {data.recommendationReason}
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      ref={nodeRef}
      className={`valora-glass group relative w-[220px] max-w-[230px] rounded-xl px-3 py-2.5 transition-all ${
        data.isActive ? 'ring-2 ring-offset-2 ring-offset-canvas' : ''
      } ${data.isRecommended ? 'valora-recommended-glow' : ''}`}
      style={
        {
          borderColor: data.isActive ? accent : undefined,
          '--tw-ring-color': data.isActive ? accent : 'transparent',
          '--node-accent': accent,
        } as React.CSSProperties
      }
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocusCapture={showTooltip}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) {
          hideTooltip();
        }
      }}
    >
      {HANDLE_POSITIONS.map(({ position, side }) => (
        <span key={side}>
          <Handle id={`target-${side}`} type="target" position={position} />
          <Handle id={`source-${side}`} type="source" position={position} />
        </span>
      ))}

      <button
        type="button"
        aria-label={ariaLabel}
        aria-current={data.isActive ? 'true' : undefined}
        onClick={() => data.onActivate?.()}
        className="valora-node-button block w-full rounded-lg text-left"
      >
        <span className="flex items-start gap-2">
          <span
            className="mt-1 h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: accent, opacity: understood ? 0.4 : 1 }}
            aria-hidden
          />
          <span className="min-w-0 flex-1">
            <span className="text-ink line-clamp-2 max-w-[230px] block break-words text-[13px] font-semibold leading-snug">
              {data.label}
            </span>
            {isCluster || isStream ? (
              <span className="text-muted mt-1 line-clamp-1 block text-[10px] leading-snug">
                {data.summary}
              </span>
            ) : (
              <span className="text-muted mt-1 block truncate text-[10px]">{data.pillar}</span>
            )}
          </span>
          {!isCluster && !isStream && understood ? (
            <CircleDot className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Understood" />
          ) : !isCluster && !isStream && visited ? (
            <Check className="text-muted h-3.5 w-3.5 shrink-0" aria-label="Visited" />
          ) : null}
        </span>
      </button>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {isCluster && typeof data.topicCount === 'number' && (
          <span
            className="text-muted rounded-full border px-2 py-0.5 text-[10px] font-medium tabular-nums"
            style={{ borderColor: `${accent}66`, backgroundColor: `${accent}0f` }}
          >
            {data.topicCount} {data.topicCount === 1 ? 'topic' : 'topics'}
          </span>
        )}
        {isStream && (
          <span className="text-muted text-[9px] font-semibold uppercase tracking-[0.16em]">
            Stream root
          </span>
        )}
        {data.isRecommended && (
          <button
            type="button"
            title={data.recommendationReason}
            aria-label={
              data.recommendationReason ? `${badgeLabel}: ${data.recommendationReason}` : badgeLabel
            }
            onFocus={showTooltip}
            onBlur={hideTooltip}
            onClick={(event) => {
              event.stopPropagation();
              showTooltip();
            }}
            className="valora-node-badge relative inline-flex min-h-[22px] items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
          >
            {badgeLabel === 'Top Pick' && <Sparkles className="h-3 w-3" aria-hidden />}
            {badgeLabel}
          </button>
        )}
        {data.isActive && data.isLeaf && !isCluster && !isStream && (
          <span className="text-muted rounded-full border px-2 py-0.5 text-[10px] font-medium">
            Core Concept
          </span>
        )}
      </div>

      {tooltip}
    </div>
  );
}
