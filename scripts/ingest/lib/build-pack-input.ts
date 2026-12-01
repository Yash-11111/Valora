import type { EdgeKind, Mode } from '../../../src/lib/types';
import type { SeedPackInput } from '../../seed-data/shared';
import { mapArticle, type NodeDraft, type PackConfig } from './map-article';
import type { WikipediaClient } from './wikipedia';

type ExtraEdge = [string, string, EdgeKind];

/**
 * Hand-authored packs carry roughly 0.35-0.5 extra edges per node. Wikipedia leads link far
 * more than that, so keep only the strongest relationships to keep the graph readable.
 */
const EXTRA_EDGES_PER_NODE = 0.4;
const MAX_EXTRA_DEGREE = 2;

/**
 * Extra edges come from Wikipedia itself: if the lead paragraph of article B links
 * to article A and both are in this pack, that is a real relationship. Earlier mentions
 * in the lead rank higher. generate-seeds already adds the spine (deep dive) or ring
 * (explore), so pairs that are already neighbours in the list are skipped.
 */
export function deriveEdges(drafts: NodeDraft[], mode: Mode): ExtraEdge[] {
  const lookup = new Map<string, number>();
  drafts.forEach((draft, index) => draft.names.forEach((name) => lookup.set(name, index)));

  const total = drafts.length;
  const alreadyLinked = (a: number, b: number) => {
    const gap = Math.abs(a - b);
    return gap === 1 || (mode === 'explore' && gap === total - 1);
  };

  const candidates: Array<{ a: number; b: number; rank: number }> = [];
  drafts.forEach((draft, b) => {
    draft.leadLinks.forEach((link, rank) => {
      const a = lookup.get(link);
      if (a !== undefined && a !== b && !alreadyLinked(a, b)) candidates.push({ a, b, rank });
    });
  });
  // Stable: strongest (earliest-mentioned) first, then list order.
  candidates.sort((x, y) => x.rank - y.rank || x.b - y.b || x.a - y.a);

  const budget = Math.ceil(total * EXTRA_EDGES_PER_NODE);
  const degree = new Array<number>(total).fill(0);
  const seen = new Set<string>();
  const edges: ExtraEdge[] = [];

  for (const { a, b } of candidates) {
    if (edges.length >= budget) break;
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (seen.has(key) || degree[a] >= MAX_EXTRA_DEGREE || degree[b] >= MAX_EXTRA_DEGREE) continue;
    seen.add(key);
    degree[a] += 1;
    degree[b] += 1;

    const earlier = drafts[a].input.id;
    const later = drafts[b].input.id;
    if (mode === 'deep-dive') {
      // Later article builds on an earlier one => prerequisite. A forward mention is only "related".
      edges.push(a < b ? [earlier, later, 'prerequisite_of'] : [later, earlier, 'related_to']);
    } else {
      edges.push([later, earlier, 'related_to']);
    }
  }

  return edges;
}

/**
 * validate:seeds wants 20-35% of a pack's nodes to carry media. Curated images from the topic
 * list always stay; if the pack is short of the target, Wikipedia page images fill the gap,
 * spread across pillars so one pillar doesn't hog them.
 */
const MEDIA_TARGET = 0.25;

export interface MediaStats {
  total: number;
  withMedia: number;
  curated: number;
  fromWikipedia: number;
}

export function applyMediaBudget(drafts: NodeDraft[]): MediaStats {
  const curated = drafts.filter((draft) => draft.input.media).length;
  const target = Math.round(drafts.length * MEDIA_TARGET);
  const perPillar = new Map<string, number>();
  for (const draft of drafts) {
    if (draft.input.media) perPillar.set(draft.input.pillar, (perPillar.get(draft.input.pillar) ?? 0) + 1);
  }

  let withMedia = curated;
  while (withMedia < target) {
    let best: NodeDraft | undefined;
    for (const draft of drafts) {
      if (draft.input.media || !draft.wikipediaMedia) continue;
      if (!best || (perPillar.get(draft.input.pillar) ?? 0) < (perPillar.get(best.input.pillar) ?? 0)) best = draft;
    }
    if (!best?.wikipediaMedia) break;
    best.input.media = best.wikipediaMedia;
    perPillar.set(best.input.pillar, (perPillar.get(best.input.pillar) ?? 0) + 1);
    withMedia += 1;
  }

  return { total: drafts.length, withMedia, curated, fromWikipedia: withMedia - curated };
}

function describeConnection(drafts: NodeDraft[], index: number, mode: Mode, partners: Map<number, Set<number>>): string {
  const node = drafts[index].input;
  const title = (i: number) => drafts[i].input.title;

  if (mode === 'deep-dive') {
    const prev = index > 0 ? title(index - 1) : undefined;
    const next = index < drafts.length - 1 ? title(index + 1) : undefined;
    if (prev && next) return `Builds on ${prev} and leads into ${next}.`;
    if (next) return `The starting point of the ${node.pillar} path; leads into ${next}.`;
    return `Builds on ${prev} to complete the ${node.pillar} path.`;
  }

  const neighbours = [
    ...(partners.get(index) ?? []),
    (index + 1) % drafts.length,
    (index - 1 + drafts.length) % drafts.length,
  ].filter((candidate, position, all) => candidate !== index && all.indexOf(candidate) === position);
  const [first, second] = neighbours;
  return second === undefined
    ? `Sits beside ${title(first)} in the ${node.pillar} web of ideas.`
    : `Sits beside ${title(first)} and ${title(second)} in the ${node.pillar} web of ideas.`;
}

export interface BuildResult {
  pack: SeedPackInput;
  media: MediaStats;
  warnings: Array<{ id: string; messages: string[] }>;
}

export async function buildPackInput(
  config: PackConfig,
  client: WikipediaClient,
  log: (message: string) => void = () => undefined,
): Promise<BuildResult> {
  const drafts: NodeDraft[] = [];
  const failures: string[] = [];
  for (const [index, topic] of config.topics.entries()) {
    log(`  [${index + 1}/${config.topics.length}] ${topic.id}`);
    try {
      const article = await client.fetchArticle(topic.wiki);
      drafts.push(await mapArticle(topic, article, index, config.mode, (titles) => client.fetchDefinitions(titles)));
    } catch (error) {
      // Keep going so one run reports every bad topic, not just the first.
      let line = `    - ${topic.id} (wiki: "${topic.wiki}"): ${(error as Error).message}`;
      if (client.suggest && /no article/.test((error as Error).message)) {
        try {
          const options = await client.suggest(topic.wiki);
          if (options.length > 0) line += `\n        closest titles: ${options.map((title) => `"${title}"`).join(', ')}`;
        } catch {
          // suggestions are a courtesy; ignore failures
        }
      }
      failures.push(line);
    }
  }
  if (failures.length > 0) {
    throw new Error(
      `${failures.length} topic(s) could not be fetched. Fix the "wiki" value in scripts/ingest/topics/${config.stream}-${config.mode}.json (or remove the topic):\n${failures.join('\n')}`,
    );
  }

  const media = applyMediaBudget(drafts);
  const extraEdges = deriveEdges(drafts, config.mode);
  const indexById = new Map(drafts.map((draft, index) => [draft.input.id, index]));
  const partners = new Map<number, Set<number>>();
  for (const [source, target] of extraEdges) {
    const a = indexById.get(source) as number;
    const b = indexById.get(target) as number;
    if (!partners.has(a)) partners.set(a, new Set());
    if (!partners.has(b)) partners.set(b, new Set());
    partners.get(a)?.add(b);
    partners.get(b)?.add(a);
  }

  const pack: SeedPackInput = {
    stream: config.stream,
    mode: config.mode,
    title: config.title,
    description: config.description,
    entryNodeId: config.entry,
    pillars: config.pillars,
    nodes: drafts.map((draft, index) => ({
      ...draft.input,
      why: describeConnection(drafts, index, config.mode, partners),
    })),
    extraEdges,
  };

  return {
    pack,
    media,
    warnings: drafts
      .filter((draft) => draft.warnings.length > 0)
      .map((draft) => ({ id: draft.input.id, messages: draft.warnings })),
  };
}
