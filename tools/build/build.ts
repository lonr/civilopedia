import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { paths } from './target.ts';
const start = performance.now();
const stages: Record<string, number> = {};
for (const [name, command, args] of [
  ['prepare', process.execPath, ['tools/build/prepare.ts']],
  ['compile', 'pnpm', ['exec', 'vite', 'build']],
  ['prerender', process.execPath, ['tools/build/prerender.ts']],
  ['verify', process.execPath, ['tools/verify/build.ts']],
] as const) {
  if (name === 'compile') {
    for (const output of [paths.client, paths.server]) rmSync(output, { recursive: true, force: true });
  }
  const before = performance.now();
  // Vite otherwise honors an inherited NODE_ENV, changing the shipped client
  // (including offline support) while leaving the prepared release ID intact.
  const env = name === 'compile' ? { ...process.env, NODE_ENV: 'production' } : process.env;
  const result = spawnSync(command, [...args], { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
  stages[name] = (performance.now() - before) / 1000;
}
mkdirSync(paths.reports, { recursive: true });
writeFileSync(`${paths.reports}/build-timing.json`, JSON.stringify({ target: paths.target, durationSeconds: (performance.now() - start) / 1000, stages }, null, 2) + '\n');
