'use client';

import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Check, CircleDot, Sparkles } from 'lucide-react';
import type { Familiarity, Stream } from '@/lib/types';
import { STREAM_ACCENTS } from '@/lib/types';

export interface ConceptNodeData extends Record<string, unknown> {
  label: string;
  pillar: string;
  difficulty: number;
  stream: Stream;
  isActive: boolean;
  isRecommended: boolean;
  familiarity: Familiarity;
}

export type ConceptFlowNode = Node<ConceptNodeData, 'concept'>;

export function ConceptNode({ data }: NodeProps<ConceptFlowNode>) {
  const accent = STREAM_ACCENTS[data.stream];
  const understood = data.familiarity === 'understood';
  const visited = data.familiarity === 'explored' || understood;

  return (
    <div
      className={`valora-glass relative w-[200px] rounded-xl px-3 py-2.5 transition-all ${
        data.isActive ? 'ring-2 ring-offset-2 ring-offset-canvas' : ''
      } ${data.isRecommended ? 'valora-recommended-glow' : ''}`}
      style={
        {
          borderColor: data.isActive ? accent : undefined,
          '--tw-ring-color': data.isActive ? accent : 'transparent',
        } as React.CSSProperties
      }
    >
      <Handle type="target" position={Position.Left} />
      <Handle type="source" position={Position.Right} />

      <div className="flex items-start gap-2">
        <span
          className="mt-1 h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: accent, opacity: understood ? 0.4 : 1 }}
        />
        <div className="min-w-0 flex-1">
          <p className="text-ink truncate text-[13px] font-semibold leading-tight">{data.label}</p>
          <p className="text-muted mt-1 truncate text-[10px]">{data.pillar}</p>
        </div>
        {understood ? (
          <CircleDot className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Understood" />
        ) : visited ? (
          <Check className="text-muted h-3.5 w-3.5 shrink-0" aria-label="Visited" />
        ) : data.isRecommended ? (
          <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: accent }} aria-label="Recommended" />
        ) : null}
      </div>
    </div>
  );
}
