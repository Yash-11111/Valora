import type { ExploreNavigation } from './explore-tree';
import type { Recommendation } from '@/lib/types';

/**
 * Explore highlights exactly one Top Pick; Deep Dive highlights its ranked set.
 * Keeping this mapping pure makes the single-pick rule testable and prevents
 * the graph and reader from disagreeing.
 */
export function recommendedIdsFor(
  explore: ExploreNavigation | null,
  recommendations: Recommendation[],
): string[] {
  if (explore) return explore.topPickId ? [explore.topPickId] : [];
  return recommendations.map((recommendation) => recommendation.nodeId);
}

export function recommendationReasonsFor(
  explore: ExploreNavigation | null,
  recommendations: Recommendation[],
): Record<string, string> {
  if (explore) {
    const { topPickId, topPickReason } = explore;
    return topPickId && topPickReason ? { [topPickId]: topPickReason } : {};
  }
  return Object.fromEntries(
    recommendations.map((recommendation) => [recommendation.nodeId, recommendation.reason]),
  );
}
