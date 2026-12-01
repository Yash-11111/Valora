import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { seedPackSchema } from '../../src/lib/types';
import { buildPack } from '../lib/build-pack';
import { applyMediaBudget, buildPackInput, deriveEdges } from './lib/build-pack-input';
import { setRefresh } from './lib/http';
import { mapArticle, type PackConfig } from './lib/map-article';
import { clean, excerpt, sentences, splitArticle, stripMath, wikiSlug } from './lib/text';
import { createWikipediaClient, type Article, type WikipediaClient } from './lib/wikipedia';
import { parseMarkdownTopics } from './topics-from-markdown';

beforeAll(() => {
  process.env.VALORA_INGEST_CACHE = mkdtempSync(join(tmpdir(), 'valora-ingest-'));
  process.env.VALORA_INGEST_GAP_MS = '0';
  setRefresh(true);
});
afterEach(() => vi.unstubAllGlobals());

describe('text helpers', () => {
  it('strips nested displaystyle math', () => {
    expect(stripMath('A set {\\displaystyle S={\\mathbb {R} }} is open.')).toBe('A set  is open.');
  });

  it('cleans IPA parentheses and spacing', () => {
    expect(clean('Boolean algebra (/ˈbuːliən/ ) is a branch .')).toBe('Boolean algebra is a branch.');
  });

  it('splits lead and sections at every heading level', () => {
    const { lead, sections } = splitArticle('Lead text.\n\n== Uses ==\nUsed widely.\n=== Sub ===\nDeeper.\n== See also ==\nX');
    expect(lead).toBe('Lead text.');
    expect(sections.map((s) => s.heading)).toEqual(['Uses', 'Sub', 'See also']);
    expect(sections[1].body).toBe('Deeper.');
  });

  it('does not split sentences on abbreviations', () => {
    expect(sentences('Use tools, e.g. a compiler. It works. See Fig. 3 for more.')).toEqual([
      'Use tools, e.g. a compiler.',
      'It works.',
      'See Fig. 3 for more.',
    ]);
  });

  it('keeps whole sentences within the limit', () => {
    expect(excerpt(['One two three.', 'Four five six.', 'Seven eight nine.'], 32)).toBe('One two three. Four five six.');
  });

  it('builds URL-safe slugs', () => {
    expect(wikiSlug("Dijkstra's algorithm")).toBe("Dijkstra's_algorithm");
    expect(wikiSlug('C (programming language)')).toBe('C_(programming_language)');
  });
});

const LOGIC_EXTRACT = [
  'A logic gate is a device that performs a Boolean function, a logical operation on one or more binary inputs. It produces a single binary output. Gates are built from transistors in modern hardware. They are the basic building blocks of digital circuits.',
  '',
  '== Types ==',
  'The simplest gate is the NOT gate, which inverts its single input and is widely used.',
  '== Universal gates ==',
  'NAND and NOR gates are universal because any other gate can be built from them alone.',
  '== Applications ==',
  'Logic gates are used in processors, memory chips and almost every digital device. A half adder combines an XOR gate and an AND gate to add two bits.',
  '== See also ==',
  'Something else.',
].join('\n');

const article = (over: Partial<Article> = {}): Article => ({
  title: 'Logic gate',
  description: 'Device implementing a Boolean function',
  extract: LOGIC_EXTRACT,
  links: ['Boolean function', 'Binary number', 'Transistor', 'Digital circuit', 'Mathematics', '1960s'],
  imageUrl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Gate.svg/960px-Gate.svg.png',
  ...over,
});

const definitions = async (titles: string[]) =>
  new Map(titles.map((title) => [title, `${title} is a concept used in digital electronics.`]));

describe('mapArticle', () => {
  const topic = { id: 'technology:logic-gates', wiki: 'Logic_gate', pillar: 'Digital Logic', difficulty: 1 };

  it('fills every field the seed schema needs', async () => {
    const draft = await mapArticle(topic, article(), 1, 'deep-dive', definitions);
    expect(draft.input.sequenceOrder).toBe(2);
    expect(draft.input.summary.length).toBeGreaterThanOrEqual(30);
    expect(draft.input.intro.length).toBeGreaterThanOrEqual(40);
    expect(draft.input.principles).toHaveLength(2);
    expect(draft.input.principles[0]).toMatch(/^Types: /);
    expect(draft.input.example).toContain('processors');
    // Only links that actually appear in the lead paragraph, in reading order ("Binary number" does not).
    expect(draft.input.terms.map(([term]) => term)).toEqual(['Boolean function', 'Transistor', 'Digital circuit']);
    expect(draft.input.terms.map(([term]) => term)).not.toContain('Mathematics');
    expect(draft.input.media).toBeUndefined(); // curated images only; Wikipedia's is a candidate
    expect(draft.wikipediaMedia?.url).toContain('upload.wikimedia.org');
    expect(draft.warnings).toEqual([]);
  });

  it('omits sequenceOrder in explore mode and warns when there is no applications section', async () => {
    const extract = LOGIC_EXTRACT.replace('== Applications ==', '== Misc ==');
    const draft = await mapArticle(topic, article({ extract }), 0, 'explore', definitions);
    expect(draft.input.sequenceOrder).toBeUndefined();
    expect(draft.warnings.join()).toContain('no usable examples');
  });
});

describe('deriveEdges', () => {
  const draft = (id: string, leadLinks: string[], names: string[]) =>
    ({ input: { id }, leadLinks, names, warnings: [] }) as never;

  it('turns lead links between pack topics into edges and skips list neighbours', () => {
    const drafts = [
      draft('s:a', [], ['a']),
      draft('s:b', ['a'], ['b']), // neighbour of a: already on the spine
      draft('s:c', ['a', 'b'], ['c']), // a -> c is real; b -> c is a spine neighbour
      draft('s:d', ['zzz'], ['d']),
    ];
    expect(deriveEdges(drafts, 'deep-dive')).toEqual([['s:a', 's:c', 'prerequisite_of']]);
    expect(deriveEdges(drafts, 'explore')).toEqual([['s:c', 's:a', 'related_to']]);
  });

  it('marks forward mentions as related, not prerequisite', () => {
    const drafts = [draft('s:a', ['c'], ['a']), draft('s:b', [], ['b']), draft('s:c', [], ['c'])];
    expect(deriveEdges(drafts, 'deep-dive')).toEqual([['s:a', 's:c', 'related_to']]);
  });
});

describe('applyMediaBudget', () => {
  const media = { url: 'https://upload.wikimedia.org/wikipedia/commons/a.png', caption: 'c', alt: 'a' };
  const node = (id: string, pillar: string, curated: boolean, candidate: boolean) =>
    ({ input: { id, pillar, ...(curated ? { media } : {}) }, ...(candidate ? { wikipediaMedia: media } : {}) }) as never;

  it('keeps curated images and leaves a pack that already meets the target alone', () => {
    const drafts = Array.from({ length: 8 }, (_, i) => node(`s:${i}`, 'p', i < 2, true));
    expect(applyMediaBudget(drafts)).toMatchObject({ withMedia: 2, curated: 2, fromWikipedia: 0 });
  });

  it('tops up from Wikipedia, favouring pillars with the fewest images', () => {
    const drafts = [
      node('s:0', 'a', true, false),
      node('s:1', 'a', false, true),
      node('s:2', 'b', false, true),
      node('s:3', 'b', false, false),
    ];
    const stats = applyMediaBudget(drafts) as { withMedia: number };
    expect(stats.withMedia).toBe(1); // target round(4 * 0.25) = 1, already met
    const bigger = [...drafts, node('s:4', 'c', false, false), node('s:5', 'c', false, false), node('s:6', 'c', false, false), node('s:7', 'c', false, false)];
    applyMediaBudget(bigger); // target 2: one more image, taken from pillar b (a already has one)
    expect((bigger[2] as { input: { media?: unknown } }).input.media).toBeDefined();
    expect((bigger[1] as { input: { media?: unknown } }).input.media).toBeUndefined();
  });
});

describe('buildPackInput', () => {
  it('produces a pack that passes the real seed schema', async () => {
    const config: PackConfig = {
      stream: 'technology',
      mode: 'deep-dive',
      title: 'Technology · Deep Dive',
      description: 'A path from binary logic to machine learning.',
      entry: 'technology:logic-gates',
      pillars: ['Digital Logic'],
      topics: [
        { id: 'technology:logic-gates', wiki: 'Logic_gate', pillar: 'Digital Logic', difficulty: 1 },
        { id: 'technology:transistors', title: 'Transistors', wiki: 'Transistor', pillar: 'Digital Logic', difficulty: 2 },
      ],
    };
    const client: WikipediaClient = {
      fetchArticle: async (title) =>
        title === 'Transistor'
          ? article({ title: 'Transistor', links: ['Logic gate', 'Boolean function', 'Digital circuit'] })
          : article(),
      fetchDefinitions: definitions,
    };
    const { pack } = await buildPackInput(config, client);
    expect(seedPackSchema.safeParse(buildPack(pack)).success).toBe(true);
    expect(pack.nodes[0].why).toBe('The starting point of the Digital Logic path; leads into Transistors.');
    expect(pack.nodes[1].why).toBe('Builds on Logic gate to complete the Digital Logic path.');
  });
});

describe('Wikipedia client (mocked fetch)', () => {
  const page = (over: object) => ({ title: 'Logic gate', extract: 'Lead.', ...over });
  const respond = (body: unknown) => ({ ok: true, status: 200, text: async () => JSON.stringify(body), headers: new Headers() });

  it('follows link continuation and keeps only commons images', async () => {
    const urls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url);
      return respond(
        urls.length === 1
          ? {
              continue: { plcontinue: '1|0|Next', continue: '||' },
              query: { pages: [page({ links: [{ title: 'A' }], thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/x.png' } })] },
            }
          : { query: { pages: [page({ links: [{ title: 'B' }] })] } },
      );
    });
    const result = await createWikipediaClient().fetchArticle('Logic_gate');
    expect(result.links).toEqual(['A', 'B']);
    expect(result.imageUrl).toBeUndefined(); // en/ = local, possibly non-free upload
    expect(urls[0]).toContain('titles=Logic+gate');
    expect(urls[1]).toContain('plcontinue=1%7C0%7CNext');
  });

  it('rejects missing and disambiguation pages with a clear message', async () => {
    vi.stubGlobal('fetch', async () => respond({ query: { pages: [{ title: 'Nope', missing: true }] } }));
    await expect(createWikipediaClient().fetchArticle('Nope')).rejects.toThrow('no article');
    vi.stubGlobal('fetch', async () => respond({ query: { pages: [page({ pageprops: { disambiguation: '' } })] } }));
    await expect(createWikipediaClient().fetchArticle('Mercury')).rejects.toThrow('disambiguation');
  });

  it('maps definitions back through redirects', async () => {
    vi.stubGlobal('fetch', async () =>
      respond({
        query: {
          redirects: [{ from: 'Logic gates', to: 'Logic gate' }],
          pages: [page({ extract: 'A logic gate is a device that performs a Boolean function. Another sentence.' })],
        },
      }),
    );
    const defs = await createWikipediaClient().fetchDefinitions(['Logic gates', 'Missing page']);
    expect(defs.get('Logic gates')).toBe('A logic gate is a device that performs a Boolean function.');
    expect(defs.has('Missing page')).toBe(false);
  });
});

describe('parseMarkdownTopics', () => {
  it('reads headings as pillars and top-level items as topics', () => {
    const md = [
      '## Algorithms',
      '- [ ] **Big-O notation**',
      '  - [ ] [Some video (video)](https://x.test)',
      '- [Graph theory](https://x.test/graphs) - intro',
      '```',
      '- not a topic',
      '```',
      '## Networks',
      '* Routing',
    ].join('\n');
    expect(parseMarkdownTopics(md)).toEqual([
      { pillar: 'Algorithms', title: 'Big-O notation' },
      { pillar: 'Algorithms', title: 'Graph theory' },
      { pillar: 'Networks', title: 'Routing' },
    ]);
  });
});
