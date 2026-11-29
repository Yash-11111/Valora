import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getSeedPack } from '@/data/seeds';

type StorageModule = typeof import('./valora-storage');

let storage: StorageModule;
let unsubscribe: (() => void) | undefined;

beforeEach(async () => {
  vi.resetModules();
  window.localStorage.clear();
  storage = await import('./valora-storage');
});

afterEach(() => {
  unsubscribe?.();
  unsubscribe = undefined;
});

describe('storage hardening', () => {
  it('removes corrupt JSON and invalid schema versions, then falls back to defaults', () => {
    window.localStorage.setItem(storage.GRAPH_KEY, '{not json');
    window.localStorage.setItem(storage.LEARNER_KEY, JSON.stringify({ version: 99 }));

    expect(storage.getGraphSnapshot()).toEqual(storage.DEFAULT_GRAPH);
    expect(storage.getLearnerSnapshot()).toEqual(storage.DEFAULT_LEARNER);
    expect(window.localStorage.getItem(storage.GRAPH_KEY)).toBeNull();
    expect(window.localStorage.getItem(storage.LEARNER_KEY)).toBeNull();
  });

  it('prunes unknown IDs from valid records and writes the cleaned value back', () => {
    const knownId = getSeedPack('science', 'explore').nodes[0].id;
    const virtualId = 'cluster:science:1-foundations';
    window.localStorage.setItem(
      storage.GRAPH_KEY,
      JSON.stringify({
        ...storage.DEFAULT_GRAPH,
        stream: 'science',
        activeNodeId: 'ghost:missing',
        revealedNodeIds: [knownId, 'ghost:missing', virtualId, knownId],
      }),
    );
    window.localStorage.setItem(
      storage.LEARNER_KEY,
      JSON.stringify({
        ...storage.DEFAULT_LEARNER,
        visitedNodeIds: [knownId, 'ghost:missing', knownId],
        bookmarkedNodeIds: ['stream:science'],
        familiarity: { [knownId]: 'explored', 'ghost:missing': 'understood' },
        paperMode: true,
      }),
    );

    const graph = storage.getGraphSnapshot();
    expect(graph.activeNodeId).toBeNull();
    expect(graph.revealedNodeIds).toEqual([knownId, virtualId]);

    const learner = storage.getLearnerSnapshot();
    expect(learner.visitedNodeIds).toEqual([knownId]);
    expect(learner.bookmarkedNodeIds).toEqual([]);
    expect(learner.familiarity).toEqual({ [knownId]: 'explored' });
    expect(learner.paperMode).toBe(true);

    expect(JSON.parse(window.localStorage.getItem(storage.GRAPH_KEY)!).revealedNodeIds).toEqual([
      knownId,
      virtualId,
    ]);
    expect(JSON.parse(window.localStorage.getItem(storage.LEARNER_KEY)!).visitedNodeIds).toEqual([
      knownId,
    ]);
  });

  it('does not notify subscribers for unchanged values', () => {
    const listener = vi.fn();
    unsubscribe = storage.subscribe(listener);

    storage.persistGraph({ ...storage.DEFAULT_GRAPH });
    storage.persistLearner({ ...storage.DEFAULT_LEARNER });
    expect(listener).not.toHaveBeenCalled();

    storage.persistGraph({ ...storage.DEFAULT_GRAPH, stream: 'science' });
    expect(listener).toHaveBeenCalledTimes(1);

    storage.persistLearner({ ...storage.DEFAULT_LEARNER, paperMode: true });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('ignores unrelated storage events and equal cross-tab writes', () => {
    const listener = vi.fn();
    unsubscribe = storage.subscribe(listener);

    window.dispatchEvent(new StorageEvent('storage', { key: 'some:other:key' }));
    expect(listener).not.toHaveBeenCalled();

    window.localStorage.setItem(storage.GRAPH_KEY, JSON.stringify(storage.DEFAULT_GRAPH));
    window.dispatchEvent(new StorageEvent('storage', { key: storage.GRAPH_KEY }));
    expect(listener).not.toHaveBeenCalled();

    const changed = { ...storage.DEFAULT_GRAPH, stream: 'history' as const };
    window.localStorage.setItem(storage.GRAPH_KEY, JSON.stringify(changed));
    window.dispatchEvent(new StorageEvent('storage', { key: storage.GRAPH_KEY }));
    expect(listener).toHaveBeenCalledTimes(1);
    expect(storage.getGraphSnapshot()).toEqual(changed);
  });
});
