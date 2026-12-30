import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { games, partitions } from './partitions.ts';

export async function rollout(action: 'deploy' | 'dry-run', release: string, environment = process.env) {
  const core = partitions[0];
  const override = environment.WRANGLER_CI_OVERRIDE_NAME;
  assert.ok(override === undefined || override === core.name, 'Connect Workers Builds to civilopedia');

  async function run(worker: typeof core) {
    const env: NodeJS.ProcessEnv = { ...environment, WRANGLER_SEND_METRICS: 'false' };
    if (worker.id !== core.id) {
      // Only the connected Worker owns the CI identity checks and deployment report.
      delete env.WRANGLER_CI_OVERRIDE_NAME;
      delete env.WRANGLER_CI_MATCH_TAG;
      delete env.WRANGLER_OUTPUT_FILE_DIRECTORY;
      delete env.WRANGLER_OUTPUT_FILE_PATH;
    }
    const args = ['exec', 'wrangler', 'deploy', '--config', join(release, worker.id, 'wrangler.json')];
    if (action === 'dry-run') args.push('--dry-run');
    console.log(`${action}: ${worker.name}`);
    const child = spawn('pnpm', args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
    createInterface({ input: child.stdout }).on('line', line => console.log(`[${worker.name}] ${line}`));
    createInterface({ input: child.stderr }).on('line', line => console.error(`[${worker.name}] ${line}`));
    const [code, signal] = await once(child, 'close');
    if (code !== 0) throw new Error(`${worker.name} failed with ${signal ?? 'exit code ' + code}`);
  }

  // The game pages depend on Core's assets, but their routes are independent.
  await run(core);
  const results = await Promise.allSettled(games.map(run));
  const failures = results.flatMap((result, i) =>
    result.status === 'rejected' ? [{ name: games[i].name, error: result.reason }] : []);
  if (failures.length) {
    const names = failures.map(failure => failure.name).join(', ');
    throw new AggregateError(failures.map(failure => failure.error), `${action} failed for ${names}`);
  }
}
