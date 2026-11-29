'use client';

import { BookOpen, ExternalLink, Lightbulb, Link2, PlayCircle } from 'lucide-react';
import type { ValoraNode } from '@/lib/types';

interface Props {
  node: ValoraNode;
  paperMode: boolean;
}

export function ReaderContent({ node, paperMode }: Props) {
  return (
    <article
      className={
        paperMode
          ? 'bg-paper text-paper-ink rounded-2xl p-4 shadow-xl shadow-black/20 sm:p-6'
          : 'bg-panel/80 text-ink rounded-2xl border border-line p-4 sm:p-6'
      }
    >
      <header>
        <p className={`text-[11px] font-medium uppercase tracking-[0.18em] ${paperMode ? 'opacity-55' : 'text-muted'}`}>
          {node.pillar} · Level {node.difficulty}
        </p>
        <h1 className="font-read mt-2 text-xl font-semibold leading-tight sm:text-2xl">{node.title}</h1>
        <p className={`font-read mt-3 break-words text-[15px] leading-[1.7] sm:text-[16px] ${paperMode ? 'opacity-85' : 'text-ink/90'}`}>
          {node.summary}
        </p>
      </header>

      <div className={`my-6 h-px ${paperMode ? 'bg-black/10' : 'bg-line'}`} />

      <section>
        <h2 className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${paperMode ? 'opacity-60' : 'text-muted'}`}>
          <Link2 className="h-3.5 w-3.5" aria-hidden />
          Why it connects
        </h2>
        <p className={`font-read mt-2 text-[15px] leading-[1.7] sm:text-[16px] ${paperMode ? 'opacity-85' : 'text-ink/90'}`}>
          {node.whyItConnects}
        </p>
      </section>

      <div className={`my-6 h-px ${paperMode ? 'bg-black/10' : 'bg-line'}`} />

      <section className="max-w-[62ch]">
        <h2 className={`flex items-center gap-2 text-xs font-semibold uppercase tracking-wider ${paperMode ? 'opacity-60' : 'text-muted'}`}>
          <BookOpen className="h-3.5 w-3.5" aria-hidden />
          Deep dive
        </h2>
        <p className="font-read mt-3 text-[15px] leading-[1.7] sm:text-[16px]">{node.deepDive.introduction}</p>

        <h3 className="mt-6 text-sm font-semibold">Core principles</h3>
        <ul className={`font-read mt-2 space-y-2 text-[15px] leading-[1.7] sm:text-[16px] ${paperMode ? 'opacity-90' : 'text-ink/90'}`}>
          {node.deepDive.corePrinciples.map((principle) => (
            <li key={principle} className="flex gap-3">
              <span aria-hidden className="mt-2.5 h-1 w-1 shrink-0 rounded-full bg-current opacity-50" />
              <span>{principle}</span>
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-sm font-semibold">Key terms</h3>
        <dl className="mt-2 space-y-3">
          {node.deepDive.keyTerms.map((term) => (
            <div key={term.term}>
              <dt className="text-sm font-semibold">{term.term}</dt>
              <dd className={`font-read text-[15px] leading-[1.7] sm:text-[16px] ${paperMode ? 'opacity-85' : 'text-ink/85'}`}>
                {term.definition}
              </dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-6 flex items-center gap-2 text-sm font-semibold">
          <Lightbulb className="h-4 w-4" aria-hidden />
          In the real world
        </h3>
        <p className="font-read mt-2 text-[15px] leading-[1.7] sm:text-[16px]">{node.deepDive.realWorldExample}</p>
      </section>

      {node.media && (
        <figure className={`mt-7 overflow-hidden rounded-xl border ${paperMode ? 'border-black/10' : 'border-line'}`}>
          {/* Local-first app: media is a canonical Wikimedia link rather than a runtime fetch. */}
          <div className={`px-4 py-6 text-center text-xs ${paperMode ? 'opacity-60' : 'text-muted'}`}>
            <span className="block text-2xl">🖼</span>
            <span className="mt-2 block">{node.media.caption}</span>
          </div>
          <figcaption className={`px-4 py-2 text-[11px] ${paperMode ? 'opacity-50' : 'text-muted'}`}>
            Image: {node.media.alt}
          </figcaption>
        </figure>
      )}

      <div className="mt-7 flex flex-wrap gap-3">
        <a
          href={node.links.wikipediaUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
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
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs transition-colors ${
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
