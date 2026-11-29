import type { SeedPack, ValoraEdge } from '../src/lib/types';

function edgeIdentity(edge: ValoraEdge): string {
  return `${edge.source}|${edge.target}|${edge.kind}`;
}

function relatedPairKey(edge: ValoraEdge): string {
  return [edge.source, edge.target].sort((a, b) => a.localeCompare(b)).join('|');
}

/** True when an equivalent edge already exists (including reciprocal related_to). */
export function isSemanticDuplicateEdge(
  edges: ValoraEdge[],
  candidate: ValoraEdge,
): boolean {
  return edges.some(
    (edge) =>
      edgeIdentity(edge) === edgeIdentity(candidate) ||
      (candidate.kind === 'related_to' &&
        edge.kind === 'related_to' &&
        relatedPairKey(edge) === relatedPairKey(candidate)),
  );
}

/** Shared integrity checks for generated and validated seed packs. */
export function collectSeedIntegrityErrors(pack: SeedPack): string[] {
  const errors: string[] = [];
  const nodeIds = new Set(pack.nodes.map((node) => node.id));
  const undirected = new Map<string, Set<string>>();
  const prerequisites = new Map<string, string[]>();

  if (nodeIds.size !== pack.nodes.length) errors.push('duplicate node ids');

  for (const id of nodeIds) {
    undirected.set(id, new Set());
    prerequisites.set(id, []);
  }

  if (!nodeIds.has(pack.entryNodeId)) errors.push('entry node not found');

  const edgeIds = new Set<string>();
  const identities = new Set<string>();
  const relatedPairs = new Set<string>();

  for (const edge of pack.edges) {
    if (edgeIds.has(edge.id)) errors.push(`duplicate edge id ${edge.id}`);
    edgeIds.add(edge.id);

    if (!nodeIds.has(edge.source)) {
      errors.push(`edge ${edge.id} has unknown source ${edge.source}`);
      continue;
    }
    if (!nodeIds.has(edge.target)) {
      errors.push(`edge ${edge.id} has unknown target ${edge.target}`);
      continue;
    }
    if (edge.source === edge.target) {
      errors.push(`edge ${edge.id} is self-referential`);
      continue;
    }

    if (identities.has(edgeIdentity(edge))) {
      errors.push(`duplicate semantic edge ${edge.id} (${edgeIdentity(edge)})`);
    } else {
      identities.add(edgeIdentity(edge));
    }

    if (edge.kind === 'related_to') {
      const pair = relatedPairKey(edge);
      if (relatedPairs.has(pair)) {
        errors.push(`duplicate related_to pair on edge ${edge.id} (${pair})`);
      } else {
        relatedPairs.add(pair);
      }
    }

    undirected.get(edge.source)?.add(edge.target);
    undirected.get(edge.target)?.add(edge.source);
    if (edge.kind === 'prerequisite_of') {
      prerequisites.get(edge.source)?.push(edge.target);
    }
  }

  for (const node of pack.nodes) {
    if ((undirected.get(node.id)?.size ?? 0) === 0) {
      errors.push(`orphan node ${node.id}`);
    }
  }

  const visitState = new Map<string, 0 | 1 | 2>();
  let hasPrerequisiteCycle = false;

  const visit = (id: string): void => {
    visitState.set(id, 1);
    for (const next of prerequisites.get(id) ?? []) {
      const state = visitState.get(next) ?? 0;
      if (state === 1) {
        hasPrerequisiteCycle = true;
        continue;
      }
      if (state === 0) visit(next);
    }
    visitState.set(id, 2);
  };

  for (const id of nodeIds) {
    if (visitState.get(id) === 0) visit(id);
  }
  if (hasPrerequisiteCycle) errors.push('prerequisite_of cycle detected');

  return errors;
}
