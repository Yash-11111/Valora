import { allSeedPacks, getSeedPack, packStats } from '../src/data/seeds/index';
import { MODES, STREAMS } from '../src/lib/types';
import type { Mode, Stream } from '../src/lib/types';

const errors: string[] = [];
const rows: string[] = [];

for (const stream of STREAMS) {
  for (const mode of MODES) {
    const label = `${stream}/${mode}`;
    const pack = getSeedPack(stream as Stream, mode as Mode);
    const stats = packStats(stream as Stream, mode as Mode);
    const nodeIds = new Set(pack.nodes.map((node) => node.id));

    if (nodeIds.size !== pack.nodes.length) errors.push(`${label}: duplicate node ids`);

    const expectedMin = mode === 'deep-dive' ? 35 : 25;
    const expectedMax = mode === 'deep-dive' ? 45 : 35;
    if (pack.nodes.length < expectedMin || pack.nodes.length > expectedMax) {
      errors.push(`${label}: ${pack.nodes.length} nodes, expected ${expectedMin}-${expectedMax}`);
    }

    if (mode === 'deep-dive' && (pack.pillars.length < 6 || pack.pillars.length > 7)) {
      errors.push(`${label}: ${pack.pillars.length} pillars, expected 6-7`);
    }

    if (!nodeIds.has(pack.entryNodeId)) errors.push(`${label}: entry node not found`);

    for (const node of pack.nodes) {
      if (!node.id.startsWith(`${stream}:`)) {
        errors.push(`${label}: ${node.id} does not use the ${stream} canonical prefix`);
      }
      if (node.stream !== stream) errors.push(`${label}: ${node.id} declares stream ${node.stream}`);
      if (!pack.pillars.includes(node.pillar)) {
        errors.push(`${label}: ${node.id} uses undeclared pillar "${node.pillar}"`);
      }
    }

    if (mode === 'deep-dive') {
      const orders = pack.nodes
        .map((node) => node.sequenceOrder)
        .filter((order): order is number => typeof order === 'number')
        .sort((a, b) => a - b);
      if (orders.length !== pack.nodes.length) {
        errors.push(`${label}: every deep-dive node needs a sequenceOrder`);
      } else {
        for (let index = 0; index < orders.length; index += 1) {
          if (orders[index] !== index + 1) {
            errors.push(`${label}: sequenceOrder must be contiguous from 1 (gap at ${index + 1})`);
            break;
          }
        }
      }
    }

    for (const edge of pack.edges) {
      if (!nodeIds.has(edge.source)) errors.push(`${label}: edge ${edge.id} has unknown source ${edge.source}`);
      if (!nodeIds.has(edge.target)) errors.push(`${label}: edge ${edge.id} has unknown target ${edge.target}`);
      if (edge.source === edge.target) errors.push(`${label}: edge ${edge.id} is self-referential`);
    }

    const mediaRatio = stats.media / stats.nodes;
    if (mediaRatio < 0.2 || mediaRatio > 0.35) {
      errors.push(`${label}: media ratio ${mediaRatio.toFixed(2)} outside 20-35%`);
    }

    rows.push(
      `  ${label.padEnd(24)} ${String(stats.nodes).padStart(3)} nodes  ${String(stats.edges).padStart(3)} edges  ${stats.pillars} pillars  ${stats.media} media`,
    );
  }
}

console.log('VALORA seed pack validation');
console.log(rows.join('\n'));

if (errors.length > 0) {
  console.error(`\n${errors.length} problem(s) found:`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`\nAll ${allSeedPacks().length} packs passed schema and integrity checks.`);
