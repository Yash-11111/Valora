'use client';

import { useCallback, useEffect, useMemo } from 'react';
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import type { LayoutResult } from '@/lib/engine/layout';
import {
  EDGE_COLORS,
  EDGE_LABELS,
  EDGE_LEGEND,
  type Familiarity,
  type Mode,
  type Stream,
  type ValoraEdge,
  type ValoraNode,
} from '@/lib/types';
import { ConceptNode, type ConceptFlowNode } from './concept-node';

const nodeTypes = { concept: ConceptNode };
const NODE_CENTER_X = 110;
const NODE_CENTER_Y = 36;

type Side = 'top' | 'right' | 'bottom' | 'left';

function sideForDelta(dx: number, dy: number): Side {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
}

const OPPOSITE_SIDE: Record<Side, Side> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

function oppositeSide(side: Side): Side {
  return OPPOSITE_SIDE[side];
}

interface Props {
  stream: Stream;
  mode: Mode;
  nodes: ValoraNode[];
  edges: ValoraEdge[];
  layout: LayoutResult;
  activeNodeId: string | null;
  recommendedIds: string[];
  recommendationReasons?: Record<string, string>;
  familiarity: Record<string, Familiarity>;
  onNodeClick: (nodeId: string) => void;
}

function FlowCanvas({
  mode,
  nodes,
  edges,
  layout,
  activeNodeId,
  recommendedIds,
  recommendationReasons,
  familiarity,
  onNodeClick,
}: Props) {
  const { fitView, setCenter } = useReactFlow<ConceptFlowNode, Edge>();

  const flowNodes = useMemo<ConceptFlowNode[]>(() => {
    const positions = new Map(layout.nodes.map((item) => [item.id, item]));
    return nodes.map((node) => {
      const position = positions.get(node.id);
      const status: Familiarity = familiarity[node.id] ?? 'unseen';
      return {
        id: node.id,
        type: 'concept' as const,
        position: { x: position?.x ?? 0, y: position?.y ?? 0 },
        data: {
          label: node.title,
          pillar: node.pillar,
          difficulty: node.difficulty,
          stream: node.stream,
          isActive: node.id === activeNodeId,
          isRecommended: recommendedIds.includes(node.id),
          recommendationReason: recommendationReasons?.[node.id],
          familiarity: status,
        },
      };
    });
  }, [nodes, layout, activeNodeId, recommendedIds, recommendationReasons, familiarity]);

  const flowEdges = useMemo<Edge[]>(() => {
    const positions = new Map(layout.nodes.map((item) => [item.id, item]));
    return edges.flatMap((edge) => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return [];

      const sourceSide = sideForDelta(target.x - source.x, target.y - source.y);
      const activeEdge = mode === 'explore' && (edge.source === activeNodeId || edge.target === activeNodeId);
      const color = EDGE_COLORS[edge.kind];

      return [
        {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: `source-${sourceSide}`,
          targetHandle: `target-${oppositeSide(sourceSide)}`,
          type: mode === 'explore' ? 'straight' : 'smoothstep',
          animated: mode === 'deep-dive' && edge.kind === 'prerequisite_of',
          style: { stroke: color, strokeWidth: activeEdge ? 2.2 : 1.4, opacity: activeEdge ? 1 : 0.65 },
          markerEnd: { type: MarkerType.ArrowClosed, color },
          label: activeEdge ? EDGE_LABELS[edge.kind] : undefined,
          labelStyle: activeEdge
            ? { fill: color, fontSize: 9, fontWeight: 700, letterSpacing: '0.02em' }
            : undefined,
          labelBgStyle: activeEdge
            ? { fill: '#13161f', fillOpacity: 0.96, stroke: color, strokeWidth: 0.8 }
            : undefined,
          labelBgPadding: activeEdge ? ([7, 3] as [number, number]) : undefined,
          labelBgBorderRadius: activeEdge ? 999 : undefined,
          zIndex: activeEdge ? 2 : 0,
        },
      ];
    });
  }, [edges, layout, mode, activeNodeId]);

  const layoutKey = useMemo(
    () =>
      `${mode}:${nodes.length}:${activeNodeId ?? ''}:${layout.nodes
        .map((item) => `${item.id}@${item.x},${item.y}`)
        .join('|')}`,
    [mode, nodes.length, activeNodeId, layout.nodes],
  );

  useEffect(() => {
    if (flowNodes.length === 0) return;
    const timer = setTimeout(() => {
      if (activeNodeId) {
        const node = flowNodes.find((item) => item.id === activeNodeId);
        if (!node) return;
        const mobile = window.innerWidth < 768;
        const xOffset = mobile ? 0 : 180;
        const yOffset = mobile ? 170 : 0;
        void setCenter(node.position.x + NODE_CENTER_X + xOffset, node.position.y + NODE_CENTER_Y + yOffset, {
          zoom: mobile ? 0.95 : 1.05,
          duration: 420,
        });
      } else {
        void fitView({ padding: 0.25, duration: 420 });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [layoutKey, activeNodeId, flowNodes, fitView, setCenter]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => onNodeClick(node.id),
    [onNodeClick],
  );

  return (
    <div className="relative h-full w-full overflow-hidden">
      <ReactFlow<ConceptFlowNode, Edge>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onNodeClick={handleNodeClick}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable
        panOnScroll
        zoomOnDoubleClick={false}
        minZoom={0.25}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        className="h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#1A1F2E" />
        <Controls showInteractive={false} position="bottom-right" />
      </ReactFlow>

      {mode === 'explore' && (
        <div className="valora-glass pointer-events-none absolute bottom-3 left-3 z-10 max-w-[230px] rounded-xl px-2.5 py-2 shadow-xl shadow-black/30">
          <p className="text-muted text-[9px] font-semibold uppercase tracking-[0.14em]">Edge legend</p>
          <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 sm:flex sm:flex-wrap sm:gap-x-3">
            {EDGE_LEGEND.map(({ kind, label, color }) => (
              <span key={kind} className="flex items-center gap-1.5 whitespace-nowrap text-[10px] text-ink/80">
                <span className="h-0.5 w-3 rounded-full" style={{ backgroundColor: color }} />
                {label}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function KnowledgeGraph(props: Props) {
  return (
    <div className="valora-dot-grid h-full w-full overflow-hidden">
      <ReactFlowProvider>
        <FlowCanvas {...props} />
      </ReactFlowProvider>
    </div>
  );
}
