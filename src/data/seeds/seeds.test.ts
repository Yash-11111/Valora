import { describe, expect, it } from 'vitest';
import { getSeedPack, normalizeTitle, resolveTopic } from './index';

describe('resolveTopic', () => {
  it('returns the requested node when it exists in the target pack', () => {
    const pack = getSeedPack('science', 'explore');
    const topic = pack.nodes[4];
    expect(resolveTopic(topic.id, 'science', 'explore')?.id).toBe(topic.id);
  });

  it('maps a deep-dive-only topic into the explore pack deterministically', () => {
    const source = getSeedPack('science', 'deep-dive').nodes.find(
      (node) => node.id === 'science:measurement-and-units',
    );
    expect(source).toBeDefined();

    const first = resolveTopic(source!.id, 'science', 'explore');
    const second = resolveTopic(source!.id, 'science', 'explore');
    const exploreIds = new Set(getSeedPack('science', 'explore').nodes.map((node) => node.id));

    expect(first).toEqual(second);
    expect(first).not.toBeNull();
    expect(exploreIds.has(first!.id)).toBe(true);
    expect(normalizeTitle(first!.title)).toContain('measurement');
  });

  it('falls back to the pack entry node for unknown topics', () => {
    const pack = getSeedPack('history', 'deep-dive');
    expect(resolveTopic('zzz-not-bundled', 'history', 'deep-dive')?.id).toBe(pack.entryNodeId);
  });
});
