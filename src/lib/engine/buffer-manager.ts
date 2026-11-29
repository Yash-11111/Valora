import type { SeedPack } from '@/lib/types';

export const BUFFER_SIZE = 10;

/**
 * Sliding window over a seed pack's concepts.
 *
 * Exactly BUFFER_SIZE nodes are hydrated at a time (or fewer for small packs).
 * The window is ordered by distance from the active node in the pack's author
 * order, so advancing the frontier pulls in the nearest unseen concepts first.
 */
export class BufferManager {
  private readonly pack: SeedPack;
  private readonly order: string[];
  private window: string[] = [];

  constructor(pack: SeedPack, size = BUFFER_SIZE) {
    this.pack = pack;
    this.size = size;
    this.order =
      pack.mode === 'deep-dive'
        ? [...pack.nodes]
            .sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0))
            .map((node) => node.id)
        : pack.nodes.map((node) => node.id);
  }

  private readonly size: number;

  /** Builds the initial 10-node window around the entry point. */
  hydrate(activeNodeId?: string): string[] {
    const anchorId = activeNodeId && this.order.includes(activeNodeId) ? activeNodeId : this.pack.entryNodeId;
    const anchorIndex = Math.max(0, this.order.indexOf(anchorId));
    this.window = this.collectWindow(anchorIndex);
    return [...this.window];
  }

  /** Slides the window toward the requested node and returns the new window. */
  advance(nodeId: string): string[] {
    const index = this.order.indexOf(nodeId);
    if (index === -1) return [...this.window];
    this.window = this.collectWindow(index);
    return [...this.window];
  }

  current(): string[] {
    return [...this.window];
  }

  contains(nodeId: string): boolean {
    return this.window.includes(nodeId);
  }

  private collectWindow(anchorIndex: number): string[] {
    const picked: string[] = [];
    let offset = 0;
    while (picked.length < Math.min(this.size, this.order.length)) {
      const forward = anchorIndex + offset;
      const backward = anchorIndex - offset;
      if (offset === 0) {
        picked.push(this.order[forward]);
      } else {
        if (forward < this.order.length) picked.push(this.order[forward]);
        if (picked.length < this.size && backward >= 0) picked.unshift(this.order[backward]);
      }
      offset += 1;
      if (forward >= this.order.length && backward <= 0) break;
    }
    return picked;
  }
}
