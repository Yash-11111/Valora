import {
  forceCollide,
  forceSimulation,
  forceX,
  forceY,
  type SimulationNodeDatum,
} from 'd3-force';
import dagre from 'dagre';
import type { DisplayEdge, DisplayNode, Mode } from '@/lib/types';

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

const NODE_WIDTH = 230;
const NODE_HEIGHT = 72;
const INNER_RADIUS = 320;
const OUTER_RADIUS = 600;
const COLLISION_RADIUS = 150;

/**
 * Left-to-right dagre layout for the structured deep-dive curriculum.
 *
 * Callers must pass only currently revealed/buffered nodes; hidden nodes are
 * deliberately excluded so fitView frames the active frontier.
 */
export function dagreLayout(
  nodes: Pick<DisplayNode, 'id'>[],
  edges: Pick<DisplayEdge, 'source' | 'target'>[],
): LayoutResult {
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
 * Deterministic hub-and-spoke layout for Explore mode.
 *
 * The active node is pinned at (0, 0). Its direct neighbours form an evenly
 * spaced inner ring, and second-degree neighbours form an outer ring. A
 * collision force keeps cards from overlapping while ring and target forces
 * pull everything back to a predictable radial structure.
 */
export function radialLayout(
  nodes: Pick<DisplayNode, 'id' | 'title'>[],
  edges: Pick<DisplayEdge, 'source' | 'target'>[],
  rootId?: string | null,
): LayoutResult {
  if (nodes.length === 0) return { nodes: [], width: 900, height: 700 };

  interface LayoutNode extends SimulationNodeDatum {
    id: string;
    targetX: number;
    targetY: number;
    ring: 0 | 1 | 2;
  }

  const nodeById = new Map(nodes.map((node) => [node.id, node]));
  const root = rootId && nodeById.has(rootId) ? rootId : nodes[0].id;
  const adjacency = new Map<string, Set<string>>();
  for (const node of nodes) adjacency.set(node.id, new Set());
  for (const edge of edges) {
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    adjacency.get(edge.source)?.add(edge.target);
    adjacency.get(edge.target)?.add(edge.source);
  }

  const distance = new Map<string, number>([[root, 0]]);
  const queue = [root];
  while (queue.length > 0) {
    const current = queue.shift()!;
    const currentDistance = distance.get(current) ?? 0;
    for (const neighbour of adjacency.get(current) ?? []) {
      if (distance.has(neighbour)) continue;
      distance.set(neighbour, currentDistance + 1);
      queue.push(neighbour);
    }
  }

  const stableSort = (ids: string[]) =>
    ids.sort((a, b) => {
      const titleA = nodeById.get(a)?.title ?? a;
      const titleB = nodeById.get(b)?.title ?? b;
      return titleA.localeCompare(titleB) || a.localeCompare(b);
    });

  const direct = stableSort(
    nodes.filter((node) => node.id !== root && distance.get(node.id) === 1).map((node) => node.id),
  );
  const secondary = stableSort(
    nodes.filter((node) => node.id !== root && distance.get(node.id) !== 1).map((node) => node.id),
  );

  const targets = new Map<string, { x: number; y: number; ring: 1 | 2 }>();
  const placeRing = (ids: string[], radius: number, ring: 1 | 2, offset = 0) => {
    ids.forEach((id, index) => {
      const angle = -Math.PI / 2 + ((index + offset) / Math.max(1, ids.length)) * Math.PI * 2;
      targets.set(id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, ring });
    });
  };
  placeRing(direct, INNER_RADIUS, 1);
  placeRing(secondary, OUTER_RADIUS, 2, direct.length > 0 ? 0.5 : 0);

  const simulationNodes: LayoutNode[] = nodes.map((node) => {
    if (node.id === root) {
      return { id: node.id, x: 0, y: 0, fx: 0, fy: 0, targetX: 0, targetY: 0, ring: 0 };
    }
    const target = targets.get(node.id) ?? { x: 0, y: OUTER_RADIUS, ring: 2 as const };
    return {
      id: node.id,
      x: target.x,
      y: target.y,
      targetX: target.x,
      targetY: target.y,
      ring: target.ring,
    };
  });

  const simulation = forceSimulation(simulationNodes)
    .force(
      'target',
      forceX<LayoutNode>((node) => node.targetX).strength(0.32),
    )
    .force(
      'targetY',
      forceY<LayoutNode>((node) => node.targetY).strength(0.32),
    )
    .force('collide', forceCollide<LayoutNode>(COLLISION_RADIUS).strength(1).iterations(3))
    .force('ring', (alpha: number) => {
      for (const node of simulationNodes) {
        if (node.id === root) continue;
        const x = node.x ?? 0;
        const y = node.y ?? 0;
        const currentRadius = Math.hypot(x, y);
        if (currentRadius < 1) continue;
        const desiredRadius = node.ring === 1 ? INNER_RADIUS : OUTER_RADIUS;
        const correction = (desiredRadius - currentRadius) * 0.1 * alpha;
        node.x = x + (x / currentRadius) * correction;
        node.y = y + (y / currentRadius) * correction;
      }
    })
    .velocityDecay(0.45)
    .alphaDecay(0.035)
    .stop();

  simulation.tick(260);

  const positioned = simulationNodes.map((node) => ({
    id: node.id,
    x: Math.round(node.x ?? 0),
    y: Math.round(node.y ?? 0),
  }));
  const rootNode = positioned.find((node) => node.id === root);
  if (rootNode) {
    rootNode.x = 0;
    rootNode.y = 0;
  }

  const xs = positioned.map((node) => node.x);
  const ys = positioned.map((node) => node.y);
  return {
    nodes: positioned,
    width: Math.max(900, Math.max(...xs) - Math.min(...xs) + NODE_WIDTH),
    height: Math.max(700, Math.max(...ys) - Math.min(...ys) + NODE_HEIGHT),
  };
}

export function computeLayout(
  mode: Mode,
  nodes: Pick<DisplayNode, 'id' | 'title'>[],
  edges: Pick<DisplayEdge, 'source' | 'target'>[],
  rootId?: string | null,
): LayoutResult {
  return mode === 'deep-dive'
    ? dagreLayout(nodes, edges)
    : radialLayout(nodes, edges, rootId);
}
