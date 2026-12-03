/* Build inserts the exact release and shell asset inventory. */
const RELEASE = '__RELEASE__';
const SHELL_ASSETS = /*__SHELL_ASSETS__*/ [];
const SHELL_INTEGRITY = /*__SHELL_INTEGRITY__*/ {};
const SHELL = `civilopedia-shell-${RELEASE}`;
const shellName = /^civilopedia-shell-[a-f0-9]{16}$/;
const clientCache = 'civilopedia-shell-clients-v1';
const clientKey = id => '/__shell_client__/' + id;
const shellNames = async () => (await caches.keys()).filter(name => shellName.test(name));
const withShellLock = work => self.navigator.locks ? self.navigator.locks.request(clientCache, work) : work();

self.addEventListener('install', event => event.waitUntil((async () => {
  await withShellLock(async () => {
    const existed = await caches.has(SHELL);
    try {
      const cache = await caches.open(SHELL);
      await cache.addAll(SHELL_ASSETS.map(asset => {
        // Bundles and versioned content can reuse fresh HTTP cache entries.
        const versioned = asset.startsWith('/assets/') || asset.startsWith('/content/');
        return new Request(asset, { cache: versioned ? 'default' : 'reload', integrity: SHELL_INTEGRITY[asset] });
      }));
    } catch (error) {
      if (!existed) await caches.delete(SHELL).catch(() => {});
      throw error;
    }
  });
  await self.skipWaiting();
})()));

async function retireShells() {
  if (!self.navigator.locks) return;
  await withShellLock(async () => {
    if (self.registration.installing || self.registration.waiting) return;
    const names = await shellNames();
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const registry = await caches.open(clientCache);
    const retained = new Set([SHELL]), live = new Set();
    for (const { id } of windows) {
      const key = clientKey(id);
      live.add(new URL(key, self.location.origin).href);
      const known = await registry.match(key);
      // An older or suspended document might never announce its release.
      // Protect the shells it could already have used, once per client.
      const pinned = known ? await known.json() : names;
      if (!known) await registry.put(key, Response.json(pinned));
      for (const name of pinned) retained.add(name);
    }
    const staleClients = (await registry.keys()).filter(request => !live.has(request.url));
    if (self.registration.installing || self.registration.waiting) return;
    await Promise.allSettled([
      ...staleClients.map(request => registry.delete(request)),
      ...names.filter(name => !retained.has(name)).map(name => caches.delete(name)),
    ]);
  });
}
self.addEventListener('activate', event => event.waitUntil((async () => {
  await retireShells().catch(() => {});
  await self.clients.claim();
})()));
self.addEventListener('message', event => {
  const { release } = event.data ?? {};
  const client = event.source;
  if (!self.navigator.locks || client?.type !== 'window' || typeof release !== 'string' || !/^[a-f0-9]{16}$/.test(release)) return;
  event.waitUntil(withShellLock(async () => {
    const registry = await caches.open(clientCache);
    await registry.put(clientKey(client.id), Response.json([`civilopedia-shell-${release}`]));
  }).catch(() => {}));
});
async function installedEditions() {
  const snapshot = await caches.match('/__editions__', { cacheName: 'civilopedia-editions-v2' });
  if (snapshot) return snapshot.json();
  const legacy = await caches.open('civilopedia-editions-v1');
  return Promise.all((await legacy.keys()).map(async key => (await legacy.match(key))?.json()));
}
async function installedResponse(request, pathname) {
  const content = /^\/content\/([^/]+)\/(\d\/[^/]+\/[^/]+)\//.exec(pathname);
  for (const descriptor of await installedEditions()) {
    if (!descriptor || content && (descriptor.version !== content[1] || descriptor.id !== content[2])) continue;
    const response = await caches.match(request, { cacheName: descriptor.cache });
    if (response) return response;
  }
}
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate' && url.pathname !== '/third-party-notices.txt') {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })).catch(async () => {
      const shell = await caches.match('/offline/', { cacheName: SHELL }).catch(() => undefined);
      return shell ?? new Response('The offline application is unavailable.', { status: 503 });
    }));
    return;
  }
  event.respondWith((async () => {
    const shell = await caches.match(request, { cacheName: SHELL }).catch(() => undefined);
    if (shell) return shell;
    // Immutable URLs can safely be served to a document from a retained shell.
    // Stable endpoints always come from this worker's shell or the network.
    if (url.pathname.startsWith('/assets/') || /^\/content\/[a-f0-9]{16}\/site-messages\.json$/.test(url.pathname)) {
      const retained = await (async () => {
        for (const name of await shellNames()) {
          if (name === SHELL) continue;
          const response = await caches.match(request, { cacheName: name });
          if (response) return response;
        }
      })().catch(() => undefined);
      if (retained) return retained;
    }
    // Only complete, checksum-verified edition caches participate in reads.
    if (url.pathname.startsWith('/content/') || url.pathname.startsWith('/media/')) {
      const stored = await installedResponse(request, url.pathname).catch(() => undefined);
      if (stored) return stored;
    }
    try { return await fetch(request); }
    catch { return new Response(JSON.stringify({ error: 'This content is not installed for offline reading.' }), { status: 503, headers: { 'Content-Type': 'application/json' } }); }
  })());
});
