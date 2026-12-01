import { getJson } from './http';
import { clean, sentences, shortenDefinition } from './text';

const API = 'https://en.wikipedia.org/w/api.php';
const MAX_LINK_PAGES = 4;

export interface Article {
  /** Resolved (post-redirect) title, spaces not underscores. */
  title: string;
  description?: string;
  /** Plain text with `== Heading ==` markers. */
  extract: string;
  /** Titles of articles linked from this one (main namespace). */
  links: string[];
  /** Free-licensed Wikimedia Commons thumbnail, if the page has one. */
  imageUrl?: string;
}

export interface Definition {
  title: string;
  text: string;
}

export interface WikipediaClient {
  fetchArticle(title: string): Promise<Article>;
  /**
   * One-sentence definitions keyed by the *requested* title, with the title the page really
   * has after redirects ("Table (computing)" -> "Lookup table"). Missing pages are omitted.
   */
  fetchDefinitions(titles: string[]): Promise<Map<string, Definition>>;
  /** Closest real article titles for a name that doesn't exist (best effort). */
  suggest?(name: string): Promise<string[]>;
}

interface ApiPage {
  title: string;
  missing?: boolean;
  extract?: string;
  description?: string;
  thumbnail?: { source: string };
  links?: Array<{ title: string }>;
  pageprops?: { disambiguation?: string };
}

interface ApiResponse {
  query?: {
    pages?: ApiPage[];
    redirects?: Array<{ from: string; to: string }>;
    normalized?: Array<{ from: string; to: string }>;
  };
  continue?: Record<string, string>;
}

function apiUrl(params: Record<string, string>): string {
  return `${API}?${new URLSearchParams(params).toString()}`;
}

const isCommonsThumbnail = (url: string | undefined): url is string =>
  !!url && url.startsWith('https://upload.wikimedia.org/wikipedia/commons/');

export function createWikipediaClient(): WikipediaClient {
  return {
    async fetchArticle(requested) {
      const base: Record<string, string> = {
        action: 'query',
        format: 'json',
        formatversion: '2',
        redirects: '1',
        titles: requested.replace(/_/g, ' '),
        prop: 'extracts|pageimages|description|links|pageprops',
        explaintext: '1',
        exsectionformat: 'wiki',
        piprop: 'thumbnail',
        pithumbsize: '960',
        pilicense: 'free',
        ppprop: 'disambiguation',
        pllimit: 'max',
        plnamespace: '0',
      };

      let page: ApiPage | undefined;
      const links: string[] = [];
      let params = { ...base };

      for (let pageNumber = 0; pageNumber < MAX_LINK_PAGES; pageNumber += 1) {
        const data = await getJson<ApiResponse>(apiUrl(params));
        const current = data.query?.pages?.[0];
        if (!current || current.missing) throw new Error(`Wikipedia has no article "${requested}"`);
        page ??= current;
        for (const link of current.links ?? []) links.push(link.title);
        if (!data.continue?.plcontinue) break;
        params = { ...base, ...data.continue };
      }

      if (!page) throw new Error(`No data for "${requested}"`);
      if (page.pageprops?.disambiguation !== undefined) {
        throw new Error(`"${requested}" is a disambiguation page; pick a specific article`);
      }

      return {
        title: page.title,
        description: page.description,
        extract: page.extract ?? '',
        links,
        imageUrl: isCommonsThumbnail(page.thumbnail?.source) ? page.thumbnail.source : undefined,
      };
    },

    async suggest(name) {
      const url = apiUrl({
        action: 'opensearch',
        format: 'json',
        limit: '4',
        namespace: '0',
        search: name.replace(/_/g, ' '),
      });
      const [, titles] = await getJson<[string, string[], string[], string[]]>(url);
      return titles;
    },

    async fetchDefinitions(titles) {
      const result = new Map<string, Definition>();
      for (let start = 0; start < titles.length; start += 20) {
        const batch = titles.slice(start, start + 20);
        const data = await getJson<ApiResponse>(
          apiUrl({
            action: 'query',
            format: 'json',
            formatversion: '2',
            redirects: '1',
            titles: batch.join('|'),
            prop: 'extracts',
            exintro: '1',
            explaintext: '1',
            exlimit: 'max',
          }),
        );

        // Map each requested title through normalization and redirects to the page it landed on.
        const hop = new Map<string, string>();
        for (const entry of [...(data.query?.normalized ?? []), ...(data.query?.redirects ?? [])]) {
          hop.set(entry.from, entry.to);
        }
        const byTitle = new Map((data.query?.pages ?? []).map((page) => [page.title, page]));

        for (const requested of batch) {
          let landed = requested;
          for (let i = 0; i < 3 && hop.has(landed); i += 1) landed = hop.get(landed) as string;
          const page = byTitle.get(landed);
          if (!page || page.missing || !page.extract) continue;
          const first = sentences(clean(page.extract))[0];
          if (first) result.set(requested, { title: page.title, text: shortenDefinition(first) });
        }
      }
      return result;
    },
  };
}
