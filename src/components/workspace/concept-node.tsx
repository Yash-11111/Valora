'use client';

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Check, CircleDot } from 'lucide-react';
import type { Familiarity, Stream } from '@/lib/types';
import { STREAM_ACCENTS } from '@/lib/types';

export interface ConceptNodeData extends Record<string, unknown> {
  label: string;
  pillar: string;
  difficulty: number;
  stream: Stream;
  isActive: boolean;
  isRecommended: boolean;
  recommendationReason?: string;
  familiarity: Familiarity;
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
          <p className="text-muted mt-1 truncate text-[10px]">{data.pillar}</p>
        </div>
        {understood ? (
          <CircleDot className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Understood" />
        ) : visited ? (
          <Check className="text-muted h-3.5 w-3.5 shrink-0" aria-label="Visited" />
        ) : null}
      </div>

      {data.isRecommended && (
        <div className="relative mt-2">
          <span
            title={data.recommendationReason}
            aria-label={data.recommendationReason ? `Recommended: ${data.recommendationReason}` : 'Recommended'}
            className="inline-flex min-h-[22px] items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide"
            style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
          >
            Recommended
          </span>
          {data.recommendationReason && (
            <span
              className={`valora-glass pointer-events-none absolute left-0 top-full z-50 mt-2 w-[230px] rounded-lg px-2.5 py-2 text-[11px] leading-snug shadow-xl shadow-black/40 transition-opacity ${
                data.isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
              }`}
            >
              {data.recommendationReason}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
