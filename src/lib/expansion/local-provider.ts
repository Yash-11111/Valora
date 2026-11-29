import { BufferManager } from '@/lib/engine/buffer-manager';
import type { ExpansionProvider, ExpansionRequest, ExpansionResult } from './types';

/** Deterministic provider backed entirely by the bundled seed packs. */
export class LocalSeedProvider implements ExpansionProvider {
  readonly id = 'local-seed';

  async expand(request: ExpansionRequest): Promise<ExpansionResult> {
    const manager = new BufferManager(request.pack);

    if (request.mode === 'explore' && request.revealedNodeIds.length > 0) {
      manager.restore(request.revealedNodeIds);
      manager.advance(request.activeNodeId);
    } else {
      manager.hydrate(request.activeNodeId);
    }

    const nodeIds = manager.current();
    const allowed = new Set(nodeIds);
    const edges = request.pack.edges.filter(
      (edge) => allowed.has(edge.source) && allowed.has(edge.target),
    );

    const result: ExpansionResult = { nodeIds, edges, source: 'local-seed' };
    return result;
  }
}
