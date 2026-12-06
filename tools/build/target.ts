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
export const paths = process.env.CIVILOPEDIA_DEV === '1' ? developmentPaths() : targetPaths();
