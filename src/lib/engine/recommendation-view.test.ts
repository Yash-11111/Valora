import { describe, expect, it } from 'vitest';
import { getSeedPack } from '@/data/seeds';
import { ExploreTree } from './explore-tree';
import { recommendNext } from './recommender';
import { recommendedIdsFor, recommendationReasonsFor } from './recommendation-view';
import { STREAMS, type LearnerState } from '@/lib/types';

const emptyLearner: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

describe('single top-pick behavior', () => {
  it('highlights exactly one Explore Top Pick that is a visible child', () => {
    for (const stream of STREAMS) {
      const pack = getSeedPack(stream, 'explore');
      const tree = new ExploreTree(pack, emptyLearner);

      for (const cluster of tree.clusters) {
        const navigation = tree.navigate(cluster.id);
        expect(navigation.topPickId).toBeTruthy();
        expect(navigation.childIds.filter((id) => id === navigation.topPickId)).toHaveLength(1);

        const ranked = recommendNext(pack, cluster.entryNodeIds[0], emptyLearner, {
          limit: pack.nodes.length,
        });
        expect(navigation.topPickId).toBe(
          ranked.find((item) => navigation.childIds.includes(item.nodeId))?.nodeId,
        );
      }
    }
  });

  it('maps Explore to one highlighted ID while Deep Dive keeps its ranked set', () => {
    const pack = getSeedPack('science', 'explore');
    const tree = new ExploreTree(pack, emptyLearner);
    const navigation = tree.navigate(tree.clusters[0].id);
    const recommendations = recommendNext(pack, tree.clusters[0].entryNodeIds[0], emptyLearner, {
      limit: 3,
    });

    expect(recommendations.length).toBeGreaterThan(1);
    expect(recommendedIdsFor(navigation, recommendations)).toEqual([navigation.topPickId]);
    expect(Object.keys(recommendationReasonsFor(navigation, recommendations))).toEqual([
      navigation.topPickId,
    ]);
    expect(recommendedIdsFor(null, recommendations)).toEqual(
      recommendations.map((item) => item.nodeId),
    );
  });
});
