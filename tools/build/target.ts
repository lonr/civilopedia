import { rmSync } from 'node:fs';
import type { Game } from '../../src/app/model.ts';

export function removeDirectory(target: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      rmSync(target, { recursive: true, force: true });
      return;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOTEMPTY' || attempt >= 5) throw error;
    }
  }
}

export type BuildTarget = 'all' | Game;
export function targetPaths(value = process.env.BUILD_GAME ?? 'all') {
  if (!['all', '5', '6', '7'].includes(value)) throw new Error('BUILD_GAME must be all, 5, 6 or 7');
  const target = value as BuildTarget;
  const suffix = target === 'all' ? '' : `/civ${target}`;
  return { target, generated: `generated${suffix}`, public: `generated${suffix}/public`, client: `dist${suffix}/client`, server: `dist${suffix}/server`, reports: `artifacts/solid${suffix}` };
}
export function developmentPaths(value = process.env.BUILD_GAME ?? 'all') {
  const paths = targetPaths(value);
  const generated = `generated/dev${paths.target === 'all' ? '' : `/civ${paths.target}`}`;
  return { ...paths, generated, public: `${generated}/public` };
}
export const workerId = process.env.CIVILOPEDIA_WORKER;
if (workerId && (targetPaths().target !== 'all' || process.env.CIVILOPEDIA_DEV === '1' || process.env.PRERENDER_SAMPLE === '1'))
  throw new Error('Worker jobs require a complete combined release');
export const paths = workerId ? workerPaths(workerId) : process.env.CIVILOPEDIA_DEV === '1' ? developmentPaths() : targetPaths();

// A Worker job is a slice of a combined release. It must keep all games in
// the library and use exactly the same client, release ID and route inventory.
export function workerPaths(id: string) {
  if (!/^(core|civ[567])$/.test(id)) throw new Error('Expected core, civ5, civ6 or civ7');
  const suffix = '/workers/' + id;
  const generated = 'generated' + suffix;
  return { target: 'all' as const, generated, public: generated + '/public', client: 'dist' + suffix + '/client',
    server: 'dist' + suffix + '/server', reports: 'artifacts/solid' + suffix };
}

export function renderedRoutes(inventory: string[], id = workerId) {
  if (!id) return inventory;
  workerPaths(id);
  // Include the common shell in every job for the integrity checks and the
  // replicated 404. Only Core packages it.
  return inventory.filter(path => !path.startsWith('/civilization/') || (id !== 'core' && path.startsWith('/civilization/' + id[3] + '/')));
}
