import { seedPackSchema } from '@/lib/types';
import type { Mode, SeedPack, Stream, ValoraNode } from '@/lib/types';

import historyDeepDive from './history-deep-dive.json';
import historyExplore from './history-explore.json';
import psychologyDeepDive from './psychology-deep-dive.json';
import psychologyExplore from './psychology-explore.json';
import scienceDeepDive from './science-deep-dive.json';
import scienceExplore from './science-explore.json';
import technologyDeepDive from './technology-deep-dive.json';
import technologyExplore from './technology-explore.json';

type PackMap = Record<Mode, SeedPack>;

const RAW_PACKS = {
  psychology: { 'deep-dive': psychologyDeepDive, explore: psychologyExplore },
  history: { 'deep-dive': historyDeepDive, explore: historyExplore },
  science: { 'deep-dive': scienceDeepDive, explore: scienceExplore },
  technology: { 'deep-dive': technologyDeepDive, explore: technologyExplore },
} satisfies Record<Stream, Record<Mode, unknown>>;

const validatedCache = new Map<string, SeedPack>();

/** Returns a schema-validated seed pack. Validation happens once per pack. */
export function getSeedPack(stream: Stream, mode: Mode): SeedPack {
  const key = `${stream}:${mode}`;
  const cached = validatedCache.get(key);
  if (cached) return cached;

  const parsed = seedPackSchema.parse(RAW_PACKS[stream][mode]);
  validatedCache.set(key, parsed);
  return parsed;
}

export function allSeedPacks(): SeedPack[] {
  const packs: SeedPack[] = [];
  for (const stream of Object.keys(RAW_PACKS) as Stream[]) {
    for (const mode of Object.keys(RAW_PACKS[stream]) as Mode[]) {
      packs.push(getSeedPack(stream, mode));
    }
  }
  return packs;
}

export function normalizeTitle(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const canonicalIds = new Set<string>();
const aliases = new Map<string, string>();

for (const pack of allSeedPacks()) {
  for (const node of pack.nodes) {
    canonicalIds.add(node.id);
    aliases.set(normalizeTitle(node.title), node.id);
    const slugTail = node.id.slice(node.id.indexOf(':') + 1);
    aliases.set(slugTail, node.id);
  }
}

/** Resolves either a canonical id, a slug tail, or a human title to a canonical id. */
export function canonicalizeId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (canonicalIds.has(trimmed)) return trimmed;
  const direct = aliases.get(normalizeTitle(trimmed));
  if (direct) return direct;
  const tail = aliases.get(trimmed.replace(/^.*:/, ''));
  return tail ?? null;
}

/** Resolves a topic from the URL into a node of the requested pack when possible. */
export function resolveTopic(
  topic: string | null | undefined,
  stream: Stream,
  mode: Mode,
): ValoraNode | null {
  const canonical = canonicalizeId(topic);
  const pack = getSeedPack(stream, mode);
  if (canonical) {
    const inPack = pack.nodes.find((node) => node.id === canonical);
    if (inPack) return inPack;

    const otherMode: Mode = mode === 'deep-dive' ? 'explore' : 'deep-dive';
    const elsewhere = getSeedPack(stream, otherMode).nodes.find((node) => node.id === canonical);
    if (elsewhere) return elsewhere;

    for (const otherStream of Object.keys(RAW_PACKS) as Stream[]) {
      for (const otherPackMode of ['deep-dive', 'explore'] as Mode[]) {
        const match = getSeedPack(otherStream, otherPackMode).nodes.find(
          (node) => node.id === canonical,
        );
        if (match) return match;
      }
    }
  }

  const normalized = normalizeTitle(topic ?? '');
  if (!normalized) return pack.nodes[0] ?? null;
  return (
    pack.nodes.find((node) => normalizeTitle(node.title) === normalized) ??
    pack.nodes.find((node) => normalizeTitle(node.title).includes(normalized)) ??
    pack.nodes[0] ??
    null
  );
}

export interface SearchEntry {
  id: string;
  title: string;
  stream: Stream;
  pillar: string;
  summary: string;
  difficulty: number;
}

const searchIndexMap = new Map<string, SearchEntry>();
for (const pack of allSeedPacks()) {
  for (const node of pack.nodes) {
    if (!searchIndexMap.has(node.id)) {
      searchIndexMap.set(node.id, {
        id: node.id,
        title: node.title,
        stream: node.stream,
        pillar: node.pillar,
        summary: node.summary,
        difficulty: node.difficulty,
      });
    }
  }
}

export const SEARCH_INDEX: SearchEntry[] = Array.from(searchIndexMap.values());

export function findConcepts(query: string, limit = 8): SearchEntry[] {
  const normalized = normalizeTitle(query);
  if (!normalized) return [];

  const scored = SEARCH_INDEX.map((entry) => {
    const title = normalizeTitle(entry.title);
    const pillar = normalizeTitle(entry.pillar);
    let score = 0;
    if (title === normalized) score = 100;
    else if (title.startsWith(normalized)) score = 70;
    else if (title.includes(normalized)) score = 45;
    else if (pillar.includes(normalized)) score = 20;
    else if (normalizeTitle(entry.summary).includes(normalized)) score = 10;
    return { entry, score };
  })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.entry.title.localeCompare(b.entry.title));

  return scored.slice(0, limit).map((item) => item.entry);
}

export function closestMatches(query: string, limit = 3): SearchEntry[] {
  const words = normalizeTitle(query).split(' ').filter(Boolean);
  if (words.length === 0) return SEARCH_INDEX.slice(0, limit);

  return SEARCH_INDEX.map((entry) => {
    const haystack = normalizeTitle(`${entry.title} ${entry.pillar} ${entry.summary}`);
    const overlap = words.filter((word) => haystack.includes(word)).length;
    return { entry, overlap };
  })
    .filter((item) => item.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap || a.entry.title.localeCompare(b.entry.title))
    .slice(0, limit)
    .map((item) => item.entry);
}

export function randomConcept(): SearchEntry {
  return SEARCH_INDEX[Math.floor(Math.random() * SEARCH_INDEX.length)];
}

export function streamConceptCount(stream: Stream): number {
  const ids = new Set<string>();
  for (const mode of ['deep-dive', 'explore'] as Mode[]) {
    for (const node of getSeedPack(stream, mode).nodes) ids.add(node.id);
  }
  return ids.size;
}

export function packStats(stream: Stream, mode: Mode) {
  const pack = getSeedPack(stream, mode);
  return {
    nodes: pack.nodes.length,
    edges: pack.edges.length,
    pillars: pack.pillars.length,
    media: pack.nodes.filter((node) => node.media).length,
  };
}
