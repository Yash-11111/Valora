import type { EdgeKind, Mode, Stream } from '../../src/lib/types';

export interface SeedNodeInput {
  id: string;
  title: string;
  pillar: string;
  difficulty: number;
  sequenceOrder?: number;
  summary: string;
  why: string;
  intro: string;
  principles: string[];
  terms: Array<[string, string]>;
  example: string;
  wiki: string;
  media?: { url: string; caption: string; alt: string };
}

export interface SeedPackInput {
  stream: Stream;
  mode: Mode;
  title: string;
  description: string;
  entryNodeId: string;
  pillars: string[];
  nodes: SeedNodeInput[];
  extraEdges: Array<[string, string, EdgeKind]>;
}

export function commons(fileName: string, caption: string, alt: string) {
  return {
    url: `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=960`,
    caption,
    alt,
  };
}
