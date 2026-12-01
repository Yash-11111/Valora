import type { Mode, Stream } from '../../../src/lib/types';
import type { SeedNodeInput } from '../../seed-data/shared';
import type { Article } from './wikipedia';
import {
  excerpt,
  normalizeTitle,
  sentences,
  splitArticle,
  stripDisambiguation,
  truncate,
  wikiSlug,
} from './text';

export interface TopicConfig {
  id: string;
  /** Display title; defaults to the Wikipedia article title. */
  title?: string;
  /** Wikipedia article title or slug. */
  wiki: string;
  pillar: string;
  difficulty: number;
  /** Curated image (Wikimedia Commons). Always kept; Wikipedia's page image is only a fallback. */
  media?: { url: string; caption: string; alt: string };
}

export interface PackConfig {
  stream: Stream;
  mode: Mode;
  title: string;
  description: string;
  /** Node id the pack opens on. */
  entry: string;
  pillars: string[];
  topics: TopicConfig[];
}

export interface NodeDraft {
  /** `why` is filled in later, once neighbours are known. `media` is set only for curated images. */
  input: Omit<SeedNodeInput, 'why'>;
  /** Wikipedia's page image, used only if the pack needs more images (see applyMediaBudget). */
  wikipediaMedia?: NonNullable<SeedNodeInput['media']>;
  /** Normalised titles of articles linked from the lead paragraph, in reading order. */
  leadLinks: string[];
  /** Normalised titles that identify this article (config slug + resolved title). */
  names: string[];
  warnings: string[];
}

const SKIP_SECTION =
  /^(see also|references?|external links?|further reading|notes?|bibliography|footnotes|sources|citations|history|etymology|gallery|literature|in popular culture|general references|works cited|terminology|notation)$/i;
const EXAMPLE_SECTION = /(application|\buses?\b|usage|example|in practice|implementation|real[- ]world|applied)/i;
const GENERIC_TERMS = new Set([
  'mathematics', 'science', 'computer', 'technology', 'engineering', 'physics', 'biology', 'chemistry',
  'history', 'psychology', 'computing', 'computer science', 'united states', 'united kingdom', 'europe',
  'english language', 'research', 'information', 'data', 'system', 'theory',
]);

const MIN_SENTENCE = 30;
const MIN_EXAMPLE = 40;
const firstUsableSentence = (text: string): string | undefined =>
  sentences(text).find((sentence) => sentence.length >= MIN_SENTENCE);

export async function mapArticle(
  topic: TopicConfig,
  article: Article,
  index: number,
  mode: Mode,
  fetchDefinitions: (titles: string[]) => Promise<Map<string, string>>,
): Promise<NodeDraft> {
  const warnings: string[] = [];
  const title = topic.title ?? stripDisambiguation(article.title);
  const { lead, sections } = splitArticle(article.extract);
  const leadSentences = sentences(lead);
  if (leadSentences.length === 0) warnings.push('empty lead');

  // summary + intro: the lead, split so the two don't repeat each other.
  let summaryCount = 1;
  while (summaryCount < leadSentences.length && leadSentences.slice(0, summaryCount).join(' ').length < 140) {
    summaryCount += 1;
  }
  const summary = excerpt(leadSentences.slice(0, summaryCount), 300);
  const introSource = leadSentences.slice(summaryCount);
  const afterSummary = introSource.length > 0 ? excerpt(introSource, 700) : '';
  // A one-line remainder makes a poor introduction; fall back to the whole lead.
  const intro = afterSummary.length >= 60 ? afterSummary : excerpt(leadSentences, 700);

  // example: an "Applications"-style section if one exists.
  const usable = sections.filter((section) => !SKIP_SECTION.test(section.heading) && section.body.length >= 50);
  const exampleSection = usable.find((section) => EXAMPLE_SECTION.test(section.heading));
  let example = exampleSection ? excerpt(sentences(exampleSection.body), 280) : '';

  // principles: first real sentence of up to three other sections.
  const principleSections = usable.filter((section) => section !== exampleSection);
  const principles: string[] = [];
  const usedSections = new Set<(typeof usable)[number]>();
  for (const section of principleSections) {
    if (principles.length === 3) break;
    const sentence = firstUsableSentence(section.body);
    if (!sentence) continue;
    usedSections.add(section);
    principles.push(truncate(section.heading.length <= 40 ? `${section.heading}: ${sentence}` : sentence, 240));
  }
  // Not enough distinct sections: borrow further sentences from sections, then from the lead.
  const spare = [
    ...usable.flatMap((section) => sentences(section.body).slice(1)),
    ...introSource,
    ...leadSentences,
  ].filter((sentence) => sentence.length >= MIN_SENTENCE);
  for (const sentence of spare) {
    if (principles.length >= 2) break;
    const candidate = truncate(sentence, 240);
    if (!principles.includes(candidate)) principles.push(candidate);
  }
  if (principles.length < 2) warnings.push('fewer than 2 principles');

  if (example.length < MIN_EXAMPLE) {
    const unused = principleSections.filter((section) => !usedSections.has(section));
    const candidates = [
      ...unused.map((section) => excerpt(sentences(section.body), 280)),
      excerpt(leadSentences.slice(-2), 280),
      excerpt(leadSentences, 280),
    ];
    example = candidates.find((text) => text.length >= MIN_EXAMPLE) ?? example;
    warnings.push('no usable examples/applications section (used fallback text)');
  }

  // key terms: articles linked from the lead, defined by their own first sentence.
  const leadLower = lead.toLowerCase();
  const ownNames = new Set([normalizeTitle(article.title), normalizeTitle(topic.wiki)]);
  const eligible = [...new Set(article.links)].filter((link) => {
    const name = normalizeTitle(link);
    return !ownNames.has(name) && !GENERIC_TERMS.has(name) && !/^\d/.test(link) && !/^list of /i.test(link);
  });
  const positioned = eligible
    .map((link) => ({ link, at: leadLower.indexOf(normalizeTitle(stripDisambiguation(link))) }))
    .filter((entry) => entry.at >= 0)
    .sort((a, b) => a.at - b.at);
  const leadLinks = positioned.map((entry) => normalizeTitle(entry.link));

  const terms: Array<[string, string]> = [];
  const tryTerms = async (links: string[]) => {
    const definitions = await fetchDefinitions(links);
    for (const link of links) {
      const definition = definitions.get(link);
      if (definition && definition.length >= 25 && terms.length < 4) {
        terms.push([stripDisambiguation(link), definition]);
      }
    }
  };
  await tryTerms(positioned.slice(0, 8).map((entry) => entry.link));
  if (terms.length < 2) {
    const used = new Set(positioned.slice(0, 8).map((entry) => entry.link));
    const rest = eligible.filter((link) => !used.has(link)).slice(0, 8);
    if (rest.length > 0) await tryTerms(rest);
  }
  if (terms.length < 2) warnings.push('fewer than 2 key terms');

  const wikipediaMedia = article.imageUrl
    ? {
        url: article.imageUrl,
        caption: article.description
          ? `${article.description.charAt(0).toUpperCase()}${article.description.slice(1)}`
          : title,
        alt: `Illustration for ${title}`,
      }
    : undefined;

  return {
    input: {
      id: topic.id,
      title,
      pillar: topic.pillar,
      difficulty: topic.difficulty,
      ...(mode === 'deep-dive' ? { sequenceOrder: index + 1 } : {}),
      summary,
      intro,
      principles,
      terms,
      example,
      wiki: wikiSlug(article.title),
      ...(topic.media ? { media: topic.media } : {}),
    },
    ...(wikipediaMedia ? { wikipediaMedia } : {}),
    leadLinks,
    names: [...ownNames],
    warnings,
  };
}
