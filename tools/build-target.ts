import type { Game } from '../src/app/model.ts';

export type BuildTarget = 'all' | Game;
export function targetPaths(value = process.env.BUILD_GAME ?? 'all') {
  if (!['all', '5', '6', '7'].includes(value)) throw new Error('BUILD_GAME must be all, 5, 6 or 7');
  const target = value as BuildTarget;
  const suffix = target === 'all' ? '' : `/civ${target}`;
  return { target, generated: `generated${suffix}`, public: `generated${suffix}/public`, client: `dist${suffix}/client`, server: `dist${suffix}/server`, reports: `artifacts/solid${suffix}` };
}
export const paths = targetPaths();
