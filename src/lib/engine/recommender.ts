import type {
  Familiarity,
  LearnerState,
  Recommendation,
  SeedPack,
  ValoraNode,
} from '@/lib/types';

export interface RecommendOptions {
  /** Maximum number of recommendations to return. Defaults to 3. */
  limit?: number;
  /** How strongly direct graph edges influence ranking. */
  edgeWeight?: number;
  /** Penalty applied to nodes the learner already marked understood. */
  understoodPenalty?: number;
}

export const DEFAULT_RECOMMEND_OPTIONS: Required<RecommendOptions> = {
  limit: 3,
  edgeWeight: 1,
  understoodPenalty: 25,
};

interface EdgeSignal {
  score: number;
  reason: string;
}

/**
 * Deterministic scoring of which concept to visit next.
 *
 * No randomness and no network calls: the same pack, learner state and active
 * node always produce the same ordered result. Weights are exposed as options
 * so tests can assert their relative influence.
 */
export function recommendNext(
  pack: SeedPack,
  activeNodeId: string,
  learner: LearnerState,
  options: RecommendOptions = {},
): Recommendation[] {
  const config = { ...DEFAULT_RECOMMEND_OPTIONS, ...options };
  const active = pack.nodes.find((node) => node.id === activeNodeId);
  if (!active) return [];

  const familiarity = learner.familiarity ?? {};
  const visited = new Set(learner.visitedNodeIds ?? []);

  const candidates = pack.nodes
    .filter((node) => node.id !== activeNodeId)
    .map((node) => {
      const signal = edgeSignal(pack, active, node, config.edgeWeight);
      const familiarityLevel: Familiarity | undefined = familiarity[node.id];
      const famScore =
        familiarityLevel === 'understood'
          ? -config.understoodPenalty
          : familiarityLevel === 'explored'
            ? 6
            : 18;
      const visitedPenalty = visited.has(node.id) ? 12 : 0;
      const pillarBonus = node.pillar === active.pillar ? 7 : 0;
      const difficultyGap = Math.abs(node.difficulty - active.difficulty);
      const difficultyScore = difficultyGap === 0 ? 8 : difficultyGap === 1 ? 4 : -3;
      const sequenceBonus =
        typeof active.sequenceOrder === 'number' &&
        typeof node.sequenceOrder === 'number' &&
        node.sequenceOrder === active.sequenceOrder + 1
          ? 14
          : 0;

      const score =
        signal.score + famScore - visitedPenalty + pillarBonus + difficultyScore + sequenceBonus;

      let reason = signal.reason;
      if (!reason) {
        if (familiarityLevel === 'understood') reason = 'Already understood — revisit only if needed';
        else if (node.pillar === active.pillar) reason = `Shares the ${node.pillar} pillar`;
        else reason = 'A nearby idea worth exploring';
      }

      return { node, score, reason };
    });

  return candidates
    .sort(
      (a, b) =>
        b.score - a.score ||
        a.node.title.localeCompare(b.node.title) ||
        a.node.id.localeCompare(b.node.id),
    )
    .slice(0, config.limit)
    .map(({ node, score, reason }) => ({ nodeId: node.id, score: Math.round(score * 10) / 10, reason }));
}

function edgeSignal(
  pack: SeedPack,
  active: ValoraNode,
  candidate: ValoraNode,
  weight: number,
): EdgeSignal {
  let best: EdgeSignal = { score: 0, reason: '' };

  for (const edge of pack.edges) {
    const outgoing = edge.source === active.id && edge.target === candidate.id;
    const incoming = edge.source === candidate.id && edge.target === active.id;
    if (!outgoing && !incoming) continue;

    let signal: EdgeSignal;
    switch (edge.kind) {
      case 'prerequisite_of':
        signal = outgoing
          ? { score: 38, reason: 'Natural next step in the curriculum' }
          : { score: 46, reason: 'Prerequisite you may have missed' };
        break;
      case 'part_of':
        signal = { score: 28, reason: 'Part of the same larger idea' };
        break;
      case 'derived_from':
        signal = outgoing
          ? { score: 30, reason: 'Builds directly on what you are viewing' }
          : { score: 26, reason: 'The foundation of what you are viewing' };
        break;
      case 'application_of':
        signal = outgoing
          ? { score: 30, reason: 'Applies what you just learned' }
          : { score: 24, reason: 'A practical use of this idea' };
        break;
      case 'related_to':
        signal = { score: 16, reason: 'Closely related to your current topic' };
        break;
    }

    if (signal.score > best.score) best = signal;
  }

  return { score: best.score * weight, reason: best.reason };
}
