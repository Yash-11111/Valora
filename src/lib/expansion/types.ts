import type { Familiarity, Mode, SeedPack, Stream } from '@/lib/types';

export interface ExpansionRequest {
  pack: SeedPack;
  stream: Stream;
  mode: Mode;
  activeNodeId: string;
  revealedNodeIds: string[];
  familiarity: Record<string, Familiarity>;
}

export interface ExpansionResult {
  nodeIds: string[];
  edges: SeedPack['edges'];
  source: 'local-seed';
}

/**
 * Boundary for future LLM-backed expansion. The current implementation is
 * fully local and deterministic; swapping in a remote provider only requires
 * implementing this interface.
 */
export interface ExpansionProvider {
  readonly id: string;
  expand(request: ExpansionRequest): Promise<ExpansionResult>;
}
