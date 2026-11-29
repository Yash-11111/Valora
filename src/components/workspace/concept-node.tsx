'use client';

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

  return (
    <div
      className={`valora-glass group relative w-[220px] max-w-[230px] rounded-xl px-3 py-2.5 transition-all ${
        data.isActive ? 'ring-2 ring-offset-2 ring-offset-canvas' : ''
      } ${data.isRecommended ? 'valora-recommended-glow' : ''}`}
      style={
        {
          borderColor: data.isActive ? accent : undefined,
          '--tw-ring-color': data.isActive ? accent : 'transparent',
        } as React.CSSProperties
      }
    >
      {HANDLE_POSITIONS.map(({ position, side }) => (
        <span key={side}>
          <Handle id={`target-${side}`} type="target" position={position} />
          <Handle id={`source-${side}`} type="source" position={position} />
        </span>
      ))}

      <div className="flex items-start gap-2">
        <span
          className="mt-1 h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: accent, opacity: understood ? 0.4 : 1 }}
        />
        <div className="min-w-0 flex-1">
          <p className="text-ink line-clamp-2 max-w-[230px] break-words text-[13px] font-semibold leading-snug">
            {data.label}
          </p>
          {isCluster || isStream ? (
            <p className="text-muted mt-1 line-clamp-1 text-[10px] leading-snug">
              {data.summary}
            </p>
          ) : (
            <p className="text-muted mt-1 truncate text-[10px]">{data.pillar}</p>
          )}
        </div>
        {!isCluster && !isStream && understood ? (
          <CircleDot className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Understood" />
        ) : !isCluster && !isStream && visited ? (
          <Check className="text-muted h-3.5 w-3.5 shrink-0" aria-label="Visited" />
        ) : null}
      </div>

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
          <span
            title={data.recommendationReason}
            aria-label={
              data.recommendationReason ? `${badgeLabel}: ${data.recommendationReason}` : badgeLabel
            }
            className="inline-flex min-h-[22px] items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
          >
            {badgeLabel === 'Top Pick' && <Sparkles className="h-3 w-3" aria-hidden />}
            {badgeLabel}
          </span>
        )}
        {data.isActive && data.isLeaf && !isCluster && !isStream && (
          <span className="text-muted rounded-full border px-2 py-0.5 text-[10px] font-medium">
            Core Concept
          </span>
        )}
      </div>

      {data.isRecommended && data.recommendationReason && (
        <span
          className={`valora-glass pointer-events-none absolute left-0 top-full z-50 mt-2 w-[230px] rounded-lg px-2.5 py-2 text-[11px] leading-snug shadow-xl shadow-black/40 transition-opacity ${
            data.isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          {data.recommendationReason}
        </span>
      )}
    </div>
  );
}
