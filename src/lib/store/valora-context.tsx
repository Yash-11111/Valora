'use client';

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { canonicalizeId, getSeedPack, resolveTopic, type AliasScope } from '@/data/seeds';
import { BufferManager } from '@/lib/engine/buffer-manager';
import { ExploreTree, streamRootId } from '@/lib/engine/explore-tree';
import { recommendNext } from '@/lib/engine/recommender';
import type { GraphState, LearnerState, Mode, SeedPack, Stream } from '@/lib/types';
import {
  getGraphSnapshot,
  getHydratedSnapshot,
  getLearnerSnapshot,
  getServerGraphSnapshot,
  getServerHydratedSnapshot,
  getServerLearnerSnapshot,
  persistGraph,
  persistLearner,
  resetStoredJourney,
  subscribe,
} from './valora-storage';

interface ValoraContextValue {
  graph: GraphState;
  learner: LearnerState;
  hydrated: boolean;
  startJourney: (stream: Stream, mode: Mode, topic?: string | null) => void;
  focusNode: (nodeId: string) => void;
  markUnderstood: (nodeId: string) => string | null;
  toggleBookmark: (nodeId: string) => void;
  setPaperMode: (value: boolean) => void;
  resetJourney: () => void;
  recommendations: Array<{ nodeId: string; score: number; reason: string }>;
}

const ValoraContext = createContext<ValoraContextValue | null>(null);

function isSeedTopic(pack: SeedPack, nodeId: string): boolean {
  return pack.nodes.some((node) => node.id === nodeId);
}

function resolveNodeId(value: string, scope?: AliasScope): string {
  if (value.startsWith('cluster:') || value.startsWith('stream:')) return value;
  return canonicalizeId(value, scope) ?? value;
}

function graphScope(graph: GraphState): AliasScope | undefined {
  return graph.stream ? { stream: graph.stream, mode: graph.mode } : undefined;
}

function trackTopic(learner: LearnerState, nodeId: string): LearnerState {
  if (!nodeId || nodeId.startsWith('cluster:') || nodeId.startsWith('stream:')) return learner;
  return {
    ...learner,
    visitedNodeIds: Array.from(new Set([...learner.visitedNodeIds, nodeId])),
    familiarity: learner.familiarity[nodeId]
      ? learner.familiarity
      : { ...learner.familiarity, [nodeId]: 'explored' },
  };
}

function mergeRevealed(current: string[], next: string[], pack: SeedPack): string[] {
  const valid = new Set(pack.nodes.map((node) => node.id));
  return Array.from(new Set([...current, ...next])).filter((id) => valid.has(id));
}

export function ValoraProvider({ children }: { children: React.ReactNode }) {
  const graph = useSyncExternalStore(subscribe, getGraphSnapshot, getServerGraphSnapshot);
  const learner = useSyncExternalStore(subscribe, getLearnerSnapshot, getServerLearnerSnapshot);
  const hydrated = useSyncExternalStore(subscribe, getHydratedSnapshot, getServerHydratedSnapshot);

  const startJourney = useCallback((stream: Stream, mode: Mode, topic?: string | null) => {
    const pack = getSeedPack(stream, mode);
    const current = getLearnerSnapshot();
    const currentGraph = getGraphSnapshot();
    const manager = new BufferManager(pack);
    const scope: AliasScope = { stream, mode };
    const sameJourney = currentGraph.stream === stream && currentGraph.mode === mode;
    let activeNodeId: string;
    let nextRevealed: string[];

    if (mode === 'explore') {
      const tree = new ExploreTree(pack, current);
      const resolved = topic?.trim() ? resolveTopic(topic, stream, mode) : null;
      const canonical = resolved ? resolveNodeId(resolved.id, scope) : null;
      activeNodeId = canonical && tree.getClusterForTopic(canonical) ? canonical : streamRootId(stream);
      nextRevealed = tree.getRevealedTopicIds(activeNodeId);
    } else {
      const resolved = resolveTopic(topic, stream, mode) ?? pack.nodes[0];
      activeNodeId = resolveNodeId(resolved?.id ?? pack.entryNodeId, scope);
      nextRevealed = manager.hydrate(activeNodeId);
    }

    const revealed = sameJourney
      ? mergeRevealed(currentGraph.revealedNodeIds, nextRevealed, pack)
      : nextRevealed;

    persistGraph({
      version: 1,
      stream,
      mode,
      activeNodeId,
      revealedNodeIds: revealed,
    });
    persistLearner(trackTopic(current, activeNodeId));
  }, []);

  const focusNode = useCallback((nodeId: string) => {
    const currentGraph = getGraphSnapshot();
    const target = resolveNodeId(nodeId, graphScope(currentGraph));
    const currentLearner = getLearnerSnapshot();

    if (currentGraph.stream) {
      const pack = getSeedPack(currentGraph.stream, currentGraph.mode);

      if (currentGraph.mode === 'explore') {
        const tree = new ExploreTree(pack, currentLearner);
        const validTarget =
          tree.isStreamRoot(target) ||
          tree.isCluster(target) ||
          !!tree.getClusterForTopic(target);
        if (validTarget) {
          persistGraph({
            ...currentGraph,
            activeNodeId: target,
            revealedNodeIds: mergeRevealed(
              currentGraph.revealedNodeIds,
              tree.getRevealedTopicIds(target),
              pack,
            ),
          });
        }
      } else {
        const manager = new BufferManager(pack);
        if (currentGraph.revealedNodeIds.length > 0) {
          manager.restore(currentGraph.revealedNodeIds);
        }
        const revealed = manager.advance(target);
        persistGraph({ ...currentGraph, activeNodeId: target, revealedNodeIds: revealed });
      }
    }

    persistLearner(trackTopic(currentLearner, target));
  }, []);

  const markUnderstood = useCallback(
    (nodeId: string): string | null => {
      const currentGraph = getGraphSnapshot();
      if (!currentGraph.stream) return null;

      const scope: AliasScope = { stream: currentGraph.stream, mode: currentGraph.mode };
      const canonical = resolveNodeId(nodeId, scope);
      const currentLearner = getLearnerSnapshot();
      if (!isSeedTopic(getSeedPack(currentGraph.stream, currentGraph.mode), canonical)) {
        persistLearner(trackTopic(currentLearner, canonical));
        return null;
      }

      const understoodLearner: LearnerState = trackTopic(
        {
          ...currentLearner,
          familiarity: { ...currentLearner.familiarity, [canonical]: 'understood' },
        },
        canonical,
      );

      const pack = getSeedPack(currentGraph.stream, currentGraph.mode);
      const next = recommendNext(pack, canonical, understoodLearner, { limit: 1 })[0];
      if (!next) {
        persistLearner(understoodLearner);
        return null;
      }

      const finalLearner: LearnerState = trackTopic(understoodLearner, next.nodeId);
      let revealed = currentGraph.revealedNodeIds;
      if (currentGraph.mode === 'explore') {
        const tree = new ExploreTree(pack, finalLearner);
        revealed = mergeRevealed(
          revealed,
          tree.getRevealedTopicIds(next.nodeId),
          pack,
        );
      } else {
        const manager = new BufferManager(pack);
        if (currentGraph.revealedNodeIds.length > 0) {
          manager.restore(currentGraph.revealedNodeIds);
        }
        revealed = manager.advance(next.nodeId);
      }

      persistGraph({ ...currentGraph, activeNodeId: next.nodeId, revealedNodeIds: revealed });
      persistLearner(finalLearner);
      return next.nodeId;
    },
    [],
  );

  const toggleBookmark = useCallback((nodeId: string) => {
    const canonical = resolveNodeId(nodeId, graphScope(getGraphSnapshot()));
    const current = getLearnerSnapshot();
    persistLearner({
      ...current,
      bookmarkedNodeIds: current.bookmarkedNodeIds.includes(canonical)
        ? current.bookmarkedNodeIds.filter((id) => id !== canonical)
        : [...current.bookmarkedNodeIds, canonical],
    });
  }, []);

  const setPaperMode = useCallback((value: boolean) => {
    const current = getLearnerSnapshot();
    persistLearner({ ...current, paperMode: value });
  }, []);

  const resetJourney = useCallback(() => {
    resetStoredJourney();
  }, []);

  const recommendations = useMemo(() => {
    if (!graph.stream || !graph.activeNodeId) return [];
    const pack = getSeedPack(graph.stream, graph.mode);
    if (graph.mode === 'explore') {
      const tree = new ExploreTree(pack, learner);
      if (tree.isVirtualNode(graph.activeNodeId)) return [];
    }
    return recommendNext(pack, graph.activeNodeId, learner, { limit: 3 });
  }, [graph.stream, graph.mode, graph.activeNodeId, learner]);

  const value = useMemo<ValoraContextValue>(
    () => ({
      graph,
      learner,
      hydrated,
      startJourney,
      focusNode,
      markUnderstood,
      toggleBookmark,
      setPaperMode,
      resetJourney,
      recommendations,
    }),
    [
      graph,
      learner,
      hydrated,
      startJourney,
      focusNode,
      markUnderstood,
      toggleBookmark,
      setPaperMode,
      resetJourney,
      recommendations,
    ],
  );

  return <ValoraContext.Provider value={value}>{children}</ValoraContext.Provider>;
}

export function useValora(): ValoraContextValue {
  const context = useContext(ValoraContext);
  if (!context) throw new Error('useValora must be used inside <ValoraProvider>');
  return context;
}
