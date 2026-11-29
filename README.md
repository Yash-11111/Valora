# VALORA

VALORA is a local-first, deterministic visual knowledge explorer and adaptive learning app. MVP 1 ships four bundled streams — Psychology, History, Science, and Technology — with interactive graphs, guided reading, and learner state that stays entirely in the browser.

No account, backend, database, analytics, or live AI API is required.

## Highlights

- **Two ways to learn**
  - **Explore:** a full-bleed radial cluster graph with a 420px glass field-notes drawer on desktop and a bottom sheet on mobile.
  - **Deep Dive:** a 50/50 dagre curriculum graph and study reader with progress, bookmarking, paper mode, and **Mark Understood & Next**.
- **Deterministic engine:** local scoring for next concepts, seeded force layout, dagre layout, and a sliding 10-node lookahead buffer.
- **Rich local content:** 8 zod-validated seed packs with summaries, connections, long-form deep dives, key terms, real-world examples, optional Wikimedia metadata, and canonical Wikipedia/YouTube links.
- **Graceful search:** autocomplete over bundled concepts; unknown topics show nearby matches and Surprise Me instead of fabricated placeholders.
- **Persistent progress:** visited nodes, understood nodes, bookmarks, paper preference, active stream/mode, and revealed frontier are saved to `localStorage`.
- **Future-ready boundary:** `src/lib/expansion/` isolates the local provider behind an async `expandSubgraph()` API so an LLM-backed provider can be swapped in later without touching the UI.

## Stack

- Next.js 16 App Router
- React 19
- TypeScript
- Tailwind CSS v4
- `@xyflow/react` for the graph canvas
- `dagre` and `d3-force` for deterministic layouts
- `zod` for seed and state validation
- `lucide-react` for icons
- Vitest + jsdom and Testing Library for engine, storage, and accessibility component tests
- `tsx` for seed generation/validation scripts

UI type uses Plus Jakarta Sans; long-form reading uses Newsreader.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

Production build:

```bash
npm run build
npm start
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the Next.js development server. |
| `npm run build` | Create an optimized production build. |
| `npm start` | Serve a production build. |
| `npm run typecheck` | Run TypeScript with no emit. |
| `npm test` | Run the Vitest suite (engine, seed aliases, journey reconciliation, top-pick, storage hardening, keyboard accessibility). |
| `npm run validate:seeds` | Validate all generated seed packs against schema and integrity rules. |
| `npx tsx scripts/generate-seeds.ts` | Regenerate committed JSON packs from the compact authoring modules. |
| `npm run lint` | Run ESLint. |

## Project structure

```text
src/
  app/
    layout.tsx                 Root layout, fonts, provider, metadata
    page.tsx                   Dashboard route
    workspace/page.tsx         Suspense-wrapped workspace route
    globals.css                Theme tokens and global styles
  components/
    dashboard/                 Search, stream cards, mode modal, dashboard shell
    workspace/                 React Flow graph, custom nodes, readers, workspace shell
  data/seeds/                  Generated JSON packs and registry/search index
  lib/
    types.ts                   Zod schemas, shared types, theme constants
    engine/                    Recommender, layouts, buffer manager, pure journey/top-pick helpers, tests
    expansion/                 Provider boundary and local deterministic implementation
    store/                     Hardened localStorage layer and React context
scripts/
  generate-seeds.ts            Seed pack generator
  validate-seeds.ts            Seed pack validator
  seed-data/                   Compact source modules for seed authoring
```

## Seed data workflow

Generated JSON packs live in `src/data/seeds/`. The committed JSON is the runtime source of truth; the compact authoring modules live in `scripts/seed-data/`.

1. Edit the relevant module in `scripts/seed-data/`.
2. Regenerate packs:

   ```bash
   npx tsx scripts/generate-seeds.ts
   ```

3. Validate them:

   ```bash
   npm run validate:seeds
   ```

The current bundle contains:

| Stream | Mode | Nodes | Edges |
| --- | --- | ---: | ---: |
| Psychology | Deep Dive | 40 | 50 |
| Psychology | Explore | 34 | 52 |
| History | Deep Dive | 40 | 50 |
| History | Explore | 32 | 47 |
| Science | Deep Dive | 40 | 50 |
| Science | Explore | 32 | 48 |
| Technology | Deep Dive | 40 | 49 |
| Technology | Explore | 32 | 45 |

Deep-dive packs are ordered curricula with 6–7 pillars. Explore packs are broader, cross-linked concept maps. Canonical IDs and aliases are shared across modes so progress survives mode switches.

## Engine and expansion boundary

`src/lib/engine/recommender.ts` scores candidates from graph edges, pillar overlap, difficulty distance, curriculum order, familiarity, and visited state. It returns 2–3 `{ nodeId, score, reason }` suggestions and exposes weights as options for deterministic tests.

`BufferManager` hydrates exactly 10 nodes and slides that window as the learner advances. Layouts are computed only for revealed/buffered nodes, keeping the canvas focused and bounded.

`src/lib/expansion/` defines:

```ts
interface ExpansionProvider {
  readonly id: string;
  expand(request: ExpansionRequest): Promise<ExpansionResult>;
}
```

The current `LocalSeedProvider` returns nodes and edges from the bundled packs. A future remote or LLM-backed provider can be registered with `setExpansionProvider()`; callers continue to use `expandSubgraph()`.

## Journey, aliases, and recommendations

URL state is reconciled by pure helpers in `src/lib/engine/journey.ts`: a `?topic=` on the same stream/mode is a focus change (preserving revealed nodes), while a different stream or mode starts a new journey. Unknown topics are canonicalized back to a known target instead of jumping to an unrelated node.

`src/data/seeds/index.ts` exposes scoped alias resolution and known-ID checks. A shared title such as “Quantum Computing” resolves to `science:quantum-computing` or `technology:quantum-computing` depending on the requested pack; unscoped lookups never guess. The same checks prune invalid IDs from persisted state.

`src/lib/engine/recommendation-view.ts` keeps one rule for highlighting: Explore marks exactly one child as **Top Pick** (matching the engine's highest-ranked visible child), while Deep Dive highlights its full ranked set. The graph and both readers read from this single mapping.

## Accessibility

Graph concepts are semantic buttons with descriptive `aria-label`s and visible focus rings; recommendation badges are independently focusable buttons whose tooltips render in a body portal so they are never clipped by the graph canvas. Edges are removed from the tab order; hover/focus highlighting toggles data attributes on the rendered SVG elements instead of rebuilding the edge array. The mode modal is a labelled `dialog` with a focus trap and focus restoration, and search timers are cleared on focus, selection, and unmount. Readers keep a sane heading hierarchy, expose the correct `aria-expanded` state, preserve focus when the field-notes sheet toggles, provide ≥44px targets, and honor reduced-motion preferences throughout. Paper mode sets `color-scheme: light` and uses a muted token that meets 4.5:1 contrast on the paper background.

## Local persistence

VALORA writes only two browser keys:

| Key | Contents |
| --- | --- |
| `valora:graph:v1` | Active stream, mode, active node, revealed node IDs |
| `valora:learner:v1` | Visited/understood/bookmarked nodes, familiarity, paper preference |

Both keys are parsed with `safeParse`: corrupt JSON or schema mismatches are removed so a bad record cannot wedge the app, while valid records have unknown/duplicate IDs pruned (canonical IDs for learner state; canonical plus virtual stream/cluster IDs for graph state) and the cleaned value is written back. Writes and cross-tab `storage` events notify subscribers only when the snapshot actually changes, avoiding redundant renders.

**Reset journey** and **New journey** clear both keys and return to the dashboard. If storage is unavailable, the app continues with in-memory state.

Media is presented locally: seed nodes include Wikimedia caption/alt metadata plus canonical Wikipedia and YouTube search links, but the app never fetches or embeds remote media at runtime.

## Theme

The canvas uses `#0B0D12` with a 24px `#1A1F2E` dot grid. Panels are `#13161F` with `#232838` borders and `#EAE6DF` text. Muted text is `#949BA8`.

Stream accents:

- Psychology: `#A78BFA`
- History: `#FBBF24`
- Science: `#34D399`
- Technology: `#38BDF8`

The reader supports Paper/Dark mode (`#F7F5F0` / `#1E1D1A`) and constrains long-form prose to `62ch` with 1.7 line height at 16px.

## Verification

The completed MVP 1 verification suite is:

```bash
npm run validate:seeds
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Vitest discovers `src/**/*.test.{ts,tsx}` in a jsdom environment, so the suite covers pure engine helpers as well as component-level keyboard/storage behavior. The `/workspace` route wraps its `useSearchParams()` view in `<Suspense>`, every React Flow wrapper has explicit parent dimensions, and `@xyflow/react/dist/style.css` is imported by the graph component.
