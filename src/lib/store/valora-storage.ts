import {
  graphStateSchema,
  learnerStateSchema,
  type GraphState,
  type LearnerState,
} from '@/lib/types';

export const GRAPH_KEY = 'valora:graph:v1';
export const LEARNER_KEY = 'valora:learner:v1';

export const DEFAULT_LEARNER: LearnerState = {
  version: 1,
  visitedNodeIds: [],
  bookmarkedNodeIds: [],
  familiarity: {},
  paperMode: false,
};

export const DEFAULT_GRAPH: GraphState = {
  version: 1,
  stream: null,
  mode: 'explore',
  activeNodeId: null,
  revealedNodeIds: [],
};

let graphSnapshot: GraphState = DEFAULT_GRAPH;
let learnerSnapshot: LearnerState = DEFAULT_LEARNER;
let hydrated = false;
let storageListenerAttached = false;

const subscribers = new Set<() => void>();

function readStored<T>(key: string, schema: { parse: (value: unknown) => T }, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return schema.parse(JSON.parse(raw));
  } catch {
    return fallback;
  }
}

/** Reads localStorage once after hydration; snapshots keep renders stable. */
export function ensureHydrated(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  graphSnapshot = readStored(GRAPH_KEY, graphStateSchema, DEFAULT_GRAPH);
  learnerSnapshot = readStored(LEARNER_KEY, learnerStateSchema, DEFAULT_LEARNER);
}

function notify(): void {
  for (const listener of subscribers) listener();
}

function handleStorage(event: StorageEvent): void {
  if (event.key && event.key !== GRAPH_KEY && event.key !== LEARNER_KEY) return;
  graphSnapshot = readStored(GRAPH_KEY, graphStateSchema, DEFAULT_GRAPH);
  learnerSnapshot = readStored(LEARNER_KEY, learnerStateSchema, DEFAULT_LEARNER);
  notify();
}

export function subscribe(listener: () => void): () => void {
  ensureHydrated();
  subscribers.add(listener);

  if (!storageListenerAttached && typeof window !== 'undefined') {
    window.addEventListener('storage', handleStorage);
    storageListenerAttached = true;
  }

  return () => {
    subscribers.delete(listener);
    if (subscribers.size === 0 && storageListenerAttached && typeof window !== 'undefined') {
      window.removeEventListener('storage', handleStorage);
      storageListenerAttached = false;
    }
  };
}

export function getGraphSnapshot(): GraphState {
  ensureHydrated();
  return graphSnapshot;
}

export function getLearnerSnapshot(): LearnerState {
  ensureHydrated();
  return learnerSnapshot;
}

export function getHydratedSnapshot(): boolean {
  ensureHydrated();
  return hydrated;
}

export function getServerGraphSnapshot(): GraphState {
  return DEFAULT_GRAPH;
}

export function getServerLearnerSnapshot(): LearnerState {
  return DEFAULT_LEARNER;
}

export function getServerHydratedSnapshot(): boolean {
  return false;
}

export function persistGraph(next: GraphState): void {
  graphSnapshot = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(GRAPH_KEY, JSON.stringify(next));
    } catch {
      /* Storage may be unavailable in private browsing; state still works in memory. */
    }
  }
  notify();
}

export function persistLearner(next: LearnerState): void {
  learnerSnapshot = next;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(LEARNER_KEY, JSON.stringify(next));
    } catch {
      /* Storage may be unavailable in private browsing; state still works in memory. */
    }
  }
  notify();
}

export function resetStoredJourney(): void {
  graphSnapshot = DEFAULT_GRAPH;
  learnerSnapshot = DEFAULT_LEARNER;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(GRAPH_KEY);
      window.localStorage.removeItem(LEARNER_KEY);
    } catch {
      /* Storage may be unavailable in private browsing; state still works in memory. */
    }
  }
  notify();
}
