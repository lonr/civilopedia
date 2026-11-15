import { spawnSync } from 'node:child_process';
import { paths } from '../build/target.ts';
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--dry-run')) throw new Error('Only --dry-run is supported; BUILD_GAME selects the artifact and Worker together.');
function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}
run(process.execPath, ['tools/verify/build.ts']);
if (!args.includes('--dry-run')) run('pnpm', ['exec', 'wrangler', 'whoami']);
run('pnpm', ['exec', 'wrangler', 'deploy', '--config', 'wrangler.jsonc', ...(paths.target === 'all' ? [] : ['--env', `civ${paths.target}`]), ...args]);
