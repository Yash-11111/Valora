import { describe, expect, it } from 'vitest';
import {
  canonicalizeId,
  isCanonicalNodeId,
  isGraphNodeId,
  normalizeTitle,
} from './index';

describe('scoped alias resolution', () => {
  it('resolves the same shared title to different canonical IDs per stream', () => {
    const key = normalizeTitle('Quantum Computing');
    expect(canonicalizeId(key, { stream: 'science', mode: 'explore' })).toBe(
      'science:quantum-computing',
    );
    expect(canonicalizeId(key, { stream: 'technology', mode: 'explore' })).toBe(
      'technology:quantum-computing',
    );
  });

  it('falls back from pack scope to stream scope, and never guesses without a scope', () => {
    expect(canonicalizeId('quantum-computing', { stream: 'science', mode: 'explore' })).toBe(
      'science:quantum-computing',
    );
    expect(canonicalizeId('quantum-computing', { stream: 'science' })).toBe(
      'science:quantum-computing',
    );
    expect(canonicalizeId('quantum-computing')).toBeNull();
    expect(canonicalizeId('a title we do not ship', { stream: 'science' })).toBeNull();
  });

  it('exposes known-ID checks for persisted state', () => {
    expect(isCanonicalNodeId('science:quantum-computing')).toBe(true);
    expect(isCanonicalNodeId('cluster:science:1-quantum')).toBe(false);
    expect(isGraphNodeId('cluster:science:1-quantum')).toBe(true);
    expect(isGraphNodeId('stream:science')).toBe(true);
    expect(isGraphNodeId('science:not-a-node')).toBe(false);
  });
});
