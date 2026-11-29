import type { SeedPack } from '@/lib/types';

/** Window size for the structured Deep Dive curriculum. */
export const BUFFER_SIZE = 10;
/** Center node plus its first ring of branch concepts in Explore. */
export const EXPLORE_INITIAL_BRANCHES = 6;
/** Maximum newly connected concepts revealed by each Explore step. */
export const EXPLORE_STEP_REVEAL = 5;

/**
 * Controls which concepts are rendered at a time.
 *
 * Deep Dive keeps the original sliding 10-node curriculum window. Explore uses
 * cumulative bloom: it starts with the entry root and its direct branches,
 * then adds connected sub-topics each time the learner focuses a node.
 */
export class BufferManager {
  private readonly pack: SeedPack;
  private readonly size: number;
  private readonly order: string[];
  private readonly indexById: Map<string, number>;
  private readonly neighborsById: Map<string, Set<string>>;
  private window: string[] = [];
  private rootId: string;

  constructor(pack: SeedPack, size = BUFFER_SIZE) {
    this.pack = pack;
    this.size = size;
    this.rootId = pack.entryNodeId;
    this.order =
      pack.mode === 'deep-dive'
        ? [...pack.nodes]
            .sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0))
            .map((node) => node.id)
        : pack.nodes.map((node) => node.id);
    this.indexById = new Map(this.order.map((id, index) => [id, index]));
    this.neighborsById = new Map(this.order.map((id) => [id, new Set<string>()]));

    for (const edge of pack.edges) {
      if (!this.neighborsById.has(edge.source) || !this.neighborsById.has(edge.target)) continue;
      this.neighborsById.get(edge.source)?.add(edge.target);
      this.neighborsById.get(edge.target)?.add(edge.source);
    }
  }

  /** Builds the initial window around the requested (or entry) node. */
  hydrate(activeNodeId?: string): string[] {
    const anchorId =
      activeNodeId && this.indexById.has(activeNodeId) ? activeNodeId : this.pack.entryNodeId;
    this.rootId = anchorId;

    if (this.pack.mode === 'explore') {
      this.window = [
        anchorId,
        ...this.neighborsOf(anchorId).slice(0, EXPLORE_INITIAL_BRANCHES),
      ];
    } else {
      this.window = this.collectWindow(Math.max(0, this.indexById.get(anchorId) ?? 0));
    }

    return this.current();
  }

  /**
   * Advances the window toward a node. Explore reveals cumulatively; Deep Dive
   * slides its finite curriculum window.
   */
  advance(nodeId: string): string[] {
    const index = this.indexById.get(nodeId);
    if (index === undefined) return this.current();

    if (this.pack.mode === 'deep-dive') {
      this.window = this.collectWindow(index);
      return this.current();
    }

    if (this.window.length === 0) return this.hydrate(nodeId);

    const next = [...this.window];
    if (!next.includes(nodeId)) next.push(nodeId);
    const newlyRevealed = this.neighborsOf(nodeId)
      .filter((id) => !next.includes(id))
      .slice(0, EXPLORE_STEP_REVEAL);
    next.push(...newlyRevealed);
    this.window = next;
    return this.current();
  }

  /** Restores a previously persisted window without dropping revealed nodes. */
  restore(revealedIds: string[]): string[] {
    const seen = new Set<string>();
    this.window = revealedIds.filter((id) => {
      if (!this.indexById.has(id) || seen.has(id)) return false;
      seen.add(id);
      return true;
    });
    if (this.window.length > 0) this.rootId = this.window[0];
    return this.current();
  }

  current(): string[] {
    return [...this.window];
  }

  contains(nodeId: string): boolean {
    return this.window.includes(nodeId);
  }

  getEntryNodeId(): string {
    return this.rootId;
  }

  private neighborsOf(nodeId: string): string[] {
    return [...(this.neighborsById.get(nodeId) ?? [])].sort((a, b) => {
      const indexA = this.indexById.get(a) ?? Number.MAX_SAFE_INTEGER;
      const indexB = this.indexById.get(b) ?? Number.MAX_SAFE_INTEGER;
      return indexA - indexB || a.localeCompare(b);
    });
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
