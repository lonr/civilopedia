import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { paths, removeDirectory, workerId } from './target.ts';
function stripFinderMetadata(root: string) {
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const target = resolve(root, entry.name);
    if (entry.isDirectory()) stripFinderMetadata(target);
    else if (entry.name === '.DS_Store') rmSync(target, { force: true });
  }
}
const skipVerify = process.argv.includes('--no-verify');
if (workerId && skipVerify) throw new Error('Worker jobs require static verification');
const start = performance.now();
const stages: Record<string, number> = {};
const pipeline = [
  ['prepare', process.execPath, ['tools/build/prepare.ts']],
  ['compile', process.execPath, ['node_modules/vite/bin/vite.js', 'build']],
  ['prerender', process.execPath, ['tools/build/prerender.ts']],
  ...(skipVerify ? [] : [['verify', process.execPath, ['tools/verify/build.ts']] as const]),
] as const;
for (const [name, command, args] of pipeline) {
  if (name === 'compile') {
    stripFinderMetadata(paths.public);
    for (const output of [paths.client, paths.server]) removeDirectory(output);
  } else if (name === 'verify') {
    stripFinderMetadata(paths.client);
  }
  const before = performance.now();
  // Vite otherwise honors an inherited NODE_ENV, changing the shipped client
  // (including offline support) while leaving the prepared release ID intact.
  const env = name === 'compile' ? { ...process.env, NODE_ENV: 'production' } : process.env;
  const result = spawnSync(command, ['--import', './tools/build/metrics.ts', ...args],
    { stdio: 'inherit', env: { ...env, CIVILOPEDIA_STAGE: name } });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  stages[name] = (performance.now() - before) / 1000;
}
if (skipVerify) stripFinderMetadata(paths.client);
mkdirSync(paths.reports, { recursive: true });
writeFileSync(`${paths.reports}/build-timing.json`, JSON.stringify({ target: paths.target, workerId, durationSeconds: (performance.now() - start) / 1000, stages }, null, 2) + '\n');
