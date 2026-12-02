import { spawnSync } from 'node:child_process';
import { constants, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { paths } from '../build/target.ts';
const args = process.argv.slice(2);
if (args.some(arg => arg !== '--dry-run')) throw new Error('Only --dry-run is supported; BUILD_GAME selects the artifact and Worker together.');
function run(command: string, args: string[]) {
  const result = spawnSync(command, args, { stdio: 'inherit', env: process.env });
  if (result.error) throw result.error;
  return result.status ?? 1;
}
function deploy() {
  if (!args.includes('--dry-run')) {
    const status = run('pnpm', ['exec', 'wrangler', 'whoami']);
    if (status) return status;
  }

  // Keep the upload isolated from subsequent builds and Finder writes to dist.
  const staging = mkdtempSync(join(tmpdir(), 'civilopedia-upload-'));
  try {
    const assets = join(staging, 'client');
    cpSync(paths.client, assets, { recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
    const status = run(process.execPath, ['tools/verify/build.ts', assets]);
    if (status) return status;
    return run('pnpm', ['exec', 'wrangler', 'deploy', '--config', 'wrangler.jsonc', '--assets', assets,
      ...(paths.target === 'all' ? [] : ['--env', `civ${paths.target}`]), ...args]);
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
process.exitCode = deploy();
