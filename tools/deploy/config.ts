import type { WorkerConfig } from '@cloudflare/config';

export const host = 'civilopedia.app';
// A separate Workers Builds connection. It owns no site routes or assets.
export const releaseJob = { id: 'release', name: 'civilopedia-release' } as const;
export const releaseProject = {
  worker: { name: releaseJob.name, compatibilityDate: '2026-10-19', workersDev: false, previewUrls: false },
};
export const partitions = [
  { id: 'core', name: 'civilopedia', prefix: '/' },
  ...['5', '6', '7'].map(game => ({ id: 'civ' + game, name: 'civilopedia-civ' + game, prefix: '/civilization/' + game + '/' })),
];
export type Worker = typeof partitions[number];

export function configFor(worker: Worker) {
  return {
    name: worker.name,
    compatibilityDate: '2026-10-19',
    compatibilityFlags: ['global_fetch_strictly_public'],
    workersDev: false,
    previewUrls: false,
    observability: { enabled: true, traces: { enabled: true } },
    assets: { notFoundHandling: '404-page' },
    ...(worker.id === 'core'
      ? { domains: [host] }
      : { triggers: [{ type: 'fetch', pattern: host + worker.prefix + '*', zone: host }] }),
  } satisfies WorkerConfig;
}

export function projectFor(id: string) {
  const worker = partitions.find(item => item.id === id);
  if (!worker) throw new Error('Unknown Worker: ' + id);
  return { worker: configFor(worker) };
}
