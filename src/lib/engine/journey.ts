import { canonicalizeId, getSeedPack, normalizeTitle, resolveTopic, type AliasScope } from '@/data/seeds';
import { ExploreTree } from './explore-tree';
import type { GraphState, LearnerState, Mode, Stream } from '@/lib/types';

const EMPTY_LEARNER: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

export function workspaceHref(stream: Stream, mode: Mode, topic?: string | null): string {
  const params = new URLSearchParams({ stream, mode });
  if (topic) params.set('topic', topic);
  return `/workspace?${params.toString()}`;
}

/**
 * Resolves an explicit `?topic=` navigation request against the requested pack.
 * Returns null for unknown topics so the URL can be canonicalized instead of
 * silently jumping to an unrelated node.
 */
export function resolveTopicRequest(
  topic: string | null,
  stream: Stream,
  mode: Mode,
): string | null {
  if (!topic) return null;
  const pack = getSeedPack(stream, mode);

  if (mode === 'explore') {
    const tree = new ExploreTree(pack, EMPTY_LEARNER);
    if (tree.isStreamRoot(topic) || tree.isCluster(topic)) return topic;
  }

  const scoped = canonicalizeId(topic, { stream, mode });
  if (scoped && pack.nodes.some((node) => node.id === scoped)) return scoped;

  const normalized = normalizeTitle(topic);
  const byTitle = pack.nodes.find((node) => normalizeTitle(node.title) === normalized);
  if (byTitle) return byTitle.id;

  // A canonical ID from another mode is an explicit cross-mode navigation request.
  if (scoped && canonicalizeId(scoped) === scoped) {
    return resolveTopic(scoped, stream, mode)?.id ?? null;
  }
  return null;
}

export function shouldStartJourney(
  graph: Pick<GraphState, 'stream' | 'mode'>,
  stream: Stream,
  mode: Mode,
): boolean {
  return !graph.stream || graph.stream !== stream || graph.mode !== mode;
}

export function journeyNavigationKey(stream: Stream, mode: Mode, topic: string | null): string {
  return `${stream}|${mode}|${topic ?? ''}`;
}

export type JourneyAction =
  | { type: 'start'; stream: Stream; mode: Mode; topic: string | null }
  | { type: 'focus'; nodeId: string }
  | { type: 'none' };

/**
 * Pure reconciliation of URL params against persisted state. A topic on the
 * same journey is a focus change (revealed nodes stay merged); a different
 * stream or mode starts a new journey.
 */
export function planJourney(
  graph: GraphState,
  stream: Stream,
  mode: Mode,
  topicRequest: string | null,
): JourneyAction {
  if (shouldStartJourney(graph, stream, mode)) {
    return { type: 'start', stream, mode, topic: topicRequest };
  }
  if (topicRequest && topicRequest !== graph.activeNodeId) {
    return { type: 'focus', nodeId: topicRequest };
  }
  return { type: 'none' };
}

export function graphScope(graph: Pick<GraphState, 'stream' | 'mode'>): AliasScope | undefined {
  return graph.stream ? { stream: graph.stream, mode: graph.mode } : undefined;
}
