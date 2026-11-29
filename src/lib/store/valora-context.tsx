'use client';

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react';
import { canonicalizeId, getSeedPack, resolveTopic } from '@/data/seeds';
import { BufferManager } from '@/lib/engine/buffer-manager';
import { recommendNext } from '@/lib/engine/recommender';
import type { GraphState, LearnerState, Mode, Stream } from '@/lib/types';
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

export function ValoraProvider({ children }: { children: React.ReactNode }) {
  const graph = useSyncExternalStore(subscribe, getGraphSnapshot, getServerGraphSnapshot);
  const learner = useSyncExternalStore(subscribe, getLearnerSnapshot, getServerLearnerSnapshot);
  const hydrated = useSyncExternalStore(subscribe, getHydratedSnapshot, getServerHydratedSnapshot);

  const startJourney = useCallback((stream: Stream, mode: Mode, topic?: string | null) => {
    const pack = getSeedPack(stream, mode);
    const resolved = resolveTopic(topic, stream, mode) ?? pack.nodes[0];
    const canonical = canonicalizeId(resolved?.id) ?? resolved?.id ?? pack.entryNodeId;
    const manager = new BufferManager(pack);
    const revealed = manager.hydrate(canonical);
    const current = getLearnerSnapshot();

    persistGraph({
      version: 1,
      stream,
      mode,
      activeNodeId: canonical,
      revealedNodeIds: revealed,
    });
    persistLearner({
      ...current,
      visitedNodeIds: Array.from(new Set([...current.visitedNodeIds, canonical])),
      familiarity: current.familiarity[canonical]
        ? current.familiarity
        : { ...current.familiarity, [canonical]: 'explored' },
    });
  }, []);

  const focusNode = useCallback((nodeId: string) => {
    const canonical = canonicalizeId(nodeId) ?? nodeId;
    const currentGraph = getGraphSnapshot();

    if (currentGraph.stream) {
      const pack = getSeedPack(currentGraph.stream, currentGraph.mode);
      const manager = new BufferManager(pack);
      if (currentGraph.mode === 'explore' && currentGraph.revealedNodeIds.length > 0) {
        manager.restore(currentGraph.revealedNodeIds);
      }
      const revealed = manager.advance(canonical);
      persistGraph({ ...currentGraph, activeNodeId: canonical, revealedNodeIds: revealed });
    }

    const currentLearner = getLearnerSnapshot();
    persistLearner({
      ...currentLearner,
      visitedNodeIds: Array.from(new Set([...currentLearner.visitedNodeIds, canonical])),
      familiarity: currentLearner.familiarity[canonical]
        ? currentLearner.familiarity
        : { ...currentLearner.familiarity, [canonical]: 'explored' },
    });
  }, []);

  const markUnderstood = useCallback(
    (nodeId: string): string | null => {
      const canonical = canonicalizeId(nodeId) ?? nodeId;
      const currentGraph = getGraphSnapshot();
      const currentLearner = getLearnerSnapshot();
      const understoodLearner: LearnerState = {
        ...currentLearner,
        familiarity: { ...currentLearner.familiarity, [canonical]: 'understood' },
        visitedNodeIds: Array.from(new Set([...currentLearner.visitedNodeIds, canonical])),
      };

      if (!currentGraph.stream) {
        persistLearner(understoodLearner);
        return null;
      }

      const pack = getSeedPack(currentGraph.stream, currentGraph.mode);
      const next = recommendNext(pack, canonical, understoodLearner, { limit: 1 })[0];
      if (!next) {
        persistLearner(understoodLearner);
        return null;
      }

      const finalLearner: LearnerState = {
        ...understoodLearner,
        visitedNodeIds: Array.from(new Set([...understoodLearner.visitedNodeIds, next.nodeId])),
        familiarity: understoodLearner.familiarity[next.nodeId]
          ? understoodLearner.familiarity
          : { ...understoodLearner.familiarity, [next.nodeId]: 'explored' },
      };
      const manager = new BufferManager(pack);
      if (currentGraph.mode === 'explore' && currentGraph.revealedNodeIds.length > 0) {
        manager.restore(currentGraph.revealedNodeIds);
      }
      persistGraph({
        ...currentGraph,
        activeNodeId: next.nodeId,
        revealedNodeIds: manager.advance(next.nodeId),
      });
      persistLearner(finalLearner);
      return next.nodeId;
    },
    [],
  );

  const toggleBookmark = useCallback((nodeId: string) => {
    const canonical = canonicalizeId(nodeId) ?? nodeId;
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
