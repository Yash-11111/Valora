export interface Section {
  heading: string;
  body: string;
}

/** Remove `{\displaystyle ...}` blocks (balanced braces) that explaintext leaves behind for math. */
export function stripMath(text: string): string {
  let out = '';
  let i = 0;
  while (i < text.length) {
    if (text.startsWith('{\\displaystyle', i)) {
      let depth = 0;
      let j = i;
      for (; j < text.length; j += 1) {
        if (text[j] === '{') depth += 1;
        else if (text[j] === '}') {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        }
      }
      i = j;
    } else {
      out += text[i];
      i += 1;
    }
  }
  return out;
}

/** Normalise one block of article text: no math leftovers, IPA, empty brackets or stray spacing. */
export function clean(text: string): string {
  return stripMath(text)
    .replace(/\s*\([^()]*[\u0250-\u02ff][^()]*\)/g, '') // pronunciations like (/ˈbuːliən/)
    .replace(/\s*\((?:see|cf\.|compare)\b[^()]*\)/gi, '') // "(see ideal and real op-amps for comparison)"
    .replace(/\s*\(\s*[,;]?\s*\)/g, '') // parentheses emptied by the steps above
    .replace(/\s*\[\s*\]/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/ *\n */g, '\n')
    .trim();
}

/** Split `== Heading ==` style plain text into the lead and its sections (all levels, flat). */
export function splitArticle(extract: string): { lead: string; sections: Section[] } {
  const parts = extract.split(/^(={2,6})[ \t]*(.+?)[ \t]*\1[ \t]*$/m);
  const lead = clean(parts[0] ?? '');
  const sections: Section[] = [];
  for (let i = 1; i + 2 < parts.length; i += 3) {
    const heading = (parts[i + 1] ?? '').trim();
    const body = clean(parts[i + 2] ?? '');
    if (heading) sections.push({ heading, body });
  }
  return { lead, sections };
}

const ABBREVIATION_END = /\b(?:e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|St|Fig|approx|c|ca|U\.S)\.$/i;

export function sentences(text: string): string[] {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (!flat) return [];
  const pieces = flat.split(/(?<=[.!?])\s+(?=[A-Z0-9"“‘(])/);
  const out: string[] = [];
  for (const piece of pieces) {
    const previous = out[out.length - 1];
    // Also keep initials together: "Henry M. Sheffer".
    if (previous !== undefined && (ABBREVIATION_END.test(previous) || /(?:^|\s)[A-Z]\.$/.test(previous))) {
      out[out.length - 1] = `${previous} ${piece}`;
    } else {
      out.push(piece);
    }
  }
  return out;
}

/** Cut at a word boundary, adding an ellipsis. */
export function truncate(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxChars * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[,;:\s]+$/, '')}…`;
}

/** Whole sentences up to maxChars; always at least one (truncated if it alone is too long). */
export function excerpt(list: string[], maxChars: number): string {
  if (list.length === 0) return '';
  let out = list[0];
  if (out.length > maxChars) return truncate(out, maxChars);
  for (const next of list.slice(1)) {
    if (`${out} ${next}`.length > maxChars) break;
    out = `${out} ${next}`;
  }
  return out;
}

/**
 * Make a definition sentence short enough for a glossary without cutting it mid-thought:
 * drop parenthetical asides first, then cut at a clause boundary.
 */
export function shortenDefinition(sentence: string, max = 240): string {
  let text = sentence.trim();
  if (text.length > 180) text = text.replace(/\s*\([^()]*\)/g, '').replace(/\s+/g, ' ');
  if (text.length <= max) return text;
  const head = text.slice(0, max);
  const clause = Math.max(head.lastIndexOf('; '), head.lastIndexOf(', '));
  if (clause >= 100) return `${head.slice(0, clause)}.`;
  return truncate(text, max);
}

/** "Gate (logic)" -> "Gate" */
export function stripDisambiguation(title: string): string {
  return title.replace(/\s*\([^)]*\)\s*$/, '').trim() || title;
}

/** Wikipedia slug that is safe inside https://en.wikipedia.org/wiki/<slug> */
export function wikiSlug(title: string): string {
  return encodeURIComponent(title.trim().replace(/ /g, '_'))
    .replace(/%28/g, '(')
    .replace(/%29/g, ')')
    .replace(/%3A/gi, ':')
    .replace(/%2C/gi, ',')
    .replace(/%27/g, "'");
}

export function normalizeTitle(title: string): string {
  return title.replace(/_/g, ' ').trim().toLowerCase();
}
