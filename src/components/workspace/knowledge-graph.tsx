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
  type Familiarity,
  type Mode,
  type Stream,
  type ValoraEdge,
  type ValoraNode,
} from '@/lib/types';
import { ConceptNode, type ConceptFlowNode } from './concept-node';

const nodeTypes = { concept: ConceptNode };

interface Props {
  stream: Stream;
  mode: Mode;
  nodes: ValoraNode[];
  edges: ValoraEdge[];
  layout: LayoutResult;
  activeNodeId: string | null;
  recommendedIds: string[];
  familiarity: Record<string, Familiarity>;
  onNodeClick: (nodeId: string) => void;
}

interface CanvasProps extends Props {}

function FlowCanvas({
  nodes,
  edges,
  layout,
  activeNodeId,
  recommendedIds,
  familiarity,
  onNodeClick,
}: CanvasProps) {
  const { fitView, setCenter } = useReactFlow<ConceptFlowNode, Edge>();

  const flowNodes = useMemo<ConceptFlowNode[]>(() => {
    const positions = new Map(layout.nodes.map((item) => [item.id, item]));
    return nodes.map((node) => {
      const position = positions.get(node.id);
      const status: Familiarity = node.id === activeNodeId ? 'explored' : (familiarity[node.id] ?? 'unseen');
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
          familiarity: status,
        },
      };
    });
  }, [nodes, layout, activeNodeId, recommendedIds, familiarity]);

  const flowEdges = useMemo<Edge[]>(() => {
    const allowed = new Set(nodes.map((node) => node.id));
    return edges
      .filter((edge) => allowed.has(edge.source) && allowed.has(edge.target))
      .map((edge) => ({
        id: edge.id,
        source: edge.source,
        target: edge.target,
        animated: edge.kind === 'prerequisite_of',
        style: { stroke: EDGE_COLORS[edge.kind], strokeWidth: 1.6 },
        markerEnd: { type: MarkerType.ArrowClosed, color: EDGE_COLORS[edge.kind] },
      }));
  }, [edges, nodes]);

  const layoutKey = useMemo(
    () =>
      `${nodes.length}:${activeNodeId ?? ''}:${layout.nodes.map((item) => `${item.id}@${item.x},${item.y}`).join('|')}`,
    [nodes.length, activeNodeId, layout.nodes],
  );

  useEffect(() => {
    if (flowNodes.length === 0) return;
    const timer = setTimeout(() => {
      if (activeNodeId) {
        const node = flowNodes.find((item) => item.id === activeNodeId);
        if (node) void setCenter(node.position.x + 100, node.position.y + 32, { zoom: 1.05, duration: 420 });
      } else {
        void fitView({ padding: 0.2, duration: 420 });
      }
    }, 60);
    return () => clearTimeout(timer);
  }, [layoutKey, activeNodeId, flowNodes, fitView, setCenter]);

  const handleNodeClick = useCallback(
    (_: React.MouseEvent, node: Node) => onNodeClick(node.id),
    [onNodeClick],
  );

  return (
    <div className="h-full w-full">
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
        <Controls showInteractive={false} position="bottom-left" />
      </ReactFlow>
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
