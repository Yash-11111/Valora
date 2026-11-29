import { BufferManager } from '@/lib/engine/buffer-manager';
import type { ExpansionProvider, ExpansionRequest, ExpansionResult } from './types';

/** Deterministic provider backed entirely by the bundled seed packs. */
export class LocalSeedProvider implements ExpansionProvider {
  readonly id = 'local-seed';

  async expand(request: ExpansionRequest): Promise<ExpansionResult> {
    const manager = new BufferManager(request.pack);
    const nodeIds = manager.hydrate(request.activeNodeId);
    const allowed = new Set(nodeIds);
    const edges = request.pack.edges.filter(
      (edge) => allowed.has(edge.source) && allowed.has(edge.target),
    );

    const result: ExpansionResult = { nodeIds, edges, source: 'local-seed' };
    return result;
  }
}
