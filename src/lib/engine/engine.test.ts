import { describe, expect, it } from 'vitest';
import { getSeedPack } from '@/data/seeds';
import type { LearnerState, SeedPack } from '@/lib/types';

import { BUFFER_SIZE, BufferManager, EXPLORE_INITIAL_BRANCHES } from './buffer-manager';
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

function directNeighbors(pack: SeedPack, nodeId: string): Set<string> {
  const neighbors = new Set<string>();
  for (const edge of pack.edges) {
    if (edge.source === nodeId) neighbors.add(edge.target);
    if (edge.target === nodeId) neighbors.add(edge.source);
  }
  return neighbors;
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
  it('hydrates exactly 10 nodes around the Deep Dive entry point', () => {
    const pack = getSeedPack('psychology', 'deep-dive');
    const manager = new BufferManager(pack);
    const window = manager.hydrate();

    expect(window).toHaveLength(BUFFER_SIZE);
    expect(window[0]).toBe(pack.entryNodeId);
    expect(manager.current()).toEqual(window);
  });

  it('slides the Deep Dive window deterministically when advancing', () => {
    const pack = getSeedPack('history', 'deep-dive');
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

  it('blooms the Explore root with its direct branches first', () => {
    const pack = getSeedPack('science', 'explore');
    const manager = new BufferManager(pack);
    const initial = manager.hydrate();
    const direct = directNeighbors(pack, pack.entryNodeId);

    expect(initial).toHaveLength(EXPLORE_INITIAL_BRANCHES + 1);
    expect(initial[0]).toBe(pack.entryNodeId);
    expect(new Set(initial).size).toBe(initial.length);
    expect(direct.size).toBeGreaterThanOrEqual(EXPLORE_INITIAL_BRANCHES);
    expect(initial.slice(1).every((id) => direct.has(id))).toBe(true);
  });

  it('reveals Explore sub-topics cumulatively and can restore them', () => {
    const pack = getSeedPack('history', 'explore');
    const manager = new BufferManager(pack);
    const initial = manager.hydrate();
    const branchId = initial[1];
    const revealed = manager.advance(branchId);

    expect(revealed.length).toBeGreaterThan(initial.length);
    expect(initial.every((id) => revealed.includes(id))).toBe(true);
    expect(revealed).toContain(branchId);

    const restored = new BufferManager(pack);
    restored.restore(initial);
    expect(restored.current()).toEqual(initial);
    expect(restored.advance(branchId)).toEqual(revealed);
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

  it('pins the Explore root and is deterministic', () => {
    const manager = new BufferManager(explorePack);
    const initial = manager.hydrate();
    const subset = explorePack.nodes.filter((node) => initial.includes(node.id));
    const first = computeLayout('explore', subset, explorePack.edges, explorePack.entryNodeId);
    const second = computeLayout('explore', subset, explorePack.edges, explorePack.entryNodeId);

    expect(first).toEqual(second);
    expect(first.nodes).toHaveLength(subset.length);
    expect(first.nodes.find((node) => node.id === explorePack.entryNodeId)).toMatchObject({ x: 0, y: 0 });
  });

  it('places direct branches on the inner ring without overlaps', () => {
    const manager = new BufferManager(explorePack);
    const initial = manager.hydrate();
    const subset = explorePack.nodes.filter((node) => initial.includes(node.id));
    const result = computeLayout('explore', subset, explorePack.edges, explorePack.entryNodeId);
    const positions = new Map(result.nodes.map((node) => [node.id, node]));

    for (const id of initial.slice(1)) {
      const point = positions.get(id)!;
      const radius = Math.hypot(point.x, point.y);
      expect(radius).toBeGreaterThan(200);
      expect(radius).toBeLessThan(500);
    }

    for (let index = 0; index < result.nodes.length; index += 1) {
      for (let other = index + 1; other < result.nodes.length; other += 1) {
        const a = result.nodes[index];
        const b = result.nodes[other];
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(150);
      }
    }
  });
});
