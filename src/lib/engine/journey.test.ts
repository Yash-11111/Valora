import { describe, expect, it } from 'vitest';
import { getSeedPack } from '@/data/seeds';
import { ExploreTree, streamRootId } from './explore-tree';
import {
  journeyNavigationKey,
  planJourney,
  resolveTopicRequest,
  shouldStartJourney,
  workspaceHref,
} from './journey';
import type { GraphState, LearnerState } from '@/lib/types';

const emptyLearner: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

describe('URL journey reconciliation', () => {
  it('starts a new journey when the persisted stream or mode differs', () => {
    const graph: GraphState = {
      version: 1,
      stream: 'psychology',
      mode: 'explore',
      activeNodeId: streamRootId('psychology'),
      revealedNodeIds: [],
    };

    expect(shouldStartJourney(graph, 'science', 'explore')).toBe(true);
    expect(shouldStartJourney(graph, 'psychology', 'deep-dive')).toBe(true);
    expect(planJourney(graph, 'science', 'deep-dive', 'science:atom')).toEqual({
      type: 'start',
      stream: 'science',
      mode: 'deep-dive',
      topic: 'science:atom',
    });
  });

  it('treats a topic on the same journey as a focus change and merges revealed state', () => {
    const pack = getSeedPack('psychology', 'explore');
    const target = pack.nodes[1].id;
    const graph: GraphState = {
      version: 1,
      stream: 'psychology',
      mode: 'explore',
      activeNodeId: pack.nodes[0].id,
      revealedNodeIds: pack.nodes.slice(0, 3).map((node) => node.id),
    };

    expect(shouldStartJourney(graph, 'psychology', 'explore')).toBe(false);
    expect(planJourney(graph, 'psychology', 'explore', target)).toEqual({
      type: 'focus',
      nodeId: target,
    });
    expect(planJourney(graph, 'psychology', 'explore', graph.activeNodeId)).toEqual({ type: 'none' });
  });

  it('resolves explicit Explore roots and clusters without falling back to a topic', () => {
    const pack = getSeedPack('psychology', 'explore');
    const tree = new ExploreTree(pack, emptyLearner);
    const clusterId = tree.clusters[0].id;

    expect(resolveTopicRequest(streamRootId('psychology'), 'psychology', 'explore')).toBe(
      streamRootId('psychology'),
    );
    expect(resolveTopicRequest(clusterId, 'psychology', 'explore')).toBe(clusterId);
    expect(resolveTopicRequest('not-a-real-topic', 'psychology', 'explore')).toBeNull();
  });

  it('maps a canonical ID from another mode into the requested pack', () => {
    const explorePack = getSeedPack('science', 'explore');
    const validIds = new Set(explorePack.nodes.map((node) => node.id));
    const resolved = resolveTopicRequest('science:scientific-method', 'science', 'explore');

    expect(resolved).not.toBeNull();
    expect(validIds.has(resolved!)).toBe(true);
  });

  it('builds one canonical navigation key per journey and topic', () => {
    expect(journeyNavigationKey('science', 'explore', 'science:atom')).not.toBe(
      journeyNavigationKey('science', 'explore', null),
    );
    expect(workspaceHref('science', 'explore', 'science:atom')).toBe(
      '/workspace?stream=science&mode=explore&topic=science%3Aatom',
    );
  });
});
