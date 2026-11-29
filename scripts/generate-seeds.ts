import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { EdgeKind, SeedPack, Stream, ValoraEdge, ValoraNode } from '../src/lib/types';

import { collectSeedIntegrityErrors, isSemanticDuplicateEdge } from './seed-integrity';
import { historyDeepDive } from './seed-data/history-deep-dive';
import { historyExplore } from './seed-data/history-explore';
import { psychologyDeepDive } from './seed-data/psychology-deep-dive';
import { psychologyExplore } from './seed-data/psychology-explore';
import { scienceDeepDive } from './seed-data/science-deep-dive';
import { scienceExplore } from './seed-data/science-explore';
import { technologyDeepDive } from './seed-data/technology-deep-dive';
import { technologyExplore } from './seed-data/technology-explore';
import type { SeedPackInput } from './seed-data/shared';

function buildNode(input: SeedPackInput['nodes'][number], stream: Stream): ValoraNode {
  return {
    id: input.id,
    title: input.title,
    stream,
    pillar: input.pillar,
    difficulty: input.difficulty,
    ...(input.sequenceOrder === undefined ? {} : { sequenceOrder: input.sequenceOrder }),
    summary: input.summary,
    whyItConnects: input.why,
    deepDive: {
      introduction: input.intro,
      corePrinciples: input.principles,
      keyTerms: input.terms.map(([term, definition]) => ({ term, definition })),
      realWorldExample: input.example,
    },
    ...(input.media ? { media: input.media } : {}),
    links: {
      wikipediaUrl: `https://en.wikipedia.org/wiki/${input.wiki}`,
      youtubeSearchUrl: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${input.title} ${stream} explained`)}`,
    },
  };
}

function buildPack(input: SeedPackInput): SeedPack {
  const nodes = input.nodes.map((node) => buildNode(node, input.stream));
  const nodeIds = new Set(nodes.map((node) => node.id));
  const edges: ValoraEdge[] = [];
  const addEdge = (edge: ValoraEdge): void => {
    if (!isSemanticDuplicateEdge(edges, edge)) edges.push(edge);
  };

  if (input.mode === 'deep-dive') {
    const spine = [...nodes]
      .sort((a, b) => (a.sequenceOrder ?? 0) - (b.sequenceOrder ?? 0))
      .map((node) => node.id);
    for (let index = 0; index < spine.length - 1; index += 1) {
      addEdge({
        id: `${input.stream}-dd-spine-${index + 1}`,
        source: spine[index],
        target: spine[index + 1],
        kind: 'prerequisite_of',
      });
    }
  } else {
    // Organic webs get a deterministic ring so every concept is reachable.
    for (let index = 0; index < nodes.length; index += 1) {
      addEdge({
        id: `${input.stream}-ex-ring-${index + 1}`,
        source: nodes[index].id,
        target: nodes[(index + 1) % nodes.length].id,
        kind: 'related_to',
      });
    }
  }

  input.extraEdges.forEach(([source, target, kind], index) => {
    if (!nodeIds.has(source) || !nodeIds.has(target)) {
      throw new Error(`${input.stream}/${input.mode}: extra edge ${index + 1} references an unknown node`);
    }
    addEdge({
      id: `${input.stream}-${input.mode === 'deep-dive' ? 'dd' : 'ex'}-extra-${index + 1}`,
      source,
      target,
      kind: kind as EdgeKind,
    });
  });

  const pack: SeedPack = {
    stream: input.stream,
    mode: input.mode,
    title: input.title,
    description: input.description,
    entryNodeId: input.entryNodeId,
    pillars: input.pillars,
    nodes,
    edges,
  };

  const errors = collectSeedIntegrityErrors(pack);
  if (errors.length > 0) {
    throw new Error(`${input.stream}/${input.mode}: ${errors.join('; ')}`);
  }
  return pack;
}

const packs: SeedPackInput[] = [
  psychologyDeepDive,
  psychologyExplore,
  historyDeepDive,
  historyExplore,
  scienceDeepDive,
  scienceExplore,
  technologyDeepDive,
  technologyExplore,
];

for (const input of packs) {
  const pack = buildPack(input);
  const file = resolve(process.cwd(), 'src/data/seeds', `${input.stream}-${input.mode}.json`);
  writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  console.log(`Wrote ${file} (${pack.nodes.length} nodes, ${pack.edges.length} edges)`);
}
