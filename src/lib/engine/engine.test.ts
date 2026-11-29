import { describe, expect, it } from 'vitest';
import { getSeedPack } from '@/data/seeds';
import type { LearnerState, SeedPack } from '@/lib/types';

import { BUFFER_SIZE, BufferManager } from './buffer-manager';
import { computeLayout } from './layout';
import { recommendNext } from './recommender';

const cleanLearner: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

function withFamiliarity(nodeId: string, level: 'unseen' | 'explored' | 'understood'): LearnerState {
  return { ...cleanLearner, familiarity: { [nodeId]: level } };
}

describe('recommender', () => {
  const pack = getSeedPack('science', 'deep-dive');

  it('returns 2-3 deterministic recommendations with nodeId, score and reason', () => {
    const first = recommendNext(pack, pack.entryNodeId, cleanLearner, { limit: 3 });
    const second = recommendNext(pack, pack.entryNodeId, cleanLearner, { limit: 3 });

    expect(first).toHaveLength(3);
    expect(first).toEqual(second);
    for (const rec of first) {
      expect(rec.nodeId).not.toBe(pack.entryNodeId);
      expect(rec.score).toBeGreaterThan(0);
      expect(rec.reason.length).toBeGreaterThan(3);
      expect(pack.nodes.some((node) => node.id === rec.nodeId)).toBe(true);
    }
  });

  it('ranks the natural next step from the curriculum near the top', () => {
    const recs = recommendNext(pack, pack.entryNodeId, cleanLearner, { limit: 5 });
    const ids = recs.map((rec) => rec.nodeId);
    expect(ids).toContain('science:measurement-and-units');
  });

  it('penalizes understood nodes more than explored and unseen nodes', () => {
    const target = 'science:measurement-and-units';
    const base = recommendNext(pack, pack.entryNodeId, cleanLearner, { limit: 40 });
    const understood = recommendNext(pack, pack.entryNodeId, withFamiliarity(target, 'understood'), {
      limit: 40,
    });
    const explored = recommendNext(pack, pack.entryNodeId, withFamiliarity(target, 'explored'), {
      limit: 40,
    });

    const scoreOf = (recs: ReturnType<typeof recommendNext>) =>
      recs.find((rec) => rec.nodeId === target)?.score ?? -Infinity;

    expect(scoreOf(understood)).toBeLessThan(scoreOf(explored));
    expect(scoreOf(explored)).toBeLessThan(scoreOf(base));
  });

  it('uses custom edge and understood weights', () => {
    const noEdges = recommendNext(pack, pack.entryNodeId, cleanLearner, {
      limit: 3,
      edgeWeight: 0,
    });
    const strongEdges = recommendNext(pack, pack.entryNodeId, cleanLearner, {
      limit: 3,
      edgeWeight: 3,
    });
    expect(noEdges).not.toEqual(strongEdges);
  });

  it('returns an empty list for an unknown active node', () => {
    expect(recommendNext(pack, 'science:missing', cleanLearner)).toEqual([]);
  });
});

describe('BufferManager', () => {
  it('hydrates exactly 10 nodes around the entry point', () => {
    const pack = getSeedPack('psychology', 'deep-dive');
    const manager = new BufferManager(pack);
    const window = manager.hydrate();

    expect(window).toHaveLength(BUFFER_SIZE);
    expect(window[0]).toBe(pack.entryNodeId);
    expect(manager.current()).toEqual(window);
  });

  it('slides the window deterministically when advancing', () => {
    const pack = getSeedPack('history', 'explore');
    const manager = new BufferManager(pack);
    manager.hydrate();
    const forward = manager.advance(pack.nodes[20].id);

    expect(forward).toHaveLength(BUFFER_SIZE);
    expect(forward).toContain(pack.nodes[20].id);
    expect(new Set(forward).size).toBe(BUFFER_SIZE);

    const fresh = new BufferManager(pack);
    fresh.hydrate();
    expect(fresh.advance(pack.nodes[20].id)).toEqual(forward);
  });

  it('never includes nodes outside the pack order', () => {
    const pack = getSeedPack('technology', 'explore');
    const manager = new BufferManager(pack);
    const window = manager.hydrate();
    const validIds = new Set(pack.nodes.map((node) => node.id));
    expect(window.every((id) => validIds.has(id))).toBe(true);
  });
});

describe('layouts', () => {
  const deepPack = getSeedPack('science', 'deep-dive');
  const explorePack = getSeedPack('science', 'explore');

  it('positions only the supplied nodes for dagre', () => {
    const subset = deepPack.nodes.slice(0, 10);
    const result = computeLayout('deep-dive', subset, deepPack.edges);
    expect(result.nodes).toHaveLength(10);
    expect(result.nodes.every((node) => Number.isFinite(node.x) && Number.isFinite(node.y))).toBe(true);
  });

  it('positions only the supplied nodes for d3-force and is deterministic', () => {
    const subset = explorePack.nodes.slice(0, 12);
    const first = computeLayout('explore', subset, explorePack.edges);
    const second = computeLayout('explore', subset, explorePack.edges);
    expect(first.nodes).toHaveLength(12);
    expect(first).toEqual(second);
  });
});
