'use client';

import { useCallback, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, RotateCcw } from 'lucide-react';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { getSeedPack, resolveTopic } from '@/data/seeds';
import { BufferManager } from '@/lib/engine/buffer-manager';
import { computeLayout } from '@/lib/engine/layout';
import { recommendNext } from '@/lib/engine/recommender';
import { useValora } from '@/lib/store/valora-context';
import { isMode, isStream, STREAM_ACCENTS } from '@/lib/types';
import type { Mode, Stream } from '@/lib/types';
import { DeepDiveReader } from './deep-dive-reader';
import { ExploreReader } from './explore-reader';
import { KnowledgeGraph } from './knowledge-graph';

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

  const paramsKey = `${streamParam ?? ''}|${modeParam ?? ''}|${topicParam ?? ''}`;

  useEffect(() => {
    if (!hydrated || !isStream(streamParam) || !isMode(modeParam)) return;
    startJourney(streamParam, modeParam, topicParam);
  }, [hydrated, paramsKey, streamParam, modeParam, topicParam, startJourney]);

  const stream: Stream | null = isStream(streamParam) ? streamParam : graph.stream;
  const mode: Mode = isMode(modeParam) ? modeParam : graph.mode;

  const derived = useMemo(() => {
    if (!stream) return null;
    const pack = getSeedPack(stream, mode);
    const topicNode = resolveTopic(topicParam, stream, mode);
    const manager = new BufferManager(pack);
    const useStored =
      graph.stream === stream && graph.mode === mode && graph.revealedNodeIds.length > 0;
    const revealedIds = useStored ? graph.revealedNodeIds : manager.hydrate(topicNode?.id);
    const allowed = new Set(revealedIds);
    const nodes = pack.nodes.filter((node) => allowed.has(node.id));
    const edges = pack.edges.filter((edge) => allowed.has(edge.source) && allowed.has(edge.target));
    const layout = computeLayout(mode, nodes, edges);
    const activeNodeId =
      (graph.stream === stream && graph.activeNodeId && allowed.has(graph.activeNodeId)
        ? graph.activeNodeId
        : null) ??
      topicNode?.id ??
      pack.entryNodeId;
    const activeNode = pack.nodes.find((node) => node.id === activeNodeId) ?? pack.nodes[0];
    const recommendations = activeNode
      ? recommendNext(pack, activeNode.id, learner, { limit: 3 })
      : [];
    const visitedCount = pack.nodes.filter((node) => learner.visitedNodeIds.includes(node.id)).length;

    return { pack, nodes, edges, layout, activeNode, recommendations, visitedCount };
  }, [stream, mode, topicParam, graph.stream, graph.mode, graph.revealedNodeIds, graph.activeNodeId, learner]);

  const handleStudy = useCallback(() => {
    if (!derived || !stream) return;
    const params = new URLSearchParams({
      stream,
      mode: 'deep-dive',
      topic: derived.activeNode.id,
    });
    router.push(`/workspace?${params.toString()}`);
  }, [derived, router, stream]);

  if (!stream || !derived) {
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
  const { pack, nodes, edges, layout, activeNode, recommendations, visitedCount } = derived;
  const enrichedRecommendations = recommendations.map((rec) => ({
    ...rec,
    title: pack.nodes.find((node) => node.id === rec.nodeId)?.title,
  }));

  return (
    <main className="flex h-screen min-h-0 flex-col overflow-hidden bg-canvas">
      <header className="border-line flex h-16 shrink-0 items-center justify-between border-b px-5">
        <div className="flex min-w-0 items-center gap-4">
          <Link href="/" aria-label="Back to dashboard" className="text-muted hover:text-ink shrink-0">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: accent }} />
              <span className="truncate text-sm font-semibold">{stream[0].toUpperCase() + stream.slice(1)}</span>
              <span className="text-muted text-xs">/ {mode === 'deep-dive' ? 'Deep Dive' : 'Explore'}</span>
            </div>
            <p className="text-muted truncate text-[11px]">
              {nodes.length} nodes in view · {visitedCount}/{pack.nodes.length} explored
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetJourney();
              router.push('/');
            }}
            className="border-line text-muted hover:text-ink flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-xs transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden />
            New journey
          </button>
          <SignOutButton />
        </div>
      </header>

      {mode === 'deep-dive' ? (
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
          <div className="relative h-full w-full min-h-0">
            <KnowledgeGraph
              stream={stream}
              mode={mode}
              nodes={nodes}
              edges={edges}
              layout={layout}
              activeNodeId={activeNode.id}
              recommendedIds={recommendations.map((rec) => rec.nodeId)}
              familiarity={learner.familiarity}
              onNodeClick={focusNode}
            />
          </div>
          <div className="border-line h-full w-full min-h-0 border-l">
            <DeepDiveReader
              node={activeNode}
              stream={stream}
              recommendations={enrichedRecommendations}
              visitedCount={visitedCount}
              totalCount={pack.nodes.length}
              paperMode={learner.paperMode}
              bookmarked={learner.bookmarkedNodeIds.includes(activeNode.id)}
              onTogglePaper={() => setPaperMode(!learner.paperMode)}
              onToggleBookmark={() => toggleBookmark(activeNode.id)}
              onFocus={focusNode}
              onMarkUnderstood={() => markUnderstood(activeNode.id)}
            />
          </div>
        </div>
      ) : (
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            <KnowledgeGraph
              stream={stream}
              mode={mode}
              nodes={nodes}
              edges={edges}
              layout={layout}
              activeNodeId={activeNode.id}
              recommendedIds={recommendations.map((rec) => rec.nodeId)}
              familiarity={learner.familiarity}
              onNodeClick={focusNode}
            />
          </div>
          <ExploreReader
            node={activeNode}
            stream={stream}
            recommendations={enrichedRecommendations}
            paperMode={learner.paperMode}
            bookmarked={learner.bookmarkedNodeIds.includes(activeNode.id)}
            onTogglePaper={() => setPaperMode(!learner.paperMode)}
            onToggleBookmark={() => toggleBookmark(activeNode.id)}
            onFocus={focusNode}
            onStudy={handleStudy}
          />
        </div>
      )}
    </main>
  );
}
