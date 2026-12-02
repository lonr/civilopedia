import { profileFor, type Library, type Route, type Pack } from '../app/model.ts';
export type InstalledPack = { id: string; title: string; version: string; bytes: number; files: number; cache: string };
const registryName = 'civilopedia-editions-v2';
const registryKey = '/__editions__';
let localWrites = Promise.resolve();
// Serialize writes across tabs so publication and removal see the same inventory.
function withRegistryLock<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (globalThis.navigator?.locks) return navigator.locks.request(registryName, { signal }, work);
  const queued = localWrites.then(() => {
    signal?.throwIfAborted();
    return work();
  });
  localWrites = queued.then(() => {}, () => {});
  return queued;
}
export async function installedPacks(storage: CacheStorage = caches): Promise<InstalledPack[]> {
  const registry = await storage.open(registryName);
  const snapshot = await registry.match(registryKey);
  if (snapshot) return snapshot.json();
  const legacy = await storage.open('civilopedia-editions-v1');
  const records = await Promise.all((await legacy.keys()).map(async request => (await legacy.match(request))?.json() as Promise<InstalledPack> | undefined));
  return records.filter(record => record !== undefined);
}
async function editionCaches(storage: CacheStorage, records: InstalledPack[]) {
  const names = new Set(await storage.keys());
  // Browsers without Web Locks can only serialize writes within a single tab.
  if (globalThis.navigator?.locks) {
    const registered = new Set(records.map(record => record.cache));
    await Promise.allSettled([...names].filter(name =>
      /^civilopedia-edition-[\w-]+-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(name) && !registered.has(name)
    ).map(name => storage.delete(name)));
  }
  return names;
}
export async function reconcilePacks() {
  // A live download owns this lock until publication or cleanup. Opening a
  // second tab should neither wait for it nor sweep its unpublished cache.
  await navigator.locks?.request(registryName, { ifAvailable: true }, async lock => {
    if (lock) await editionCaches(caches, await installedPacks());
  });
}
export async function removePack(id: string, storage: CacheStorage = caches) {
  await withRegistryLock(async () => {
    const records = await installedPacks(storage);
    const pack = records.find(record => record.id === id);
    if (!pack) return;
    const registry = await storage.open(registryName);
    await registry.put(registryKey, Response.json(records.filter(record => record.id !== id)));
    await Promise.allSettled([storage.delete(pack.cache)]);
  });
}
type InstallOptions = { signal: AbortSignal; progress: (done: number, total: number) => void; storage?: CacheStorage; request?: typeof fetch };
export const viiAges = ['antiquity', 'exploration', 'modern'] as const;
export function downloadRoutes(library: Library, route: Route): Route[] {
  const routes = route.game === '7' ? viiAges.map(profile => ({ ...route, profile })) : [route];
  if (routes.some(target => !profileFor(library, target))) throw new Error('The complete download is unavailable in this language.');
  return routes;
}
export async function installPack(pack: Pack, options: InstallOptions) {
  return (await installPacks([pack], options))[0];
}
// Stage every missing Age before publishing any registry entries. A cancelled
// download or failed checksum cannot replace previously installed Ages.
export async function installPacks(packs: Pack[], options: InstallOptions) {
  if (!packs.length || new Set(packs.map(pack => pack.id)).size !== packs.length) throw new Error('Invalid download manifests');
  return withRegistryLock(() => installLocked(packs, options), options.signal);
}

async function installLocked(packs: Pack[], options: InstallOptions) {
  const storage = options.storage ?? caches;
  const registry = await storage.open(registryName);
  const installed = await installedPacks(storage);
  const names = await editionCaches(storage, installed);
  const previous = new Map(installed.map(pack => [pack.id, pack]));
  const staged: InstalledPack[] = [], records: InstalledPack[] = [];
  // Only this transaction's checksum-verified entries can supply later Ages.
  // Each Age still receives its own response in Cache Storage.
  const verified = new Map<string, Cache>();
  const total = packs.reduce((sum, pack) => sum + pack.bytes, 0);
  let done = 0;
  try {
    for (const pack of packs) {
      options.signal.throwIfAborted();
      const existing = previous.get(pack.id);
      const record = existing?.version === pack.version && names.has(existing.cache) ? existing : await stagePack(pack, verified, {
        ...options, storage, progress: bytes => options.progress(done + bytes, total),
      });
      if (record !== existing) staged.push(record);
      records.push(record);
      done += pack.bytes; options.progress(done, total);
    }
    options.signal.throwIfAborted();
    if (staged.length) {
      const updated = new Map(previous);
      for (const record of staged) updated.set(record.id, record);
      // One cache write publishes every Age together.
      await registry.put(registryKey, Response.json([...updated.values()]));
    }
  } catch (error) {
    await Promise.allSettled(staged.map(record => storage.delete(record.cache)));
    throw error;
  }
  // Cleanup must not turn a successful commit into a failed download.
  await Promise.allSettled(staged.flatMap(record => {
    const old = previous.get(record.id);
    return old ? [storage.delete(old.cache)] : [];
  }));
  return records;
}
async function stagePack(pack: Pack, verified: Map<string, Cache>, options: InstallOptions) {
  const storage = options.storage ?? caches, request = options.request ?? fetch;
  if (!pack.id || !pack.version || !Array.isArray(pack.assets) || !pack.assets.length) throw new Error('Invalid edition manifest');
  const seen = new Set<string>();
  for (const asset of pack.assets) {
    // Cache keys normalize dot segments. Require one URL per cache entry.
    if (!/^\/(?:content|media)\/[\w./-]+$/.test(asset.url) || asset.url.includes('..') || asset.url.split('/').includes('.') || seen.has(asset.url) || !/^[a-f0-9]{64}$/.test(asset.sha256)) throw new Error('Invalid edition asset');
    seen.add(asset.url);
  }
  const name = `civilopedia-edition-${pack.version}-${crypto.randomUUID()}`;
  const stage = await storage.open(name);
  let cursor = 0, done = 0;
  const controller = new AbortController();
  const abort = () => controller.abort(options.signal.reason);
  options.signal.addEventListener('abort', abort, { once: true });
  try {
    options.signal.throwIfAborted();
    // Wait for every worker before cleaning up a failed install. Otherwise an
    // in-flight put could recreate an orphan cache after deletion.
    const results = await Promise.allSettled(Array.from({ length: 4 }, async () => {
      while (cursor < pack.assets.length) {
        const { url, sha256, bytes } = pack.assets[cursor++]; controller.signal.throwIfAborted();
        try {
          const key = JSON.stringify([url, sha256, bytes]);
          const source = verified.get(key);
          let response = source ? await source.match(url) : undefined;
          controller.signal.throwIfAborted();
          if (!response) {
            const downloaded = await request(url, { signal: controller.signal, cache: 'reload' });
            if (!downloaded.ok || downloaded.redirected) throw new Error(`Download failed: ${url}`);
            const body = await downloaded.arrayBuffer();
            const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body)), byte => byte.toString(16).padStart(2, '0')).join('');
            if (body.byteLength !== bytes || sha !== sha256) throw new Error('Downloaded content failed its checksum');
            response = new Response(body, { headers: { 'Content-Type': downloaded.headers.get('Content-Type') ?? 'application/octet-stream' } });
          }
          controller.signal.throwIfAborted();
          await stage.put(url, response);
          verified.set(key, stage);
          done += bytes; options.progress(done, pack.bytes);
        } catch (error) { controller.abort(error); throw error; }
      }
    }));
    const failure = results.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    options.signal.throwIfAborted();
    const record: InstalledPack = { id: pack.id, title: pack.title, version: pack.version, bytes: pack.bytes, files: pack.assets.length, cache: name };
    return record;
  } catch (error) { await Promise.allSettled([storage.delete(name)]); throw error; }
  finally { options.signal.removeEventListener('abort', abort); }
}
