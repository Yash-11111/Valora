'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { canonicalizeId, getSeedPack, resolveTopic } from '@/data/seeds';
import { BufferManager } from '@/lib/engine/buffer-manager';
import { recommendNext } from '@/lib/engine/recommender';
import {
  graphStateSchema,
  learnerStateSchema,
  type GraphState,
  type LearnerState,
  type Mode,
  type Stream,
} from '@/lib/types';

const GRAPH_KEY = 'valora:graph:v1';
const LEARNER_KEY = 'valora:learner:v1';

const DEFAULT_LEARNER: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

const DEFAULT_GRAPH: GraphState = {
  version: 1,
  stream: null,
  mode: 'explore',
  activeNodeId: null,
  revealedNodeIds: [],
};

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

function readStored<T>(key: string, schema: { parse: (value: unknown) => T }, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return schema.parse(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

export function ValoraProvider({ children }: { children: React.ReactNode }) {
  const [graph, setGraph] = useState<GraphState>(DEFAULT_GRAPH);
  const [learner, setLearner] = useState<LearnerState>(DEFAULT_LEARNER);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setGraph(readStored(GRAPH_KEY, graphStateSchema, DEFAULT_GRAPH));
    setLearner(readStored(LEARNER_KEY, learnerStateSchema, DEFAULT_LEARNER));
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(GRAPH_KEY, JSON.stringify(graph));
    } catch {
      /* Storage may be unavailable in private browsing; state still works in memory. */
    }
  }, [graph, hydrated]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(LEARNER_KEY, JSON.stringify(learner));
    } catch {
      /* Storage may be unavailable in private browsing; state still works in memory. */
    }
  }, [learner, hydrated]);

  const startJourney = useCallback((stream: Stream, mode: Mode, topic?: string | null) => {
    const pack = getSeedPack(stream, mode);
    const resolved = resolveTopic(topic, stream, mode) ?? pack.nodes[0];
    const canonical = canonicalizeId(resolved?.id) ?? resolved?.id ?? pack.entryNodeId;
    const manager = new BufferManager(pack);
    const revealed = manager.hydrate(canonical);

    setGraph({
      version: 1,
      stream,
      mode,
      activeNodeId: canonical,
      revealedNodeIds: revealed,
    });
    setLearner((current) => ({
      ...current,
      visitedNodeIds: Array.from(new Set([...current.visitedNodeIds, canonical])),
      familiarity: current.familiarity[canonical]
        ? current.familiarity
        : { ...current.familiarity, [canonical]: 'explored' },
    }));
  }, []);

  const focusNode = useCallback((nodeId: string) => {
    const canonical = canonicalizeId(nodeId) ?? nodeId;
    setGraph((current) => {
      if (!current.stream) return current;
      const pack = getSeedPack(current.stream, current.mode);
      const manager = new BufferManager(pack);
      const revealed = manager.advance(canonical);
      return { ...current, activeNodeId: canonical, revealedNodeIds: revealed };
    });
    setLearner((current) => ({
      ...current,
      visitedNodeIds: Array.from(new Set([...current.visitedNodeIds, canonical])),
      familiarity: current.familiarity[canonical]
        ? current.familiarity
        : { ...current.familiarity, [canonical]: 'explored' },
    }));
  }, []);

  const markUnderstood = useCallback(
    (nodeId: string): string | null => {
      const canonical = canonicalizeId(nodeId) ?? nodeId;
      const nextLearner = {
        ...learner,
        familiarity: { ...learner.familiarity, [canonical]: 'understood' as const },
        visitedNodeIds: Array.from(new Set([...learner.visitedNodeIds, canonical])),
      };
      setLearner(nextLearner);

      if (!graph.stream) return null;
      const pack = getSeedPack(graph.stream, graph.mode);
      const next = recommendNext(pack, canonical, nextLearner, { limit: 1 })[0];
      if (!next) return null;

      const manager = new BufferManager(pack);
      setGraph((current) => ({
        ...current,
        activeNodeId: next.nodeId,
        revealedNodeIds: manager.advance(next.nodeId),
      }));
      return next.nodeId;
    },
    [graph.mode, graph.stream, learner],
  );

  const toggleBookmark = useCallback((nodeId: string) => {
    const canonical = canonicalizeId(nodeId) ?? nodeId;
    setLearner((current) => ({
      ...current,
      bookmarkedNodeIds: current.bookmarkedNodeIds.includes(canonical)
        ? current.bookmarkedNodeIds.filter((id) => id !== canonical)
        : [...current.bookmarkedNodeIds, canonical],
    }));
  }, []);

  const setPaperMode = useCallback((value: boolean) => {
    setLearner((current) => ({ ...current, paperMode: value }));
  }, []);

  const resetJourney = useCallback(() => {
    setGraph(DEFAULT_GRAPH);
    setLearner(DEFAULT_LEARNER);
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(GRAPH_KEY);
      window.localStorage.removeItem(LEARNER_KEY);
    }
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
