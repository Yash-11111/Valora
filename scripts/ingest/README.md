# Valora ingest

Builds seed packs from Wikipedia instead of hand-written prose. The app, schema, engine and
`validate:seeds` are unchanged: ingest writes `SeedPackInput` JSON to `scripts/seed-data/generated/`,
and `generate-seeds.ts` prefers that file over the hand-authored module for the same stream/mode.

```bash
npm run ingest -- technology deep-dive      # one pack
npm run ingest -- technology                # both modes
npm run ingest -- --all
npm run ingest -- technology --refresh      # ignore the on-disk cache

npx tsx scripts/generate-seeds.ts && npm run validate:seeds
```

Revert a pack by deleting its file in `scripts/seed-data/generated/` and regenerating.

Set `VALORA_CONTACT` (email or URL) so Wikimedia can identify your requests.

## What comes from where

| Field | Source |
|---|---|
| Topic list, pillar, difficulty, ids, display titles | `topics/<stream>-<mode>.json` (curated by you) |
| summary, intro | Wikipedia lead paragraph |
| principles | first sentence of the article's main sections |
| example | the "Applications / Uses" section, else a fallback (warned) |
| key terms | articles linked from the lead, defined by their own first sentence |
| image | the page image, only if it is a free file on Wikimedia Commons |
| why it connects | template from list order / derived edges |
| extra edges | lead-paragraph links between topics in the same pack (capped to ~0.4 per node) |

## Drafting a topic list from a GitHub README

```bash
npx tsx scripts/ingest/topics-from-markdown.ts <raw-readme-url> --section="Data Structures|Sorting" --depth=2
# add --resolve to look up Wikipedia titles (check them by eye)
```

Output is a candidate pool, not a finished list. Curate it, then save as a topics file.

## Licensing

Wikipedia text is CC BY-SA 4.0: the reader should show visible attribution. If you borrow a
README's structure, check that repo's licence and credit it.
