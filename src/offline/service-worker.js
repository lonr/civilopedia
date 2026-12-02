/* Build inserts the exact release and shell asset inventory. */
const RELEASE = '__RELEASE__';
const SHELL_ASSETS = /*__SHELL_ASSETS__*/ [];
const SHELL = `civilopedia-shell-${RELEASE}`;
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  await cache.addAll(SHELL_ASSETS.map(asset => {
    // Bundles and versioned content can reuse fresh HTTP cache entries.
    const versioned = asset.startsWith('/assets/') || asset.startsWith('/content/');
    return new Request(asset, { cache: versioned ? 'default' : 'reload' });
  }));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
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
    // Only complete, checksum-verified edition caches participate in reads.
    if (url.pathname.startsWith('/content/') || url.pathname.startsWith('/media/')) {
      const stored = await installedResponse(request, url.pathname).catch(() => undefined);
      if (stored) return stored;
    }
    try { return await fetch(request); }
    catch { return new Response(JSON.stringify({ error: 'This content is not installed for offline reading.' }), { status: 503, headers: { 'Content-Type': 'application/json' } }); }
  })());
});
