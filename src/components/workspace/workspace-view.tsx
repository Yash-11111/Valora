'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Compass, Layers, RotateCcw } from 'lucide-react';
import { canonicalizeId, getSeedPack, normalizeTitle, resolveTopic } from '@/data/seeds';
import { BufferManager } from '@/lib/engine/buffer-manager';
import { ExploreTree, type ExploreNavigation } from '@/lib/engine/explore-tree';
import { computeLayout } from '@/lib/engine/layout';
import { recommendNext } from '@/lib/engine/recommender';
import { useValora } from '@/lib/store/valora-context';
import {
  modeSchema,
  STREAM_ACCENTS,
  streamSchema,
  workspaceParamsSchema,
  type LearnerState,
} from '@/lib/types';
import type { DisplayEdge, DisplayNode, Mode, Stream } from '@/lib/types';
import { ValoraLogo } from '@/components/brand/valora-logo';
import { DeepDiveReader } from './deep-dive-reader';
import { ExploreReader } from './explore-reader';
import { KnowledgeGraph } from './knowledge-graph';

type DeepDiveView = 'graph' | 'reader';

interface DerivedView {
  pack: ReturnType<typeof getSeedPack>;
  displayNodes: DisplayNode[];
  displayEdges: DisplayEdge[];
  layout: ReturnType<typeof computeLayout>;
  activeNode: ReturnType<typeof getSeedPack>['nodes'][number] | null;
  activeNodeId: string;
  recommendations: Array<{ nodeId: string; score: number; reason: string }>;
  visitedCount: number;
  explore: ExploreNavigation | null;
}

const DEFAULT_STREAM: Stream = 'psychology';
const DEFAULT_MODE: Mode = 'explore';
const EMPTY_LEARNER: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

function workspaceHref(stream: Stream, mode: Mode, topic?: string | null): string {
  const params = new URLSearchParams({ stream, mode });
  if (topic) params.set('topic', topic);
  return `/workspace?${params.toString()}`;
}

function resolveTopicRequest(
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

export function WorkspaceView() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const streamParam = searchParams.get('stream');
  const modeParam = searchParams.get('mode');
  const topicParam = searchParams.get('topic');

  const {
    graph,
    learner,
    hydrated,
    startJourney,
    focusNode,
    markUnderstood,
    toggleBookmark,
    setPaperMode,
    resetJourney,
  } = useValora();
  const [deepDiveView, setDeepDiveView] = useState<DeepDiveView>('graph');
  const appliedNavigationRef = useRef<string | null>(null);

  const paramsValid = useMemo(
    () =>
      workspaceParamsSchema.safeParse({
        stream: streamParam ?? undefined,
        mode: modeParam ?? undefined,
        topic: topicParam ?? undefined,
      }).success,
    [streamParam, modeParam, topicParam],
  );
  const requestedStream = streamSchema.safeParse(streamParam ?? undefined);
  const requestedMode = modeSchema.safeParse(modeParam ?? undefined);
  const stream: Stream = requestedStream.success
    ? requestedStream.data
    : (graph.stream ?? DEFAULT_STREAM);
  const mode: Mode = requestedMode.success ? requestedMode.data : (graph.mode ?? DEFAULT_MODE);
  const topicRequest = useMemo(
    () => resolveTopicRequest(topicParam, stream, mode),
    [topicParam, stream, mode],
  );
  const needsJourney = !graph.stream || graph.stream !== stream || graph.mode !== mode;
  const navigationKey = `${stream}|${mode}|${topicRequest ?? ''}`;

  useEffect(() => {
    if (!hydrated || appliedNavigationRef.current === navigationKey) return;
    appliedNavigationRef.current = navigationKey;

    if (needsJourney) {
      startJourney(stream, mode, topicRequest);
      return;
    }
    if (topicRequest && topicRequest !== graph.activeNodeId) {
      focusNode(topicRequest);
    }
  }, [
    hydrated,
    navigationKey,
    needsJourney,
    stream,
    mode,
    topicRequest,
    graph.activeNodeId,
    startJourney,
    focusNode,
  ]);

  // Only the fields used by layout/scoring belong here; paper/bookmark toggles
  // must not invalidate the 260-tick layout or trigger another fitView.
  const learningState = useMemo<LearnerState>(
    () => ({
      version: 1,
      visitedNodeIds: learner.visitedNodeIds,
      bookmarkedNodeIds: [],
      familiarity: learner.familiarity,
      paperMode: false,
    }),
    [learner.visitedNodeIds, learner.familiarity],
  );

  const derived = useMemo<DerivedView | null>(() => {
    const pack = getSeedPack(stream, mode);
    const visitedCount = pack.nodes.filter((node) =>
      learningState.visitedNodeIds.includes(node.id),
    ).length;

    if (mode === 'explore') {
      const tree = new ExploreTree(pack, learningState);
      const explore = tree.navigate(graph.activeNodeId);
      const activeNode = pack.nodes.find((node) => node.id === explore.centerId) ?? null;
      const layout = computeLayout(mode, explore.nodes, explore.edges, explore.centerId);
      return {
        pack,
        displayNodes: explore.nodes,
        displayEdges: explore.edges,
        layout,
        activeNode,
        activeNodeId: explore.centerId,
        recommendations: activeNode
          ? recommendNext(pack, activeNode.id, learningState, { limit: 3 })
          : [],
        visitedCount,
        explore,
      };
    }

    const manager = new BufferManager(pack);
    const useStored =
      graph.stream === stream && graph.mode === mode && graph.revealedNodeIds.length > 0;
    const revealedIds = useStored
      ? graph.revealedNodeIds
      : manager.hydrate(graph.activeNodeId ?? undefined);
    const allowed = new Set(revealedIds);
    const nodes = pack.nodes.filter((node) => allowed.has(node.id));
    const edges = pack.edges.filter((edge) => allowed.has(edge.source) && allowed.has(edge.target));
    const selectedId =
      (graph.stream === stream && graph.activeNodeId && allowed.has(graph.activeNodeId)
        ? graph.activeNodeId
        : null) ?? pack.entryNodeId;
    const activeNode = pack.nodes.find((node) => node.id === selectedId) ?? pack.nodes[0];
    const activeNodeId = activeNode?.id ?? pack.entryNodeId;
    const displayNodes: DisplayNode[] = nodes.map((node) => ({
      id: node.id,
      title: node.title,
      summary: node.summary,
      pillar: node.pillar,
      difficulty: node.difficulty,
      stream: node.stream,
      kind: 'topic',
    }));
    const displayEdges: DisplayEdge[] = edges.map((edge) => ({ ...edge, role: 'primary' }));
    const layout = computeLayout(mode, displayNodes, displayEdges, activeNodeId);

    return {
      pack,
      displayNodes,
      displayEdges,
      layout,
      activeNode: activeNode ?? null,
      activeNodeId,
      recommendations: activeNode
        ? recommendNext(pack, activeNode.id, learningState, { limit: 3 })
        : [],
      visitedCount,
      explore: null,
    };
  }, [
    stream,
    mode,
    learningState,
    graph.stream,
    graph.mode,
    graph.revealedNodeIds,
    graph.activeNodeId,
  ]);

  const handleStudy = useCallback(() => {
    if (!derived) return;
    const topicId = derived.activeNode?.id ?? packEntryId(derived);
    router.push(workspaceHref(stream, 'deep-dive', topicId));
  }, [derived, router, stream]);

  const handleModeChange = useCallback(
    (nextMode: Mode) => {
      if (!derived || nextMode === mode) return;
      const topicId = derived.activeNode?.id ?? packEntryId(derived);
      router.push(workspaceHref(stream, nextMode, topicId));
    },
    [derived, mode, router, stream],
  );

  const canonicalTopic =
    derived?.activeNodeId ?? getSeedPack(stream, mode).entryNodeId;

  useEffect(() => {
    if (!hydrated) return;
    if (
      !paramsValid ||
      streamParam !== stream ||
      modeParam !== mode ||
      topicParam !== canonicalTopic
    ) {
      router.replace(workspaceHref(stream, mode, canonicalTopic), { scroll: false });
    }
  }, [
    hydrated,
    paramsValid,
    streamParam,
    modeParam,
    topicParam,
    stream,
    mode,
    canonicalTopic,
    router,
  ]);

  const enrichedRecommendations = useMemo(
    () =>
      (derived?.recommendations ?? []).map((rec) => ({
        ...rec,
        title: derived?.pack.nodes.find((node) => node.id === rec.nodeId)?.title,
      })),
    [derived?.recommendations, derived?.pack],
  );
  const recommendationReasons = useMemo(() => {
    if (!derived) return {};
    if (derived.explore) {
      const { topPickId, topPickReason } = derived.explore;
      return topPickId && topPickReason ? { [topPickId]: topPickReason } : {};
    }
    return Object.fromEntries(
      derived.recommendations.map((rec) => [rec.nodeId, rec.reason]),
    );
  }, [derived]);
  const recommendedIds = useMemo(() => {
    if (!derived) return [];
    if (derived.explore) return derived.explore.topPickId ? [derived.explore.topPickId] : [];
    return derived.recommendations.map((rec) => rec.nodeId);
  }, [derived]);

  if (!derived) {
    return (
      <main className="valora-dot-grid flex min-h-screen flex-col items-center justify-center gap-5 px-6 text-center">
        <h1 className="text-2xl font-semibold">That journey isn’t bundled.</h1>
        <p className="text-muted max-w-md text-sm">
          Pick one of the four streams from the dashboard to begin.
        </p>
        <Link href="/" className="border-psych text-psych rounded-xl border px-4 py-2 text-sm">
          Back to dashboard
        </Link>
      </main>
    );
  }

  const accent = STREAM_ACCENTS[stream];
  const {
    pack,
    displayNodes,
    displayEdges,
    layout,
    activeNode,
    activeNodeId,
    visitedCount,
    explore,
  } = derived;

  const graphPanel = (
    <div className="relative h-full w-full min-h-0">
      <KnowledgeGraph
        stream={stream}
        mode={mode}
        nodes={displayNodes}
        edges={displayEdges}
        layout={layout}
        activeNodeId={activeNodeId}
        recommendedIds={recommendedIds}
        recommendationReasons={recommendationReasons}
        familiarity={learner.familiarity}
        breadcrumbs={explore?.breadcrumbs}
        topPickId={explore?.topPickId}
        onNodeClick={focusNode}
        onBreadcrumbClick={focusNode}
      />
    </div>
  );

  return (
    <main className="flex h-[100dvh] min-h-0 flex-col overflow-hidden bg-canvas">
      <header className="border-line flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b px-3 py-2 sm:h-16 sm:flex-nowrap sm:px-5 sm:py-0">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            href="/"
            aria-label="VALORA home"
            className="text-muted hover:text-ink -ml-1 flex min-h-[44px] shrink-0 items-center gap-2 rounded-lg px-1"
          >
            <ValoraLogo size={30} decorative />
            <span className="hidden text-sm font-bold tracking-[0.18em] sm:inline">VALORA</span>
          </Link>
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: accent }} />
              <span className="truncate text-sm font-semibold">
                {stream[0].toUpperCase() + stream.slice(1)}
              </span>
            </div>
            <p className="text-muted truncate text-[11px] tabular-nums">
              <span className="text-ink font-semibold">{visitedCount}</span> / {pack.nodes.length} explored
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div
            role="group"
            aria-label="Learning mode"
            className="border-line flex items-center rounded-xl border bg-panel/70 p-0.5"
          >
            {(
              [
                { id: 'explore' as Mode, label: 'Explore', Icon: Compass },
                { id: 'deep-dive' as Mode, label: 'Deep Dive', Icon: Layers },
              ]
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => handleModeChange(id)}
                aria-label={`Switch to ${label} mode`}
                aria-pressed={mode === id}
                className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors sm:min-h-[38px] sm:px-3 ${
                  mode === id ? 'bg-line/80 text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden />
                <span className="hidden min-[400px]:inline">{label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              resetJourney();
              router.push('/');
            }}
            aria-label="Reset journey"
            className="border-line text-muted hover:text-ink flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors sm:min-h-[38px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            <span className="hidden sm:inline">Reset</span>
          </button>
        </div>
      </header>

      {mode === 'deep-dive' ? (
        <>
          <div className="border-line flex shrink-0 items-center gap-1 border-b px-3 py-2 lg:hidden">
            {(
              [
                { id: 'graph' as DeepDiveView, label: 'Graph View' },
                { id: 'reader' as DeepDiveView, label: 'Study Reader' },
              ]
            ).map(({ id, label }) => (
              <button
                key={id}
                type="button"
                onClick={() => setDeepDiveView(id)}
                aria-pressed={deepDiveView === id}
                className={`min-h-[44px] flex-1 rounded-lg px-3 text-xs font-semibold transition-colors ${
                  deepDiveView === id ? 'bg-line/80 text-ink' : 'text-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-2">
            <div
              className={`${deepDiveView === 'graph' ? 'flex' : 'hidden'} h-full w-full min-h-0 lg:flex`}
            >
              {graphPanel}
            </div>
            <div
              className={`${deepDiveView === 'reader' ? 'flex' : 'hidden'} h-full w-full min-h-0 border-line lg:flex lg:border-l`}
            >
              <DeepDiveReader
                key={activeNodeId}
                node={activeNode!}
                stream={stream}
                recommendations={enrichedRecommendations}
                visitedCount={visitedCount}
                totalCount={pack.nodes.length}
                paperMode={learner.paperMode}
                bookmarked={learner.bookmarkedNodeIds.includes(activeNodeId)}
                onTogglePaper={() => setPaperMode(!learner.paperMode)}
                onToggleBookmark={() => toggleBookmark(activeNodeId)}
                onFocus={focusNode}
                onMarkUnderstood={() => markUnderstood(activeNodeId)}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">{graphPanel}</div>
          <ExploreReader
            key={explore?.centerId ?? activeNodeId}
            center={displayNodes[0]}
            topic={activeNode}
            level={explore?.level ?? 0}
            childNodes={displayNodes.slice(1)}
            topPickId={explore?.topPickId}
            isLeaf={explore?.isLeaf ?? false}
            stream={stream}
            recommendations={enrichedRecommendations}
            visitedCount={visitedCount}
            totalCount={pack.nodes.length}
            paperMode={learner.paperMode}
            bookmarked={learner.bookmarkedNodeIds.includes(activeNodeId)}
            onTogglePaper={() => setPaperMode(!learner.paperMode)}
            onToggleBookmark={() => toggleBookmark(activeNodeId)}
            onFocus={focusNode}
            onStudy={handleStudy}
          />
        </div>
      )}
    </main>
  );
}

function packEntryId(derived: DerivedView): string {
  return derived.pack.entryNodeId;
}
