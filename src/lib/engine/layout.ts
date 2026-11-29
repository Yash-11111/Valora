import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
} from 'd3-force';
import type { SimulationLinkDatum, SimulationNodeDatum } from 'd3-force';
import dagre from 'dagre';
import type { Mode, ValoraEdge, ValoraNode } from '@/lib/types';

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

export interface LayoutResult {
  nodes: PositionedNode[];
  width: number;
  height: number;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 64;

/**
 * Left-to-right dagre layout for the structured deep-dive curriculum.
 *
 * Callers must pass only currently revealed/buffered nodes; hidden nodes are
 * deliberately excluded so fitView frames the active frontier.
 */
export function dagreLayout(nodes: ValoraNode[], edges: ValoraEdge[]): LayoutResult {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({ rankdir: 'LR', nodesep: 36, ranksep: 90, marginx: 48, marginy: 48 });

  const allowed = new Set(nodes.map((node) => node.id));
  for (const node of nodes) graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  for (const edge of edges) {
    if (allowed.has(edge.source) && allowed.has(edge.target)) {
      graph.setEdge(edge.source, edge.target);
    }
  }

  dagre.layout(graph);

  const positioned = nodes.map((node) => {
    const point = graph.node(node.id);
    return { id: node.id, x: point?.x ?? 0, y: point?.y ?? 0 };
  });

  return {
    nodes: positioned,
    width: graph.graph().width ?? 800,
    height: graph.graph().height ?? 600,
  };
}

/**
 * Deterministic force-directed layout for the explore mode.
 *
 * d3-force uses a seeded initial placement derived from node ids, so the same
 * set of revealed nodes always produces the same coordinates. Only the
 * supplied (revealed/buffered) nodes participate.
 */
export function forceLayout(nodes: ValoraNode[], edges: ValoraEdge[]): LayoutResult {
  if (nodes.length === 0) return { nodes: [], width: 800, height: 600 };

  const allowed = new Set(nodes.map((node) => node.id));
  interface LayoutNode extends SimulationNodeDatum {
    id: string;
  }
  interface LayoutLink extends SimulationLinkDatum<LayoutNode> {
    source: string | LayoutNode;
    target: string | LayoutNode;
  }

  const simulationNodes: LayoutNode[] = nodes.map((node, index) => ({
    id: node.id,
    x: seededCoord(node.id, 'x', index),
    y: seededCoord(node.id, 'y', index),
  }));
  const simulationLinks: LayoutLink[] = edges
    .filter((edge) => allowed.has(edge.source) && allowed.has(edge.target))
    .map((edge) => ({ source: edge.source, target: edge.target }));

  const width = Math.max(800, Math.sqrt(nodes.length) * 240);
  const height = width * 0.72;

  const simulation = forceSimulation(simulationNodes)
    .force(
      'link',
      forceLink(simulationLinks)
        .id((node) => (node as LayoutNode).id)
        .distance(150)
        .strength(0.35),
    )
    .force('charge', forceManyBody().strength(-420))
    .force('center', forceCenter(width / 2, height / 2))
    .force('x', forceX(width / 2).strength(0.045))
    .force('y', forceY(height / 2).strength(0.06))
    .force('collide', forceCollide(90))
    .stop();

  // Fixed iteration count keeps the layout deterministic and bounded.
  simulation.tick(280);

  return {
    nodes: simulationNodes.map((node) => ({
      id: node.id,
      x: Math.round(node.x ?? 0),
      y: Math.round(node.y ?? 0),
    })),
    width,
    height,
  };
}

export function computeLayout(
  mode: Mode,
  nodes: ValoraNode[],
  edges: ValoraEdge[],
): LayoutResult {
  return mode === 'deep-dive' ? dagreLayout(nodes, edges) : forceLayout(nodes, edges);
}

function seededCoord(id: string, axis: 'x' | 'y', index: number): number {
  let hash = 2166136261 ^ (axis === 'x' ? 0x9e3779b9 : 0x85ebca6b);
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const normalized = (hash >>> 0) / 0xffffffff;
  return normalized * 500 + index * 6;
}
