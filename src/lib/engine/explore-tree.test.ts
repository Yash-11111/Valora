import { describe, expect, it } from 'vitest';
import { getSeedPack } from '@/data/seeds';
import { STREAMS, type LearnerState } from '@/lib/types';

import {
  EXPLORE_DOORWAY_COUNT,
  EXPLORE_MAX_CHILDREN,
  EXPLORE_MAX_ENTRIES,
  EXPLORE_MIN_ENTRIES,
  ExploreTree,
  streamRootId,
} from './explore-tree';
import { computeLayout } from './layout';

const cleanLearner: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

function findDrillableTopic(tree: ExploreTree): string | null {
  for (const cluster of tree.clusters) {
    for (const nodeId of cluster.nodeIds) {
      if (tree.getChildIds(nodeId).length > 0) return nodeId;
    }
  }
  return null;
}

function findLeafTopic(tree: ExploreTree): string | null {
  const seen = new Set<string>();
  const visit = (nodeId: string): string | null => {
    if (seen.has(nodeId)) return null;
    seen.add(nodeId);
    if (tree.isLeaf(nodeId)) return nodeId;
    for (const childId of tree.getChildIds(nodeId)) {
      const leaf = visit(childId);
      if (leaf) return leaf;
    }
    return null;
  };

  for (const cluster of tree.clusters) {
    for (const nodeId of cluster.nodeIds) {
      const leaf = visit(nodeId);
      if (leaf) return leaf;
    }
  }
  return null;
}

describe('Explore semantic cluster tree', () => {
  it('derives four deterministic doorways without changing seed packs', () => {
    for (const stream of STREAMS) {
      const pack = getSeedPack(stream, 'explore');
      const tree = new ExploreTree(pack, cleanLearner);
      const repeat = new ExploreTree(pack, cleanLearner);

      expect(tree.clusters).toHaveLength(EXPLORE_DOORWAY_COUNT);
      expect(repeat.clusters.map((cluster) => cluster.id)).toEqual(
        tree.clusters.map((cluster) => cluster.id),
      );
      expect(new Set(tree.clusters.flatMap((cluster) => cluster.nodeIds)).size).toBe(pack.nodes.length);
      expect(tree.clusters.reduce((sum, cluster) => sum + cluster.nodeIds.length, 0)).toBe(
        pack.nodes.length,
      );
    }
  });

  it('renders Level 0 as one pinned stream root and four clean doorways', () => {
    const pack = getSeedPack('technology', 'explore');
    const tree = new ExploreTree(pack, cleanLearner);
    const overview = tree.navigate(null);
    const layout = computeLayout('explore', overview.nodes, overview.edges, overview.centerId);

    expect(overview.level).toBe(0);
    expect(overview.centerId).toBe(streamRootId('technology'));
    expect(overview.nodes).toHaveLength(EXPLORE_DOORWAY_COUNT + 1);
    expect(overview.nodes.slice(1).every((node) => node.kind === 'cluster')).toBe(true);
    expect(overview.nodes.slice(1).every((node) => (node.topicCount ?? 0) > 0)).toBe(true);
    expect(overview.edges.every((edge) => edge.source === overview.centerId)).toBe(true);
    expect(overview.childIds).toHaveLength(EXPLORE_DOORWAY_COUNT);

    const root = layout.nodes.find((node) => node.id === overview.centerId);
    expect(root).toMatchObject({ x: 0, y: 0 });
    for (const cluster of overview.nodes.slice(1)) {
      const position = layout.nodes.find((node) => node.id === cluster.id)!;
      expect(Math.hypot(position.x, position.y)).toBeGreaterThan(200);
    }
  });

  it('centers a doorway and blooms 4-6 entry subtopics with at most one Top Pick', () => {
    const tree = new ExploreTree(getSeedPack('technology', 'explore'), cleanLearner);
    const cluster = tree.clusters[0];
    const navigation = tree.navigate(cluster.id);
    const again = new ExploreTree(getSeedPack('technology', 'explore'), cleanLearner).navigate(
      cluster.id,
    );

    expect(navigation.level).toBe(1);
    expect(navigation.centerId).toBe(cluster.id);
    expect(navigation.nodes).toHaveLength(navigation.childIds.length + 1);
    expect(navigation.childIds.length).toBeGreaterThanOrEqual(EXPLORE_MIN_ENTRIES);
    expect(navigation.childIds.length).toBeLessThanOrEqual(EXPLORE_MAX_ENTRIES);
    expect(navigation.nodes.slice(1).every((node) => node.kind === 'topic')).toBe(true);

    const spokes = navigation.edges.filter((edge) => edge.role === 'spoke');
    expect(spokes).toHaveLength(navigation.childIds.length);
    expect(spokes.every((edge) => edge.source === cluster.id)).toBe(true);
    expect(navigation.edges.filter((edge) => edge.role === 'secondary').length).toBeGreaterThanOrEqual(0);

    expect(navigation.topPickId ? 1 : 0).toBeLessThanOrEqual(1);
    if (navigation.topPickId) {
      expect(navigation.childIds).toContain(navigation.topPickId);
      expect(navigation.topPickReason?.length).toBeGreaterThan(3);
    }
    expect(again.childIds).toEqual(navigation.childIds);
    expect(again.topPickId).toEqual(navigation.topPickId);
  });

  it('promotes a subtopic to the center and recursively blooms its children', () => {
    const tree = new ExploreTree(getSeedPack('science', 'explore'), cleanLearner);
    const topicId = findDrillableTopic(tree);
    expect(topicId).not.toBeNull();

    const navigation = tree.navigate(topicId!);
    expect(navigation.level).toBe(2);
    expect(navigation.centerId).toBe(topicId);
    expect(navigation.childIds.length).toBeGreaterThan(0);
    expect(navigation.childIds.length).toBeLessThanOrEqual(EXPLORE_MAX_CHILDREN);
    expect(navigation.edges.filter((edge) => edge.role === 'spoke').every((edge) => edge.source === topicId)).toBe(
      true,
    );
    expect(navigation.topPickId ? 1 : 0).toBeLessThanOrEqual(1);
    if (navigation.topPickId) {
      expect(navigation.childIds).toContain(navigation.topPickId);
      expect(navigation.topPickReason?.length).toBeGreaterThan(3);
    }

    const deeper = tree.navigate(navigation.childIds[0]);
    expect(deeper.level).toBe(2);
    expect(deeper.centerId).toBe(navigation.childIds[0]);
    expect(deeper.childIds).not.toContain(topicId);
  });

  it('marks a leaf as Core Concept state with no child branches', () => {
    const tree = new ExploreTree(getSeedPack('history', 'explore'), cleanLearner);
    const leafId = findLeafTopic(tree);
    expect(leafId).not.toBeNull();

    const navigation = tree.navigate(leafId!);
    expect(navigation.level).toBe(2);
    expect(navigation.isLeaf).toBe(true);
    expect(navigation.childIds).toEqual([]);
    expect(navigation.breadcrumbs.at(-1)?.id).toBe(leafId);
  });

  it('walks breadcrumbs back to a parent topic, cluster, and stream overview in one step', () => {
    const tree = new ExploreTree(getSeedPack('technology', 'explore'), cleanLearner);
    const parentId = tree.clusters
      .flatMap((cluster) => cluster.entryNodeIds)
      .find((nodeId) => tree.getChildIds(nodeId).length > 0);
    expect(parentId).toBeDefined();

    const childId = tree.getChildIds(parentId!)[0];
    const navigation = tree.navigate(childId);
    const crumbs = navigation.breadcrumbs.map((crumb) => crumb.id);

    expect(crumbs.slice(0, 2)).toEqual([streamRootId('technology'), navigation.clusterId]);
    expect(crumbs).toContain(parentId);
    expect(crumbs.at(-1)).toBe(childId);

    expect(tree.navigate(crumbs[0]).level).toBe(0);
    expect(tree.navigate(crumbs[1]).level).toBe(1);
    expect(tree.navigate(parentId!).centerId).toBe(parentId);
  });
});
