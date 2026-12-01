/**
 * Usage:
 *   npm run ingest -- technology            # both modes
 *   npm run ingest -- technology deep-dive  # one pack
 *   npm run ingest -- --all
 *   npm run ingest -- technology --refresh  # ignore the on-disk cache
 *
 * Reads    scripts/ingest/topics/<stream>-<mode>.json   (curated topic list)
 * Fetches  Wikipedia (text, key terms, image, links)
 * Writes   scripts/seed-data/generated/<stream>-<mode>.json  (SeedPackInput)
 * Then run `npx tsx scripts/generate-seeds.ts && npm run validate:seeds`.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { MODES, STREAMS, seedPackSchema, type Mode, type Stream } from '../../src/lib/types';
import { buildPack } from '../lib/build-pack';
import { buildPackInput } from './lib/build-pack-input';
import { setRefresh } from './lib/http';
import type { PackConfig } from './lib/map-article';
import { createWikipediaClient } from './lib/wikipedia';

const root = process.cwd();

function parseArgs(argv: string[]): { targets: Array<{ stream: Stream; mode: Mode }>; refresh: boolean } {
  const refresh = argv.includes('--refresh');
  const positional = argv.filter((arg) => !arg.startsWith('--'));
  const all = argv.includes('--all');

  const streams = all ? [...STREAMS] : positional.filter((arg): arg is Stream => (STREAMS as readonly string[]).includes(arg));
  const modes = positional.filter((arg): arg is Mode => (MODES as readonly string[]).includes(arg));
  if (streams.length === 0) {
    console.error('Usage: npm run ingest -- <stream|--all> [deep-dive|explore] [--refresh]');
    console.error(`Streams: ${STREAMS.join(', ')}`);
    process.exit(1);
  }

  const targets = streams.flatMap((stream) =>
    (modes.length > 0 ? modes : [...MODES]).map((mode) => ({ stream, mode })),
  );
  return { targets, refresh };
}

async function run(stream: Stream, mode: Mode): Promise<boolean> {
  const name = `${stream}-${mode}`;
  const configFile = resolve(root, 'scripts/ingest/topics', `${name}.json`);
  if (!existsSync(configFile)) {
    console.error(`Missing topic list: ${configFile}`);
    return false;
  }
  const config = JSON.parse(readFileSync(configFile, 'utf8')) as PackConfig;
  console.log(`\n${name}: ${config.topics.length} topics`);

  let result;
  try {
    result = await buildPackInput(config, createWikipediaClient(), console.log);
  } catch (error) {
    console.error(`  FAILED  ${(error as Error).message}`);
    return false;
  }

  // Validate with the same builder and schema the app uses, before anything is written.
  const built = (() => {
    try {
      return seedPackSchema.safeParse(buildPack(result.pack));
    } catch (error) {
      console.error(`  FAILED  ${(error as Error).message}`);
      return undefined;
    }
  })();
  if (!built) return false;
  if (!built.success) {
    console.error(`  FAILED  generated pack does not satisfy the seed schema:`);
    for (const issue of built.error.issues.slice(0, 15)) {
      const [, nodeIndex, ...rest] = issue.path;
      const node = typeof nodeIndex === 'number' ? result.pack.nodes[nodeIndex]?.id : undefined;
      console.error(`    ${node ?? issue.path.join('.')} › ${rest.join('.')}: ${issue.message}`);
    }
    return false;
  }

  const outDir = resolve(root, 'scripts/seed-data/generated');
  mkdirSync(outDir, { recursive: true });
  const outFile = resolve(outDir, `${name}.json`);
  writeFileSync(outFile, `${JSON.stringify(result.pack, null, 2)}\n`, 'utf8');

  const pack = built.data;
  console.log(`  wrote ${outFile} (${pack.nodes.length} nodes, ${pack.edges.length} edges)`);
  const { withMedia, total, curated, fromWikipedia } = result.media;
  const ratio = withMedia / total;
  console.log(
    `  images: ${withMedia}/${total} (${(ratio * 100).toFixed(1)}%; ${curated} curated, ${fromWikipedia} from Wikipedia)` +
      (ratio < 0.2 || ratio > 0.35 ? '  <-- outside the 20-35% validate:seeds range' : ''),
  );
  if (result.warnings.length > 0) {
    console.log(`  ${result.warnings.length} node(s) worth a manual look:`);
    for (const { id, messages } of result.warnings) console.log(`    ${id}: ${messages.join('; ')}`);
  }
  return true;
}

async function main() {
  const { targets, refresh } = parseArgs(process.argv.slice(2));
  setRefresh(refresh);
  let failed = 0;
  for (const { stream, mode } of targets) {
    if (!(await run(stream, mode))) failed += 1;
  }
  if (failed > 0) {
    console.error(`\n${failed} pack(s) failed; nothing was written for them.`);
    process.exit(1);
  }
}

void main();
