'use client';

import { createElement } from 'react';
import { BookOpen, ExternalLink, Lightbulb, Link2, PlayCircle } from 'lucide-react';
import type { ValoraNode } from '@/lib/types';

interface Props {
  node: ValoraNode;
  paperMode: boolean;
  /** Heading level of the article title; sections and subsections follow from it. */
  headingLevel?: 1 | 2 | 3 | 4 | 5;
}

const HEADING_TAGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

function headingTag(level: number): (typeof HEADING_TAGS)[number] {
  return HEADING_TAGS[Math.min(Math.max(level, 1), 6) - 1];
}

export function ReaderContent({ node, paperMode, headingLevel = 1 }: Props) {
  const titleTag = headingTag(headingLevel);
  const sectionTag = headingTag(headingLevel + 1);
  const subTag = headingTag(headingLevel + 2);
  const muted = paperMode ? 'text-paper-muted' : 'text-muted';
  const body = paperMode ? 'text-paper-ink' : 'text-ink/90';

  return (
    <article
      className={
        paperMode
          ? 'valora-paper bg-paper text-paper-ink rounded-2xl p-4 shadow-xl shadow-black/20 sm:p-6'
          : 'bg-panel/80 text-ink rounded-2xl border border-line p-4 sm:p-6'
      }
    >
      <header>
        <p className={`text-[11px] font-medium uppercase tracking-[0.18em] ${muted}`}>
          {node.pillar} · Level {node.difficulty}
        </p>
        {createElement(
          titleTag,
          { className: 'font-read mt-2 text-xl font-semibold leading-tight sm:text-2xl' },
          node.title,
        )}
        <p className={`font-read mt-3 break-words text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
          {node.summary}
        </p>
      </header>

      <div className={`my-6 h-px ${paperMode ? 'bg-black/15' : 'bg-line'}`} />

      <section>
        {createElement(
          sectionTag,
          {
            className: `flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${muted}`,
          },
          createElement(Link2, { className: 'h-3.5 w-3.5', 'aria-hidden': true }),
          'Why it connects',
        )}
        <p className={`font-read mt-2 text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
          {node.whyItConnects}
        </p>
      </section>

      <div className={`my-6 h-px ${paperMode ? 'bg-black/15' : 'bg-line'}`} />

      <section className="max-w-[62ch]">
        {createElement(
          sectionTag,
          {
            className: `flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${muted}`,
          },
          createElement(BookOpen, { className: 'h-3.5 w-3.5', 'aria-hidden': true }),
          'Deep dive',
        )}
        <p className={`font-read mt-3 text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
          {node.deepDive.introduction}
        </p>

        {createElement(subTag, { className: 'mt-6 text-sm font-semibold' }, 'Core principles')}
        <ul className={`font-read mt-2 space-y-2 text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
          {node.deepDive.corePrinciples.map((principle) => (
            <li key={principle} className="flex gap-3">
              <span aria-hidden className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-current opacity-50" />
              <span>{principle}</span>
            </li>
          ))}
        </ul>

        {createElement(subTag, { className: 'mt-6 text-sm font-semibold' }, 'Key terms')}
        <dl className="mt-2 space-y-3">
          {node.deepDive.keyTerms.map((term) => (
            <div key={term.term}>
              <dt className="text-sm font-semibold">{term.term}</dt>
              <dd className={`font-read text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
                {term.definition}
              </dd>
            </div>
          ))}
        </dl>

        {createElement(
          subTag,
          { className: 'mt-6 flex items-center gap-2 text-sm font-semibold' },
          createElement(Lightbulb, { className: 'h-4 w-4', 'aria-hidden': true }),
          'In the real world',
        )}
        <p className={`font-read mt-2 text-[15px] leading-[1.7] sm:text-[16px] ${body}`}>
          {node.deepDive.realWorldExample}
        </p>
      </section>

      {node.media && (
        <figure className={`mt-7 overflow-hidden rounded-xl border ${paperMode ? 'border-black/15' : 'border-line'}`}>
          {/* Local-first app: media is a canonical Wikimedia link rather than a runtime fetch. */}
          <div className={`px-4 py-6 text-center text-xs ${muted}`}>
            <span className="block text-2xl" aria-hidden>
              🖼
            </span>
            <span className="mt-2 block">{node.media.caption}</span>
          </div>
          <figcaption className={`px-4 py-2 text-[11px] ${muted}`}>
            Image: {node.media.alt}
          </figcaption>
        </figure>
      )}

      <div className="mt-7 flex flex-wrap gap-3">
        <a
          href={node.links.wikipediaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`valora-focus-ring inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
            paperMode ? 'border-black/20 hover:bg-black/5' : 'border-line hover:bg-line/40'
          }`}
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          Wikipedia article
        </a>
        <a
          href={node.links.youtubeSearchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`valora-focus-ring inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
            paperMode ? 'border-black/20 hover:bg-black/5' : 'border-line hover:bg-line/40'
          }`}
        >
          <PlayCircle className="h-3.5 w-3.5" aria-hidden />
          Video explanations
        </a>
      </div>
    </article>
  );
}
