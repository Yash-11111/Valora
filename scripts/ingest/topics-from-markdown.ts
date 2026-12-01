/**
 * Draft a topic list from a markdown README (awesome lists, study roadmaps, checklists).
 *
 *   npx tsx scripts/ingest/topics-from-markdown.ts <raw-markdown-url> [--resolve] [--depth=1] [--section=<regex>]
 *
 * Headings become pillars, top-level list items become topics. Output is a JSON array on
 * stdout for you to curate and paste into a scripts/ingest/topics/*.json file.
 * Only topic *names* are taken, never the repo's prose. Check the repo's licence and
 * credit it if you keep its structure.
 *
 * READMEs are noisy (translations, book lists, interview tips). `--section` keeps only items
 * whose nearest heading matches the regex, e.g. --section="Data Structures|Sorting|Graphs".
 *
 * `--resolve` looks each name up with Wikipedia's search and fills in `wiki`; check the
 * matches by eye, search is fuzzy.
 */
import { getJson, getText } from './lib/http';
import { wikiSlug } from './lib/text';

interface Draft {
  pillar: string;
  title: string;
  wiki: string | null;
  difficulty: number;
}

/** Drop obvious non-topics: sentences, questions, "Notes:", "(23 videos)" resources, URLs. */
function isTopicLike(title: string): boolean {
  return (
    title.length >= 3 &&
    title.length <= 60 &&
    !/^https?:/i.test(title) &&
    !/[:?!]$/.test(title) &&
    !/\(\d+ videos?\)/i.test(title) &&
    title.split(/\s+/).length <= 8
  );
}

export function parseMarkdownTopics(markdown: string, depth = 1): Array<{ pillar: string; title: string }> {
  const out: Array<{ pillar: string; title: string }> = [];
  let pillar = 'Uncategorised';
  let inCode = false;

  for (const rawLine of markdown.split(/\r?\n/)) {
    if (/^\s*```/.test(rawLine)) inCode = !inCode;
    if (inCode) continue;

    const heading = /^#{1,4}\s+(.+?)\s*#*$/.exec(rawLine);
    if (heading) {
      pillar = heading[1].replace(/[*_`]|\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
      continue;
    }

    const item = /^(\s*)[-*+]\s+(?:\[[ xX]\]\s+)?(.+)$/.exec(rawLine);
    if (!item) continue;
    const indentLevel = Math.floor(item[1].replace(/\t/g, '  ').length / 2);
    if (indentLevel >= depth) continue;

    // "[Name](url) - blurb", "**Name**", or plain text.
    const body = item[2];
    const link = /^\[([^\]]+)\]\([^)]*\)/.exec(body);
    const bold = /^\*\*(.+?)\*\*/.exec(body);
    const title = (link?.[1] ?? bold?.[1] ?? body.split(/\s[-–—:]\s/)[0])
      .replace(/^#+\s*/, '')
      .replace(/[*_`]/g, '')
      .replace(/\s+/g, ' ')
      .replace(/\s*\((?:video|videos|slides|article|book|pdf)\)\s*$/i, '')
      .trim();
    if (isTopicLike(title)) out.push({ pillar, title });
  }
  return out;
}

async function resolveTitle(name: string): Promise<string | null> {
  const url = `https://en.wikipedia.org/w/api.php?${new URLSearchParams({
    action: 'opensearch',
    format: 'json',
    limit: '1',
    namespace: '0',
    search: name,
  })}`;
  const [, titles] = await getJson<[string, string[], string[], string[]]>(url);
  return titles[0] ? wikiSlug(titles[0]) : null;
}

async function main() {
  const args = process.argv.slice(2);
  const url = args.find((arg) => /^https?:\/\//.test(arg));
  if (!url) {
    console.error('Usage: topics-from-markdown.ts <raw-markdown-url> [--resolve] [--depth=1] [--section=<regex>]');
    process.exit(1);
  }
  const depth = Number(args.find((arg) => arg.startsWith('--depth='))?.split('=')[1] ?? '1');
  const sectionFilter = args.find((arg) => arg.startsWith('--section='))?.slice('--section='.length);
  const sectionPattern = sectionFilter ? new RegExp(sectionFilter, 'i') : undefined;
  const parsed = parseMarkdownTopics(await getText(url), depth).filter(
    ({ pillar }) => !sectionPattern || sectionPattern.test(pillar),
  );

  const seen = new Set<string>();
  const drafts: Draft[] = [];
  for (const { pillar, title } of parsed) {
    if (seen.has(title.toLowerCase())) continue;
    seen.add(title.toLowerCase());
    drafts.push({ pillar, title, wiki: args.includes('--resolve') ? await resolveTitle(title) : null, difficulty: 1 });
  }
  console.log(JSON.stringify(drafts, null, 2));
}

// Only run as a CLI, so the parser stays importable from tests.
if (process.argv[1] && /topics-from-markdown\.[cm]?[jt]s$/.test(process.argv[1])) {
  void main();
}
