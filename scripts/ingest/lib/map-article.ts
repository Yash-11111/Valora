import type { Mode, Stream } from '../../../src/lib/types';
import type { SeedNodeInput } from '../../seed-data/shared';
import type { Article, Definition } from './wikipedia';
import {
  excerpt,
  normalizeTitle,
  sentences,
  shortenDefinition,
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
  /^(see also|references?|external links?|further reading|notes?|bibliography|footnotes|sources|citations|history|etymology|gallery|literature|in popular culture|general references|works cited|terminology|notation|origins?|background|timeline)\b/i;
const EXAMPLE_SECTION = /(application|\buses?\b|usage|example|in practice|implementation|real[- ]world|applied)/i;
const GENERIC_TERMS = new Set([
  'mathematics', 'science', 'computer', 'technology', 'engineering', 'physics', 'biology', 'chemistry',
  'history', 'psychology', 'computing', 'computer science', 'united states', 'united kingdom', 'europe',
  'english language', 'research', 'information', 'data', 'system', 'theory',
]);

const DEFINITIONAL = /\b(?:is|are|was|were|refers? to|means?|denotes?|describes?)\b/i;
const USAGE =
  /\b(?:is|are|was|were)\s+(?:\w+\s+){0,2}?(?:used|applied|employed)\s+(?:in|for|to|by)\b|\bfor (?:example|instance)\b|\bsuch as\b|\bapplications? (?:include|of)\b/i;
const GENERIC_HEADING = /^(overview|introduction|definitions?|description|general|basics?|fundamentals)$/i;

const MIN_SENTENCE = 30;
const MIN_EXAMPLE = 40;
/** Formula-heavy sentences ("h:U→{0,...,m−1} maps…") make poor principles. */
const looksLikeMath = (sentence: string): boolean =>
  (sentence.match(/[→∈∉⊂⊆∀∃≤≥≠∑∏∫{}]/g) ?? []).length >= 3;
const firstUsableSentence = (text: string): string | undefined =>
  sentences(text).find((sentence) => sentence.length >= MIN_SENTENCE && !looksLikeMath(sentence));

export async function mapArticle(
  topic: TopicConfig,
  article: Article,
  index: number,
  mode: Mode,
  fetchDefinitions: (titles: string[]) => Promise<Map<string, Definition>>,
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
  const usedHeadings = new Set<string>();
  for (const section of principleSections) {
    if (principles.length === 3) break;
    // "Load factor" and "Load factor for open addressing" are one idea; take only the first.
    const family = section.heading.toLowerCase().split(/\s+/).slice(0, 2).join(' ');
    if (usedHeadings.has(family)) continue;
    const sentence = firstUsableSentence(section.body);
    if (!sentence) continue;
    usedSections.add(section);
    usedHeadings.add(family);
    const labelled = section.heading.length <= 40 && !GENERIC_HEADING.test(section.heading);
    principles.push(shortenDefinition(labelled ? `${section.heading}: ${sentence}` : sentence, 240));
  }
  // Not enough distinct sections: borrow further sentences from sections, then from the lead.
  const spare = [
    ...usable.flatMap((section) => sentences(section.body).slice(1)),
    ...introSource,
    ...leadSentences,
  ].filter((sentence) => sentence.length >= MIN_SENTENCE && !looksLikeMath(sentence));
  for (const sentence of spare) {
    if (principles.length >= 2) break;
    const candidate = shortenDefinition(sentence, 240);
    if (!principles.includes(candidate)) principles.push(candidate);
  }
  if (principles.length < 2) warnings.push('fewer than 2 principles');

  if (example.length < MIN_EXAMPLE) {
    // No "Applications" section: look for a sentence that says what the thing is used for.
    const topicWords = normalizeTitle(stripDisambiguation(article.title))
      .split(/\s+/)
      .filter((word) => word.length >= 4)
      .map((word) => word.replace(/s$/, ''));
    const usageSentences = [...usable.map((section) => section.body), lead]
      .flatMap((text) => sentences(text))
      .filter((sentence) => sentence.length >= 60 && sentence.length <= 300 && USAGE.test(sentence));
    // Prefer a sentence about this topic ("Logic gates are used in…") over one about, say, drawing standards.
    const usage =
      usageSentences.find((sentence) => topicWords.some((word) => sentence.toLowerCase().includes(word))) ??
      usageSentences[0];
    const unused = principleSections.filter((section) => !usedSections.has(section));
    const candidates = [
      usage ?? '',
      ...unused.map((section) => excerpt(sentences(section.body), 280)),
      excerpt(leadSentences.slice(-2), 280),
      excerpt(leadSentences, 280),
    ];
    example = candidates.find((text) => text.length >= MIN_EXAMPLE) ?? example;
    warnings.push(
      usage ? 'no applications section (example inferred from a usage sentence)' : 'no applications section (generic fallback example)',
    );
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
  const seenTerms = new Set<string>();
  const tryTerms = async (links: string[]) => {
    const definitions = await fetchDefinitions(links);
    for (const link of links) {
      const found = definitions.get(link);
      if (!found || terms.length >= 4) continue;
      // Label with the page the link really lands on ("Table (computing)" -> "Lookup table").
      const label = stripDisambiguation(found.title);
      const key = normalizeTitle(label);
      if (ownNames.has(key) || ownNames.has(normalizeTitle(found.title)) || seenTerms.has(key)) continue;
      // Skip stubs and non-definitions ("Deutsches Institut für Normung e.V.").
      if (found.text.length < 25 || !DEFINITIONAL.test(found.text)) continue;
      seenTerms.add(key);
      terms.push([label, found.text]);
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
