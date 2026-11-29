import type { ExpansionProvider, ExpansionRequest, ExpansionResult } from './types';
import { LocalSeedProvider } from './local-provider';

export type { ExpansionProvider, ExpansionRequest, ExpansionResult } from './types';
export { LocalSeedProvider } from './local-provider';

let provider: ExpansionProvider = new LocalSeedProvider();

/** Allows a future LLM provider to be injected without touching callers. */
export function setExpansionProvider(next: ExpansionProvider): void {
  provider = next;
}

/** Async boundary kept intentionally simple so a remote provider can be swapped in. */
export async function expandSubgraph(request: ExpansionRequest): Promise<ExpansionResult> {
  return provider.expand(request);
}
