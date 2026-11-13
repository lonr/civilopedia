/* Build inserts the exact release and shell asset inventory. */
const RELEASE = '__RELEASE__';
const SHELL_ASSETS = /*__SHELL_ASSETS__*/ [];
const SHELL = `civilopedia-shell-${RELEASE}`;
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(SHELL);
  await cache.addAll(SHELL_ASSETS);
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
async function installedResponse(request) {
  const registry = await caches.open('civilopedia-editions-v1');
  for (const key of await registry.keys()) {
    const descriptor = await (await registry.match(key)).json();
    const response = await (await caches.open(descriptor.cache)).match(request);
    if (response) return response;
  }
}
self.addEventListener('fetch', event => {
  const request = event.request, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(new Request(request, { cache: 'no-store' })).catch(async () => (await (await caches.open(SHELL)).match('/offline/')) ?? new Response('The offline application is unavailable.', { status: 503 })));
    return;
  }
  event.respondWith((async () => {
    const shell = await (await caches.open(SHELL)).match(request);
    if (shell) return shell;
    // Only complete, checksum-verified edition caches participate in reads.
    const stored = await installedResponse(request);
    if (stored) return stored;
    try { return await fetch(request); }
    catch { return new Response(JSON.stringify({ error: 'This content is not installed for offline reading.' }), { status: 503, headers: { 'Content-Type': 'application/json' } }); }
  })());
});
