import type {
  DisplayEdge,
  DisplayNode,
  EdgeKind,
  LearnerState,
  SeedPack,
  Stream,
  ValoraNode,
} from '@/lib/types';

import { recommendNext } from './recommender';

export const EXPLORE_DOORWAY_COUNT = 4;
export const EXPLORE_MIN_ENTRIES = 4;
export const EXPLORE_MAX_ENTRIES = 6;
export const EXPLORE_MAX_CHILDREN = 6;

export interface ExploreCluster {
  id: string;
  title: string;
  summary: string;
  nodeIds: string[];
  entryNodeIds: string[];
}

export interface ExploreCrumb {
  id: string;
  label: string;
  kind: 'stream' | 'cluster' | 'topic';
}

export interface ExploreNavigation {
  level: 0 | 1 | 2;
  centerId: string;
  centerNode: DisplayNode;
  nodes: DisplayNode[];
  edges: DisplayEdge[];
  breadcrumbs: ExploreCrumb[];
  childIds: string[];
  topPickId?: string;
  topPickReason?: string;
  isLeaf: boolean;
  clusterId?: string;
}

interface ClusterDraft extends Omit<ExploreCluster, 'id'> {
  id: string;
}

interface RootState {
  parent: Map<string, string | null>;
  ancestors: Map<string, string[]>;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'from', 'with', 'into', 'your', 'this', 'that', 'how', 'why',
  'what', 'when', 'through', 'across', 'between', 'over', 'under', 'their', 'its',
  'are', 'was', 'were', 'can', 'has', 'have', 'not', 'all', 'new', 'more', 'uses',
  'used', 'using', 'based', 'about', 'from', 'each', 'other', 'same', 'without',
]);

export function streamRootId(stream: Stream): string {
  return `stream:${stream}`;
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function titleCaseWord(value: string): string {
  const word = value.replace(/[^a-zA-Z0-9-]/g, '');
  if (!word) return '';
  if (/^[A-Z]{2,}$/.test(word)) return word;
  return word[0].toUpperCase() + word.slice(1).toLowerCase();
}

function oneLine(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (clean.length <= 112) return clean;
  const cut = clean.slice(0, 109);
  return `${cut.slice(0, cut.lastIndexOf(' ') || cut.length)}…`;
}

/**
 * Builds the Explore navigation tree from the bundled seed pack.
 *
 * The seed schemas and edge directions are untouched. Clusters are derived
 * from pillars; when a pack has fewer than four pillars (all current packs
 * have three), the largest pillar is split deterministically using graph
 * distance from two high-degree anchors.
 */
export class ExploreTree {
  readonly clusters: ExploreCluster[];

  private readonly pack: SeedPack;
  private readonly learner: LearnerState;
  private readonly nodeById: Map<string, ValoraNode>;
  private readonly clusterById = new Map<string, ExploreCluster>();
  private readonly clusterByNodeId = new Map<string, ExploreCluster>();
  private readonly rootStateByCluster = new Map<string, RootState>();

  constructor(pack: SeedPack, learner: LearnerState) {
    this.pack = pack;
    this.learner = learner;
    this.nodeById = new Map(pack.nodes.map((node) => [node.id, node]));
    this.clusters = this.buildClusters();

    for (const cluster of this.clusters) {
      this.clusterById.set(cluster.id, cluster);
      for (const nodeId of cluster.nodeIds) this.clusterByNodeId.set(nodeId, cluster);
      this.rootStateByCluster.set(cluster.id, this.buildRootState(cluster));
    }
  }

  isStreamRoot(nodeId: string | null | undefined): boolean {
    return nodeId === streamRootId(this.pack.stream);
  }

  isCluster(nodeId: string | null | undefined): boolean {
    return !!nodeId && this.clusterById.has(nodeId);
  }

  isVirtualNode(nodeId: string | null | undefined): boolean {
    return this.isStreamRoot(nodeId) || this.isCluster(nodeId);
  }

  getCluster(nodeId: string | null | undefined): ExploreCluster | undefined {
    return nodeId ? this.clusterById.get(nodeId) : undefined;
  }

  getClusterForTopic(nodeId: string): ExploreCluster | undefined {
    return this.clusterByNodeId.get(nodeId);
  }

  getChildIds(nodeId: string): string[] {
    const cluster = this.clusterByNodeId.get(nodeId);
    if (!cluster) return [];

    const state = this.rootStateByCluster.get(cluster.id);
    const ancestors = new Set(state?.ancestors.get(nodeId) ?? []);
    for (const entryId of cluster.entryNodeIds) ancestors.add(entryId);

    const adjacency = this.adjacencyWithin(cluster.nodeIds);
    return [...(adjacency.get(nodeId) ?? [])]
      .filter((id) => id !== nodeId && !ancestors.has(id))
      .sort((a, b) => this.compareIds(a, b))
      .slice(0, EXPLORE_MAX_CHILDREN);
  }

  getAncestorIds(nodeId: string): string[] {
    const cluster = this.clusterByNodeId.get(nodeId);
    if (!cluster) return [];
    return this.rootStateByCluster.get(cluster.id)?.ancestors.get(nodeId) ?? [];
  }

  isLeaf(nodeId: string): boolean {
    return this.nodeById.has(nodeId) && this.getChildIds(nodeId).length === 0;
  }

  getRevealedTopicIds(nodeId: string | null | undefined): string[] {
    const cluster = this.isCluster(nodeId)
      ? this.clusterById.get(nodeId!)
      : nodeId
        ? this.clusterByNodeId.get(nodeId)
        : undefined;
    return cluster ? [...cluster.nodeIds] : [];
  }

  navigate(activeNodeId?: string | null): ExploreNavigation {
    if (!activeNodeId || this.isStreamRoot(activeNodeId)) return this.overview();

    const cluster = this.clusterById.get(activeNodeId);
    if (cluster) return this.clusterView(cluster);

    const node = this.nodeById.get(activeNodeId);
    if (!node) return this.overview();

    const parentCluster = this.clusterByNodeId.get(node.id);
    if (!parentCluster) return this.overview();
    return this.topicView(node, parentCluster);
  }

  private overview(): ExploreNavigation {
    const centerNode = this.streamNode();
    const clusterNodes = this.clusters.map((cluster) => this.clusterNode(cluster));

    return {
      level: 0,
      centerId: centerNode.id,
      centerNode,
      nodes: [centerNode, ...clusterNodes],
      edges: clusterNodes.map((node) =>
        this.spokeEdge(centerNode.id, node.id, 'related_to'),
      ),
      breadcrumbs: [{ id: centerNode.id, label: this.streamLabel(), kind: 'stream' }],
      childIds: clusterNodes.map((node) => node.id),
      isLeaf: false,
    };
  }

  private clusterView(cluster: ExploreCluster): ExploreNavigation {
    const centerNode = this.clusterNode(cluster);
    const children = cluster.entryNodeIds.map((id) => this.topicNode(id));
    const childIds = children.map((node) => node.id);
    const topPick = this.topPick(cluster.entryNodeIds[0] ?? cluster.nodeIds[0], childIds);

    return {
      level: 1,
      centerId: centerNode.id,
      centerNode,
      nodes: [centerNode, ...children],
      edges: [
        ...children.map((node) =>
          this.spokeEdge(centerNode.id, node.id, this.directEdgeKind(centerNode.id, node.id)),
        ),
        ...this.secondaryEdges(childIds),
      ],
      breadcrumbs: [
        { id: streamRootId(this.pack.stream), label: this.streamLabel(), kind: 'stream' },
        { id: cluster.id, label: cluster.title, kind: 'cluster' },
      ],
      childIds,
      topPickId: topPick?.nodeId,
      topPickReason: topPick?.reason,
      isLeaf: children.length === 0,
      clusterId: cluster.id,
    };
  }

  private topicView(node: ValoraNode, cluster: ExploreCluster): ExploreNavigation {
    const centerNode = this.topicNode(node.id);
    const childIds = this.getChildIds(node.id);
    const children = childIds.map((id) => this.topicNode(id));
    const ancestors = this.getAncestorIds(node.id);
    const topPick = this.topPick(node.id, childIds);

    return {
      level: 2,
      centerId: centerNode.id,
      centerNode,
      nodes: [centerNode, ...children],
      edges: [
        ...children.map((child) =>
          this.spokeEdge(node.id, child.id, this.directEdgeKind(node.id, child.id)),
        ),
        ...this.secondaryEdges(childIds),
      ],
      breadcrumbs: [
        { id: streamRootId(this.pack.stream), label: this.streamLabel(), kind: 'stream' },
        { id: cluster.id, label: cluster.title, kind: 'cluster' },
        ...ancestors.map((id) => ({
          id,
          label: this.nodeById.get(id)?.title ?? id,
          kind: 'topic' as const,
        })),
        { id: node.id, label: node.title, kind: 'topic' },
      ],
      childIds,
      topPickId: topPick?.nodeId,
      topPickReason: topPick?.reason,
      isLeaf: childIds.length === 0,
      clusterId: cluster.id,
    };
  }

  private streamNode(): DisplayNode {
    return {
      id: streamRootId(this.pack.stream),
      title: this.streamLabel(),
      summary: this.pack.description,
      pillar: 'Stream overview',
      difficulty: 1,
      stream: this.pack.stream,
      kind: 'stream',
    };
  }

  private clusterNode(cluster: ExploreCluster): DisplayNode {
    return {
      id: cluster.id,
      title: cluster.title,
      summary: cluster.summary,
      pillar: 'Thematic doorway',
      difficulty: 1,
      stream: this.pack.stream,
      kind: 'cluster',
      topicCount: cluster.nodeIds.length,
    };
  }

  private topicNode(nodeId: string): DisplayNode {
    const node = this.nodeById.get(nodeId)!;
    return {
      id: node.id,
      title: node.title,
      summary: node.summary,
      pillar: node.pillar,
      difficulty: node.difficulty,
      stream: node.stream,
      kind: 'topic',
    };
  }

  private streamLabel(): string {
    const stream = this.pack.stream;
    return stream[0].toUpperCase() + stream.slice(1);
  }

  private spokeEdge(source: string, target: string, kind: EdgeKind): DisplayEdge {
    return { id: `spoke:${source}:${target}`, source, target, kind, role: 'spoke' };
  }

  private directEdgeKind(source: string, target: string): EdgeKind {
    return (
      this.pack.edges.find(
        (edge) =>
          (edge.source === source && edge.target === target) ||
          (edge.source === target && edge.target === source),
      )?.kind ?? 'related_to'
    );
  }

  private secondaryEdges(nodeIds: string[]): DisplayEdge[] {
    const allowed = new Set(nodeIds);
    return this.pack.edges
      .filter((edge) => allowed.has(edge.source) && allowed.has(edge.target))
      .map((edge) => ({ ...edge, role: 'secondary' as const }));
  }

  private topPick(
    anchorId: string | undefined,
    childIds: string[],
  ): { nodeId: string; reason: string } | undefined {
    if (!anchorId) return undefined;

    const allowed = new Set(childIds);
    const ranked = recommendNext(this.pack, anchorId, this.learner, {
      limit: this.pack.nodes.length,
    });
    const winner = ranked.find((recommendation) => allowed.has(recommendation.nodeId));
    return winner ? { nodeId: winner.nodeId, reason: winner.reason } : undefined;
  }

  private buildClusters(): ExploreCluster[] {
    const pillarOrder = Array.from(
      new Set([...this.pack.pillars, ...this.pack.nodes.map((node) => node.pillar)]),
    );
    const drafts: ClusterDraft[] = pillarOrder
      .map((pillar) =>
        this.makeDraft(
          pillar,
          this.pack.nodes.filter((node) => node.pillar === pillar).map((node) => node.id),
        ),
      )
      .filter((cluster) => cluster.nodeIds.length > 0);

    while (drafts.length < EXPLORE_DOORWAY_COUNT) {
      const largest = [...drafts].sort(
        (a, b) => b.nodeIds.length - a.nodeIds.length || a.title.localeCompare(b.title),
      )[0];
      if (!largest || largest.nodeIds.length < 2) break;

      const split = this.splitDraft(largest, drafts.length);
      drafts.splice(drafts.indexOf(largest), 1, ...split);
    }

    while (drafts.length > EXPLORE_DOORWAY_COUNT) {
      const smallest = [...drafts].sort(
        (a, b) => a.nodeIds.length - b.nodeIds.length || a.title.localeCompare(b.title),
      )[0];
      const candidates = drafts.filter((cluster) => cluster !== smallest);
      const nearest = candidates.sort(
        (a, b) =>
          this.sharedEdgeCount(b, smallest) - this.sharedEdgeCount(a, smallest) ||
          a.title.localeCompare(b.title),
      )[0];
      if (!nearest) break;

      nearest.nodeIds = [...new Set([...nearest.nodeIds, ...smallest.nodeIds])].sort((a, b) =>
        this.compareIds(a, b),
      );
      drafts.splice(drafts.indexOf(smallest), 1);
    }

    const sorted = drafts.sort((a, b) => a.title.localeCompare(b.title));
    const usedTitles = new Set<string>();
    let dedupeSuffix = 1;
    return sorted.map((draft, index) => {
      const entryNodeIds = this.selectEntryNodeIds(draft.nodeIds);
      let title = draft.title;
      if (usedTitles.has(title)) {
        title = `${title} · ${this.nodeById.get(draft.nodeIds[0])?.title ?? `Theme ${index + 1}`}`;
      }
      while (usedTitles.has(title)) title = `${draft.title} ${dedupeSuffix++}`;
      usedTitles.add(title);

      return {
        id: `cluster:${this.pack.stream}:${index + 1}-${slug(title)}`,
        title,
        summary: draft.summary,
        nodeIds: [...draft.nodeIds],
        entryNodeIds,
      };
    });
  }

  private makeDraft(title: string, nodeIds: string[]): ClusterDraft {
    const sorted = [...new Set(nodeIds)].sort((a, b) => this.compareIds(a, b));
    const degree = this.degreeWithin(sorted);
    const representative = [...sorted].sort(
      (a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || this.compareIds(a, b),
    )[0];
    const summary = representative
      ? oneLine(this.nodeById.get(representative)?.summary ?? '')
      : '';

    return { id: '', title, summary, nodeIds: sorted, entryNodeIds: [] };
  }

  private splitDraft(draft: ClusterDraft, splitIndex: number): ClusterDraft[] {
    const adjacency = this.adjacencyWithin(draft.nodeIds);
    const degree = this.degreeWithin(draft.nodeIds);
    const byScore = [...draft.nodeIds].sort(
      (a, b) => (degree.get(b) ?? 0) - (degree.get(a) ?? 0) || this.compareIds(a, b),
    );
    const seedA = byScore[0];
    const distancesA = this.distancesFrom(seedA, adjacency);
    const seedB =
      byScore.slice(1).sort((a, b) => {
        const distanceA = distancesA.get(a) ?? Number.POSITIVE_INFINITY;
        const distanceB = distancesA.get(b) ?? Number.POSITIVE_INFINITY;
        return (
          distanceB - distanceA ||
          (degree.get(b) ?? 0) - (degree.get(a) ?? 0) ||
          this.compareIds(a, b)
        );
      })[0] ?? byScore[1];
    const distancesB = this.distancesFrom(seedB, adjacency);

    const groupA: string[] = [];
    const groupB: string[] = [];
    for (const id of [...draft.nodeIds].sort((a, b) => this.compareIds(a, b))) {
      if (id === seedA) {
        groupA.push(id);
      } else if (id === seedB) {
        groupB.push(id);
      } else {
        const distanceA = distancesA.get(id) ?? Number.POSITIVE_INFINITY;
        const distanceB = distancesB.get(id) ?? Number.POSITIVE_INFINITY;
        if (distanceA < distanceB) groupA.push(id);
        else if (distanceB < distanceA) groupB.push(id);
        else if (this.compareIds(id, seedA) < 0) groupA.push(id);
        else groupB.push(id);
      }
    }

    if (groupA.length === 0 || groupB.length === 0) {
      groupA.length = 0;
      groupB.length = 0;
      draft.nodeIds.forEach((id, index) => (index % 2 === 0 ? groupA : groupB).push(id));
    }

    const firstTitle = this.themeTitle(groupA);
    const secondTitle = this.themeTitle(groupB);
    return [
      this.makeDraft(firstTitle, groupA),
      this.makeDraft(secondTitle || `${firstTitle} ${splitIndex + 1}`, groupB),
    ];
  }

  private themeTitle(nodeIds: string[]): string {
    const counts = new Map<string, { count: number; display: string }>();
    for (const nodeId of nodeIds) {
      const title = this.nodeById.get(nodeId)?.title ?? '';
      const words = new Set(title.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []);
      for (const word of words) {
        if (STOP_WORDS.has(word)) continue;
        const stem = word.endsWith('s') ? word.slice(0, -1) : word;
        const current = counts.get(stem) ?? { count: 0, display: word };
        current.count += 1;
        counts.set(stem, current);
      }
    }

    const themes = [...counts.entries()]
      .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([, value]) => titleCaseWord(value.display))
      .filter(Boolean);

    if (themes.length > 0) return themes.join(' & ');
    return this.nodeById.get(nodeIds[0])?.title ?? 'New directions';
  }

  private selectEntryNodeIds(nodeIds: string[]): string[] {
    if (nodeIds.length === 0) return [];

    const target = Math.min(
      EXPLORE_MAX_ENTRIES,
      Math.max(EXPLORE_MIN_ENTRIES, nodeIds.length - 1),
    );
    const adjacency = this.adjacencyWithin(nodeIds);
    const degree = this.degreeWithin(nodeIds);
    const rank = (id: string) => (degree.get(id) ?? 0) * 2 - this.nodeById.get(id)!.difficulty;

    const selected: string[] = [
      [...nodeIds].sort((a, b) => rank(b) - rank(a) || this.compareIds(a, b))[0],
    ];
    const remaining = nodeIds.filter((id) => id !== selected[0]);

    while (selected.length < Math.min(target, nodeIds.length) && remaining.length > 0) {
      const distances = this.multiSourceDistances(selected, adjacency);
      const next = [...remaining].sort((a, b) => {
        const distanceA = distances.get(a) ?? -1;
        const distanceB = distances.get(b) ?? -1;
        return distanceB - distanceA || rank(b) - rank(a) || this.compareIds(a, b);
      })[0];
      selected.push(next);
      remaining.splice(remaining.indexOf(next), 1);
    }

    return selected.sort((a, b) => rank(b) - rank(a) || this.compareIds(a, b));
  }

  private buildRootState(cluster: ExploreCluster): RootState {
    const adjacency = this.adjacencyWithin(cluster.nodeIds);
    const parent = new Map<string, string | null>();
    const root = new Map<string, string>();
    const queue: string[] = [];

    for (const entryId of cluster.entryNodeIds) {
      if (parent.has(entryId)) continue;
      parent.set(entryId, null);
      root.set(entryId, entryId);
      queue.push(entryId);
    }

    const visitFrom = (start: string) => {
      parent.set(start, null);
      root.set(start, start);
      queue.push(start);
      this.drainQueue(queue, adjacency, parent, root);
    };

    this.drainQueue(queue, adjacency, parent, root);

    for (const id of [...cluster.nodeIds].sort((a, b) => this.compareIds(a, b))) {
      if (!parent.has(id)) visitFrom(id);
    }

    const ancestors = new Map<string, string[]>();
    for (const nodeId of parent.keys()) {
      const chain: string[] = [];
      let cursor = parent.get(nodeId) ?? null;
      while (cursor) {
        chain.unshift(cursor);
        cursor = parent.get(cursor) ?? null;
      }
      ancestors.set(nodeId, chain);
    }

    return { parent, ancestors };
  }

  private drainQueue(
    queue: string[],
    adjacency: Map<string, Set<string>>,
    parent: Map<string, string | null>,
    root: Map<string, string>,
  ): void {
    while (queue.length > 0) {
      const current = queue.shift()!;
      const neighbors = [...(adjacency.get(current) ?? [])].sort((a, b) => this.compareIds(a, b));
      for (const neighbor of neighbors) {
        if (parent.has(neighbor)) continue;
        parent.set(neighbor, current);
        root.set(neighbor, root.get(current) ?? current);
        queue.push(neighbor);
      }
    }
  }

  private adjacencyWithin(nodeIds: string[]): Map<string, Set<string>> {
    const allowed = new Set(nodeIds);
    const adjacency = new Map(nodeIds.map((id) => [id, new Set<string>()]));
    for (const edge of this.pack.edges) {
      if (!allowed.has(edge.source) || !allowed.has(edge.target)) continue;
      adjacency.get(edge.source)?.add(edge.target);
      adjacency.get(edge.target)?.add(edge.source);
    }
    return adjacency;
  }

  private degreeWithin(nodeIds: string[]): Map<string, number> {
    const adjacency = this.adjacencyWithin(nodeIds);
    return new Map(nodeIds.map((id) => [id, adjacency.get(id)?.size ?? 0]));
  }

  private distancesFrom(start: string, adjacency: Map<string, Set<string>>): Map<string, number> {
    const distances = new Map<string, number>([[start, 0]]);
    const queue = [start];
    while (queue.length > 0) {
      const current = queue.shift()!;
      const distance = distances.get(current) ?? 0;
      for (const neighbor of adjacency.get(current) ?? []) {
        if (distances.has(neighbor)) continue;
        distances.set(neighbor, distance + 1);
        queue.push(neighbor);
      }
    }
    return distances;
  }

  private multiSourceDistances(
    starts: string[],
    adjacency: Map<string, Set<string>>,
  ): Map<string, number> {
    const distances = new Map<string, number>();
    const queue: string[] = [];
    for (const id of starts) {
      if (distances.has(id)) continue;
      distances.set(id, 0);
      queue.push(id);
    }
    while (queue.length > 0) {
      const current = queue.shift()!;
      const distance = distances.get(current) ?? 0;
      for (const neighbor of adjacency.get(current) ?? []) {
        if (distances.has(neighbor)) continue;
        distances.set(neighbor, distance + 1);
        queue.push(neighbor);
      }
    }
    return distances;
  }

  private sharedEdgeCount(a: ClusterDraft, b: ClusterDraft): number {
    const aIds = new Set(a.nodeIds);
    const bIds = new Set(b.nodeIds);
    return this.pack.edges.filter(
      (edge) =>
        (aIds.has(edge.source) && bIds.has(edge.target)) ||
        (aIds.has(edge.target) && bIds.has(edge.source)),
    ).length;
  }

  private compareIds(a: string, b: string): number {
    const titleA = this.nodeById.get(a)?.title ?? a;
    const titleB = this.nodeById.get(b)?.title ?? b;
    return titleA.localeCompare(titleB) || a.localeCompare(b);
  }
}

export function buildExploreNavigation(
  pack: SeedPack,
  learner: LearnerState,
  activeNodeId?: string | null,
): ExploreNavigation {
  return new ExploreTree(pack, learner).navigate(activeNodeId);
}
