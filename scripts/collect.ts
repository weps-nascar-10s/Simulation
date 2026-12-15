/**
 * Run every public-data collector in order.
 *
 * Usage: node scripts/collect.ts [--force]
 *
 * Each collector can also be run on its own. A blocked source (401/403/429)
 * stops that collector but does not stop the others.
 */
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';

const COLLECTORS = [
  'collect-enka.ts',
  'collect-zenlessdata.ts',
  'collect-nanoka.ts',
  'collect-nanoka-weapons.ts',
  'collect-nanoka-monsters.ts',
  'collect-assault.ts',
];

const extraArgs = process.argv.slice(2);
let failed = 0;

for (const script of COLLECTORS) {
  console.log(`\n=== ${script} ===`);
  const result = spawnSync(process.execPath, [join(process.cwd(), 'scripts', script), ...extraArgs], {
    stdio: 'inherit',
  });
  if (result.status !== 0) {
    failed += 1;
    console.error(`${script} exited with status ${result.status ?? 'unknown'}`);
  }
}

console.log(`\ncollectors done: ${COLLECTORS.length - failed}/${COLLECTORS.length} succeeded`);
if (failed > 0) process.exit(1);
