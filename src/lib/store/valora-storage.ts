import { isCanonicalNodeId, isGraphNodeId } from '@/data/seeds';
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

interface SchemaLike<T> {
  safeParse(value: unknown):
    | { success: true; data: T }
    | { success: false; error: unknown };
}

function uniqueValidIds(ids: string[], isValid: (id: string) => boolean): string[] {
  return Array.from(new Set(ids.filter((id) => typeof id === 'string' && isValid(id))));
}

function sanitizeGraph(value: GraphState): GraphState {
  const activeNodeId =
    value.activeNodeId && isGraphNodeId(value.activeNodeId) ? value.activeNodeId : null;
  const revealedNodeIds = uniqueValidIds(value.revealedNodeIds, isGraphNodeId);

  if (
    activeNodeId === value.activeNodeId &&
    revealedNodeIds.length === value.revealedNodeIds.length &&
    revealedNodeIds.every((id, index) => id === value.revealedNodeIds[index])
  ) {
    return value;
  }
  return { ...value, activeNodeId, revealedNodeIds };
}

function sanitizeLearner(value: LearnerState): LearnerState {
  const visitedNodeIds = uniqueValidIds(value.visitedNodeIds, isCanonicalNodeId);
  const bookmarkedNodeIds = uniqueValidIds(value.bookmarkedNodeIds, isCanonicalNodeId);
  const familiarity = Object.fromEntries(
    Object.entries(value.familiarity).filter(([id]) => isCanonicalNodeId(id)),
  );

  if (
    visitedNodeIds.length === value.visitedNodeIds.length &&
    visitedNodeIds.every((id, index) => id === value.visitedNodeIds[index]) &&
    bookmarkedNodeIds.length === value.bookmarkedNodeIds.length &&
    bookmarkedNodeIds.every((id, index) => id === value.bookmarkedNodeIds[index]) &&
    Object.keys(familiarity).length === Object.keys(value.familiarity).length
  ) {
    return value;
  }
  return { ...value, visitedNodeIds, bookmarkedNodeIds, familiarity };
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function sameGraph(a: GraphState, b: GraphState): boolean {
  return (
    a === b ||
    (a.version === b.version &&
      a.stream === b.stream &&
      a.mode === b.mode &&
      a.activeNodeId === b.activeNodeId &&
      sameIds(a.revealedNodeIds, b.revealedNodeIds))
  );
}

function sameLearner(a: LearnerState, b: LearnerState): boolean {
  if (
    a === b ||
    a.version !== b.version ||
    a.paperMode !== b.paperMode ||
    !sameIds(a.visitedNodeIds, b.visitedNodeIds) ||
    !sameIds(a.bookmarkedNodeIds, b.bookmarkedNodeIds)
  ) {
    return a === b;
  }

  const aEntries = Object.entries(a.familiarity);
  const bEntries = Object.entries(b.familiarity);
  return (
    aEntries.length === bEntries.length &&
    aEntries.every(([id, level]) => b.familiarity[id] === level)
  );
}

/**
 * Reads and validates a key. Corrupt JSON/schema failures are removed from
 * localStorage; valid-but-stale records have unknown IDs pruned before use.
 */
function readStored<T>(key: string, schema: SchemaLike<T>, fallback: T, sanitize: (value: T) => T): T {
  if (typeof window === 'undefined') return fallback;

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;

    const result = schema.safeParse(JSON.parse(raw));
    if (!result.success) {
      window.localStorage.removeItem(key);
      return fallback;
    }

    const clean = sanitize(result.data);
    if (!Object.is(clean, result.data)) {
      window.localStorage.setItem(key, JSON.stringify(clean));
    }
    return clean;
  } catch {
    try {
      window.localStorage.removeItem(key);
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
    return fallback;
  }
}

function readGraph(): GraphState {
  return readStored(GRAPH_KEY, graphStateSchema, DEFAULT_GRAPH, sanitizeGraph);
}

function readLearner(): LearnerState {
  return readStored(LEARNER_KEY, learnerStateSchema, DEFAULT_LEARNER, sanitizeLearner);
}

/** Reads localStorage once after hydration; snapshots keep renders stable. */
export function ensureHydrated(): void {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  graphSnapshot = readGraph();
  learnerSnapshot = readLearner();
}

function notify(): void {
  for (const listener of subscribers) listener();
}

function handleStorage(event: StorageEvent): void {
  if (event.key && event.key !== GRAPH_KEY && event.key !== LEARNER_KEY) return;

  let changed = false;
  if (!event.key || event.key === GRAPH_KEY) {
    const next = readGraph();
    if (!sameGraph(next, graphSnapshot)) {
      graphSnapshot = next;
      changed = true;
    }
  }
  if (!event.key || event.key === LEARNER_KEY) {
    const next = readLearner();
    if (!sameLearner(next, learnerSnapshot)) {
      learnerSnapshot = next;
      changed = true;
    }
  }
  if (changed) notify();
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

function write(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Storage may be unavailable in private browsing; state still works in memory. */
  }
}

export function persistGraph(next: GraphState): void {
  const clean = sanitizeGraph(next);
  if (sameGraph(clean, graphSnapshot)) return;
  graphSnapshot = clean;
  write(GRAPH_KEY, clean);
  notify();
}

export function persistLearner(next: LearnerState): void {
  const clean = sanitizeLearner(next);
  if (sameLearner(clean, learnerSnapshot)) return;
  learnerSnapshot = clean;
  write(LEARNER_KEY, clean);
  notify();
}

export function resetStoredJourney(): void {
  const changed = !sameGraph(graphSnapshot, DEFAULT_GRAPH) || !sameLearner(learnerSnapshot, DEFAULT_LEARNER);
  graphSnapshot = DEFAULT_GRAPH;
  learnerSnapshot = DEFAULT_LEARNER;

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(GRAPH_KEY);
      window.localStorage.removeItem(LEARNER_KEY);
    } catch {
      /* Storage may be unavailable in private browsing. */
    }
  }
  if (changed) notify();
}
