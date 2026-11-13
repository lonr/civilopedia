import type { Pack } from '../app/model.ts';
export type InstalledPack = { id: string; title: string; version: string; bytes: number; files: number; cache: string };
const registryName = 'civilopedia-editions-v1';
const key = (id: string) => '/__edition__/' + id;
export async function installedPacks(storage: CacheStorage = caches): Promise<InstalledPack[]> {
  const registry = await storage.open(registryName);
  return Promise.all((await registry.keys()).map(async request => (await registry.match(request))!.json()));
}
export async function removePack(id: string, storage: CacheStorage = caches) {
  const registry = await storage.open(registryName), response = await registry.match(key(id));
  if (!response) return;
  const pack: InstalledPack = await response.json();
  await registry.delete(key(id)); await storage.delete(pack.cache);
}
export async function installPack(pack: Pack, options: { signal: AbortSignal; progress: (done: number, total: number) => void; storage?: CacheStorage; request?: typeof fetch }) {
  const storage = options.storage ?? caches, request = options.request ?? fetch;
  if (!pack.id || !pack.version || !Array.isArray(pack.assets) || !pack.assets.length) throw new Error('Invalid edition manifest');
  const seen = new Set<string>();
  for (const asset of pack.assets) {
    if (!/^\/(?:content|media)\/[\w./-]+$/.test(asset.url) || asset.url.includes('..') || seen.has(asset.url) || !/^[a-f0-9]{64}$/.test(asset.sha256)) throw new Error('Invalid edition asset');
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
        const asset = pack.assets[cursor++]; controller.signal.throwIfAborted();
        try {
          const response = await request(asset.url, { signal: controller.signal, cache: 'reload' });
          if (!response.ok || response.redirected) throw new Error(`Download failed: ${asset.url}`);
          const bytes = await response.arrayBuffer();
          const sha = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
          if (bytes.byteLength !== asset.bytes || sha !== asset.sha256) throw new Error('Downloaded content failed its checksum');
          await stage.put(asset.url, new Response(bytes, { headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'application/octet-stream' } }));
          done += asset.bytes; options.progress(done, pack.bytes);
        } catch (error) { controller.abort(error); throw error; }
      }
    }));
    const failure = results.find(result => result.status === 'rejected');
    if (failure?.status === 'rejected') throw failure.reason;
    options.signal.throwIfAborted();
    const registry = await storage.open(registryName), old = await registry.match(key(pack.id));
    const previous: InstalledPack | null = old ? await old.json() : null;
    const record: InstalledPack = { id: pack.id, title: pack.title, version: pack.version, bytes: pack.bytes, files: pack.assets.length, cache: name };
    await registry.put(key(pack.id), Response.json(record));
    if (previous) await storage.delete(previous.cache);
    return record;
  } catch (error) { await storage.delete(name); throw error; }
  finally { options.signal.removeEventListener('abort', abort); }
}
