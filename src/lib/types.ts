import { z } from 'zod';

export const STREAMS = ['psychology', 'history', 'science', 'technology'] as const;
export const MODES = ['deep-dive', 'explore'] as const;
export const EDGE_KINDS = [
  'prerequisite_of',
  'part_of',
  'derived_from',
  'application_of',
  'related_to',
] as const;
export const FAMILIARITY_LEVELS = ['unseen', 'explored', 'understood'] as const;

export const streamSchema = z.enum(STREAMS);
export const modeSchema = z.enum(MODES);
export const workspaceParamsSchema = z.object({
  stream: streamSchema.optional(),
  mode: modeSchema.optional(),
  topic: z.string().trim().min(1).max(200).optional(),
});
export const edgeKindSchema = z.enum(EDGE_KINDS);
export const familiaritySchema = z.enum(FAMILIARITY_LEVELS);

export const mediaSchema = z.object({
  url: z
    .url()
    .refine(
      (url) =>
        url.startsWith('https://commons.wikimedia.org/') ||
        url.startsWith('https://upload.wikimedia.org/'),
      'Media must be served from Wikimedia Commons',
    ),
  caption: z.string().min(1),
  alt: z.string().min(1),
});

export const keyTermSchema = z.object({
  term: z.string().min(1),
  definition: z.string().min(10),
});

export const deepDiveSchema = z.object({
  introduction: z.string().min(40),
  corePrinciples: z.array(z.string().min(10)).min(2),
  keyTerms: z.array(keyTermSchema).min(2),
  realWorldExample: z.string().min(40),
});

export const valoraNodeSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z]+:[a-z0-9-]+$/, 'Node ids must be canonical slugs like "science:atom"'),
  title: z.string().min(2),
  stream: streamSchema,
  pillar: z.string().min(2),
  difficulty: z.number().int().min(1).max(5),
  sequenceOrder: z.number().int().min(1).optional(),
  summary: z.string().min(30),
  whyItConnects: z.string().min(20),
  deepDive: deepDiveSchema,
  media: mediaSchema.optional(),
  links: z.object({
    wikipediaUrl: z
      .url()
      .refine((url) => url.startsWith('https://en.wikipedia.org/wiki/'), 'Must be a canonical Wikipedia article URL'),
    youtubeSearchUrl: z
      .url()
      .refine(
        (url) => url.startsWith('https://www.youtube.com/results?search_query='),
        'Must be a YouTube search URL',
      ),
  }),
});

export const valoraEdgeSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  target: z.string().min(1),
  kind: edgeKindSchema,
});

export const seedPackSchema = z.object({
  stream: streamSchema,
  mode: modeSchema,
  title: z.string().min(2),
  description: z.string().min(20),
  entryNodeId: z.string().min(1),
  pillars: z.array(z.string().min(2)).min(1),
  nodes: z.array(valoraNodeSchema).min(1),
  edges: z.array(valoraEdgeSchema).min(1),
});

export const learnerStateSchema = z.object({
  version: z.literal(1),
  visitedNodeIds: z.array(z.string()),
  bookmarkedNodeIds: z.array(z.string()),
  familiarity: z.record(z.string(), familiaritySchema),
  paperMode: z.boolean(),
});

export const graphStateSchema = z.object({
  version: z.literal(1),
  stream: streamSchema.nullable(),
  mode: modeSchema,
  activeNodeId: z.string().nullable(),
  revealedNodeIds: z.array(z.string()),
});

export type Stream = z.infer<typeof streamSchema>;
export type Mode = z.infer<typeof modeSchema>;
export type EdgeKind = z.infer<typeof edgeKindSchema>;
export type Familiarity = z.infer<typeof familiaritySchema>;
export type Media = z.infer<typeof mediaSchema>;
export type KeyTerm = z.infer<typeof keyTermSchema>;
export type DeepDive = z.infer<typeof deepDiveSchema>;
export type ValoraNode = z.infer<typeof valoraNodeSchema>;
export type ValoraEdge = z.infer<typeof valoraEdgeSchema>;
export type SeedPack = z.infer<typeof seedPackSchema>;
export type LearnerState = z.infer<typeof learnerStateSchema>;
export type GraphState = z.infer<typeof graphStateSchema>;

export interface Recommendation {
  nodeId: string;
  score: number;
  reason: string;
}

/**
 * Renderable graph node. Seed nodes remain unchanged; Explore adds synthetic
 * stream and cluster cards that never enter the bundle or localStorage schema.
 */
export interface DisplayNode {
  id: string;
  title: string;
  summary: string;
  pillar: string;
  difficulty: number;
  stream: Stream;
  kind: 'stream' | 'cluster' | 'topic';
  topicCount?: number;
}

export interface DisplayEdge {
  id: string;
  source: string;
  target: string;
  kind: EdgeKind;
  role: 'primary' | 'spoke' | 'secondary';
}

export const STREAM_ACCENTS: Record<Stream, string> = {
  psychology: '#A78BFA',
  history: '#FBBF24',
  science: '#34D399',
  technology: '#38BDF8',
};

export const STREAM_HOOKS: Record<Stream, string> = {
  psychology: 'Map the mind, from neurons to narratives.',
  history: 'Trace the ideas and events that shaped us.',
  science: 'Follow the evidence from atoms to galaxies.',
  technology: 'Build the mental model behind the modern world.',
};

export const EDGE_LABELS: Record<EdgeKind, string> = {
  prerequisite_of: 'Prerequisite',
  part_of: 'Part of',
  derived_from: 'Derived from',
  application_of: 'Applied in',
  related_to: 'Related to',
};

export const EDGE_COLORS: Record<EdgeKind, string> = {
  prerequisite_of: '#A78BFA',
  part_of: '#38BDF8',
  derived_from: '#34D399',
  application_of: '#FBBF24',
  related_to: '#5B6478',
};

export const EDGE_LEGEND = EDGE_KINDS.map((kind) => ({
  kind,
  label: EDGE_LABELS[kind],
  color: EDGE_COLORS[kind],
}));

export function isStream(value: string | null | undefined): value is Stream {
  return !!value && (STREAMS as readonly string[]).includes(value);
}

export function isMode(value: string | null | undefined): value is Mode {
  return !!value && (MODES as readonly string[]).includes(value);
}
