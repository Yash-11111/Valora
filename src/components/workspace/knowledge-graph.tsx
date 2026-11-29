'use client';

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ChevronRight } from 'lucide-react';

import type { LayoutResult } from '@/lib/engine/layout';
import type { ExploreCrumb } from '@/lib/engine/explore-tree';
import {
  EDGE_COLORS,
  EDGE_LABELS,
  EDGE_LEGEND,
  type DisplayEdge,
  type DisplayNode,
  type Familiarity,
  type Mode,
  type Stream,
} from '@/lib/types';
import { ConceptNode, type ConceptFlowNode } from './concept-node';

const nodeTypes = { concept: ConceptNode };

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

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener?.('change', update);
    return () => query.removeEventListener?.('change', update);
  }, []);

  return reduced;
}

interface Props {
  stream: Stream;
  mode: Mode;
  nodes: DisplayNode[];
  edges: DisplayEdge[];
  layout: LayoutResult;
  activeNodeId: string | null;
  recommendedIds: string[];
  recommendationReasons?: Record<string, string>;
  familiarity: Record<string, Familiarity>;
  breadcrumbs?: ExploreCrumb[];
  topPickId?: string;
  onNodeClick: (nodeId: string) => void;
  onBreadcrumbClick?: (nodeId: string) => void;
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
  breadcrumbs = [],
  topPickId,
  onNodeClick,
  onBreadcrumbClick,
}: Props) {
  const { fitView } = useReactFlow<ConceptFlowNode, Edge>();
  const reducedMotion = usePrefersReducedMotion();
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelFitView = useCallback(() => {
    if (fitTimerRef.current === null) return;
    clearTimeout(fitTimerRef.current);
    fitTimerRef.current = null;
  }, []);

  const flowNodes = useMemo<ConceptFlowNode[]>(() => {
    const positions = new Map(layout.nodes.map((item) => [item.id, item]));
    return nodes.map((node) => {
      const position = positions.get(node.id);
      const status: Familiarity = familiarity[node.id] ?? 'unseen';
      return {
        id: node.id,
        type: 'concept' as const,
        position: { x: position?.x ?? 0, y: position?.y ?? 0 },
        focusable: false,
        data: {
          label: node.title,
          summary: node.summary,
          pillar: node.pillar,
          difficulty: node.difficulty,
          stream: node.stream,
          kind: node.kind,
          topicCount: node.topicCount,
          isActive: node.id === activeNodeId,
          isRecommended: recommendedIds.includes(node.id),
          badgeLabel: node.id === topPickId ? 'Top Pick' : 'Recommended',
          recommendationReason: recommendationReasons?.[node.id],
          familiarity: status,
          onActivate: () => onNodeClick(node.id),
        },
      };
    });
  }, [
    nodes,
    layout,
    activeNodeId,
    recommendedIds,
    recommendationReasons,
    familiarity,
    topPickId,
    onNodeClick,
  ]);

  // Edge identity/styles are built once per graph state. Hover and focus only
  // toggle data attributes on the rendered <g> elements via CSS.
  const flowEdges = useMemo<Edge[]>(() => {
    const positions = new Map(layout.nodes.map((item) => [item.id, item]));
    return edges.flatMap((edge): Edge[] => {
      const source = positions.get(edge.source);
      const target = positions.get(edge.target);
      if (!source || !target) return [];

      const sourceSide = sideForDelta(target.x - source.x, target.y - source.y);
      const isSecondary = edge.role === 'secondary';
      const color = EDGE_COLORS[edge.kind];
      const activeEdge = edge.role === 'spoke' || (mode === 'deep-dive' && edge.role === 'primary');
      const domAttributes = {
        'data-source': edge.source,
        'data-target': edge.target,
        'data-role': edge.role,
      };

      if (isSecondary && !activeEdge) {
        return [
          {
            id: edge.id,
            source: edge.source,
            target: edge.target,
            sourceHandle: `source-${sourceSide}`,
            targetHandle: `target-${oppositeSide(sourceSide)}`,
            type: 'straight',
            className: 'valora-edge valora-edge--hidden',
            style: { stroke: color, strokeWidth: 1 },
            selectable: false,
            focusable: false,
            zIndex: 0,
            domAttributes: domAttributes as unknown as Edge['domAttributes'],
          },
        ];
      }

      return [
        {
          id: edge.id,
          source: edge.source,
          target: edge.target,
          sourceHandle: `source-${sourceSide}`,
          targetHandle: `target-${oppositeSide(sourceSide)}`,
          type: mode === 'explore' ? 'straight' : 'smoothstep',
          className: 'valora-edge',
          animated: mode === 'deep-dive' && edge.kind === 'prerequisite_of',
          focusable: false,
          style: {
            stroke: color,
            strokeWidth: activeEdge ? (isSecondary ? 1.2 : 1.8) : 1.1,
            opacity: activeEdge ? 0.9 : 0.42,
          },
          markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
          label: mode === 'deep-dive' && activeEdge ? EDGE_LABELS[edge.kind] : undefined,
          labelStyle: activeEdge
            ? { fill: color, fontSize: 9, fontWeight: 700, letterSpacing: '0.02em' }
            : undefined,
          labelBgStyle: activeEdge
            ? { fill: '#13161f', fillOpacity: 0.96, stroke: color, strokeWidth: 0.8 }
            : undefined,
          labelBgPadding: activeEdge ? ([7, 3] as [number, number]) : undefined,
          labelBgBorderRadius: activeEdge ? 999 : undefined,
          zIndex: activeEdge ? 2 : 1,
          domAttributes: domAttributes as unknown as Edge['domAttributes'],
        },
      ];
    });
  }, [edges, layout, mode]);

  const setEdgeFlag = useCallback((edgeId: string, flag: 'data-related' | 'data-focused', on: boolean) => {
    const element = Array.from(
      containerRef.current?.querySelectorAll<SVGGElement>('.react-flow__edge') ?? [],
    ).find((candidate) => candidate.getAttribute('data-id') === edgeId);
    if (!element) return;
    if (on) element.setAttribute(flag, 'true');
    else element.removeAttribute(flag);
  }, []);

  const clearEdgeFlags = useCallback((flag: 'data-related' | 'data-focused') => {
    containerRef.current
      ?.querySelectorAll<SVGGElement>(`.react-flow__edge[${flag}]`)
      .forEach((element) => element.removeAttribute(flag));
  }, []);

  const highlightEdgesForNode = useCallback(
    (nodeId: string | null) => {
      clearEdgeFlags('data-related');
      if (!nodeId) return;
      containerRef.current
        ?.querySelectorAll<SVGGElement>('.react-flow__edge[data-source], .react-flow__edge[data-target]')
        .forEach((element) => {
          if (
            element.getAttribute('data-source') === nodeId ||
            element.getAttribute('data-target') === nodeId
          ) {
            element.setAttribute('data-related', 'true');
          }
        });
    },
    [clearEdgeFlags],
  );

  // Re-apply after React Flow rebuilds edge DOM (layout/mode/active changes).
  useEffect(() => {
    highlightEdgesForNode(hoveredNodeId);
  }, [hoveredNodeId, flowEdges, highlightEdgesForNode]);

  const layoutKey = useMemo(
    () =>
      `${mode}:${nodes.length}:${activeNodeId ?? ''}:${layout.nodes
        .map((item) => `${item.id}@${item.x},${item.y}`)
        .join('|')}`,
    [mode, nodes.length, activeNodeId, layout.nodes],
  );

  useEffect(() => {
    cancelFitView();
    if (!activeNodeId || nodes.length === 0) return;

    fitTimerRef.current = setTimeout(() => {
      fitTimerRef.current = null;
      const container = containerRef.current;
      if (!container || container.clientWidth === 0 || container.clientHeight === 0) return;

      const desktop = window.innerWidth >= 768;
      const padding = desktop
        ? { left: 0.18, right: 0.42, top: 0.12, bottom: 0.12 }
        : { left: 0.12, right: 0.12, top: 0.12, bottom: 0.75 };
      void fitView({
        nodes: [{ id: activeNodeId }],
        padding,
        duration: reducedMotion ? 0 : 380,
        maxZoom: desktop ? 1.05 : 0.95,
      });
    }, reducedMotion ? 0 : 60);

    return cancelFitView;
  }, [layoutKey, activeNodeId, nodes.length, fitView, cancelFitView, reducedMotion]);

  const handleNodeEnter = useCallback((_: React.MouseEvent, node: Node) => {
    setHoveredNodeId(node.id);
  }, []);

  const handleNodeLeave = useCallback(() => setHoveredNodeId(null), []);

  const handleEdgeEnter = useCallback(
    (_: React.MouseEvent, edge: Edge) => {
      setEdgeFlag(edge.id, 'data-focused', true);
    },
    [setEdgeFlag],
  );

  const handleEdgeLeave = useCallback(
    (_: React.MouseEvent, edge: Edge) => setEdgeFlag(edge.id, 'data-focused', false),
    [setEdgeFlag],
  );

  const handleFocusCapture = useCallback(
    (event: React.FocusEvent<HTMLDivElement>) => {
      const nodeElement = (event.target as Element).closest('.react-flow__node');
      const nodeId = nodeElement?.getAttribute('data-id');
      if (nodeId) highlightEdgesForNode(nodeId);
    },
    [highlightEdgesForNode],
  );

  const handleBlurCapture = useCallback(
    (event: React.FocusEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget as globalThis.Node | null)) {
        setHoveredNodeId(null);
        clearEdgeFlags('data-focused');
      }
    },
    [clearEdgeFlags],
  );

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden"
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
    >
      <ReactFlow<ConceptFlowNode, Edge>
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={nodeTypes}
        onMoveStart={cancelFitView}
        onNodeMouseEnter={handleNodeEnter}
        onNodeMouseLeave={handleNodeLeave}
        onEdgeMouseEnter={handleEdgeEnter}
        onEdgeMouseLeave={handleEdgeLeave}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable
        panOnScroll
        zoomOnDoubleClick={false}
        minZoom={0.25}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
        className="h-full w-full"
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#1A1F2E" />
        <Controls showInteractive={false} position="top-left" />
      </ReactFlow>

      {mode === 'explore' && breadcrumbs.length > 0 && onBreadcrumbClick && (
        <nav
          aria-label="Explore breadcrumb"
          className="valora-glass absolute left-16 top-3 z-20 flex max-w-[calc(100%-4.5rem)] items-center gap-0.5 overflow-x-auto rounded-xl px-2 py-1.5 shadow-xl shadow-black/30 md:max-w-[calc(100%-31rem)]"
        >
          {breadcrumbs.map((crumb, index) => (
            <Fragment key={`${crumb.id}:${index}`}>
              {index > 0 && <ChevronRight className="text-muted h-3.5 w-3.5 shrink-0" aria-hidden />}
              <button
                type="button"
                onClick={() => onBreadcrumbClick(crumb.id)}
                aria-current={index === breadcrumbs.length - 1 ? 'page' : undefined}
                className={`min-h-[44px] max-w-[180px] shrink-0 truncate rounded-lg px-2 text-xs transition-colors ${
                  index === breadcrumbs.length - 1
                    ? 'text-ink font-semibold'
                    : 'text-muted hover:text-ink'
                } ${crumb.kind === 'stream' ? 'font-semibold' : ''}`}
              >
                {crumb.label}
              </button>
            </Fragment>
          ))}
        </nav>
      )}

      {mode === 'deep-dive' && (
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
