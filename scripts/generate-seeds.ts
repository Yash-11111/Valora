import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { buildPack } from './lib/build-pack';
import { historyDeepDive } from './seed-data/history-deep-dive';
import { historyExplore } from './seed-data/history-explore';
import { psychologyDeepDive } from './seed-data/psychology-deep-dive';
import { psychologyExplore } from './seed-data/psychology-explore';
import { scienceDeepDive } from './seed-data/science-deep-dive';
import { scienceExplore } from './seed-data/science-explore';
import type { SeedPackInput } from './seed-data/shared';
import { technologyDeepDive } from './seed-data/technology-deep-dive';
import { technologyExplore } from './seed-data/technology-explore';

const authoredPacks: SeedPackInput[] = [
  psychologyDeepDive,
  psychologyExplore,
  historyDeepDive,
  historyExplore,
  scienceDeepDive,
  scienceExplore,
  technologyDeepDive,
  technologyExplore,
];

/**
 * `npm run ingest` writes SeedPackInput JSON to scripts/seed-data/generated/.
 * When a generated pack exists it replaces the hand-authored module for that
 * stream/mode; delete the JSON file to fall back to the authored version.
 */
function loadGenerated(input: SeedPackInput): SeedPackInput | null {
  const file = resolve(process.cwd(), 'scripts/seed-data/generated', `${input.stream}-${input.mode}.json`);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8')) as SeedPackInput;
}

for (const authored of authoredPacks) {
  const generated = loadGenerated(authored);
  const input = generated ?? authored;
  const pack = buildPack(input);
  const file = resolve(process.cwd(), 'src/data/seeds', `${input.stream}-${input.mode}.json`);
  writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`, 'utf8');
  console.log(
    `Wrote ${file} (${pack.nodes.length} nodes, ${pack.edges.length} edges, ${generated ? 'generated' : 'hand-authored'})`,
  );
}
