// Local-only release protocol exercise. Each request selects exactly one preview tree.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright-core';
import { articleFile } from '../../src/app/chapter-files.ts';
import type { Catalog } from '../../src/app/model.ts';
import { owner, sha256, verifyTree, type Entry } from '../deploy/partitions.ts';
import { previewResponse } from '../dev/preview-response.ts';

const [a, b, transition, ...extra] = process.argv.slice(2);
assert.ok(transition && !extra.length, 'Expected canonical A and B package directories and verified transition directory');
const pages = ['/civilization/5/base/en-US/home/home/', '/civilization/6/gathering-storm/en-US/units/unit-warrior/', '/civilization/7/antiquity/en-US/concepts/intro/'];
const article = pages[1];
const edition = '6/gathering-storm/en-US';
const documentFile = (url: string) => url.slice(1) + (url.endsWith('/') ? 'index.html' : '');
const manifest: { cores: { stable: string; inventory: string; entries: Entry[]; digest: string }[] } = JSON.parse(await readFile(join(transition, 'inventory.json'), 'utf8'));
const releases = await Promise.all([a, b].map(async (root, i) => {
  const core = manifest.cores[i];
  const inventory = await readFile(join(root, 'inventory.json'));
  assert.equal(sha256(inventory), core.inventory);
  const { releaseId, workers } = JSON.parse(inventory.toString());
  assert.equal(releaseId, core.stable);
  const bridge = join(transition, releaseId);
  assert.equal(sha256(JSON.stringify(core.entries)), core.digest);
  verifyTree(join(bridge, 'core/assets'), core.entries);
  const digests = new Map<string, string>();
  for (const worker of workers) for (const file of worker.entries) digests.set(file.path, file.sha256);
  const base = '/content/' + releaseId + '/' + edition;
  const catalog: Catalog = JSON.parse(await readFile(join(root, 'core/assets', base, 'catalog.json'), 'utf8'));
  const units = catalog.sections.find(section => section.id === 'units');
  const file = units && articleFile(units, 'units/unit-warrior');
  assert.ok(file, `Missing Warrior in ${base}`);
  const dataPath = base + '/' + file;
  const title: string = JSON.parse(await readFile(join(root, 'core/assets', dataPath), 'utf8'))['units/unit-warrior'].title;
  const offline = await readFile(join(root, 'core/assets/offline/index.html'), 'utf8');
  const entry = offline.match(/<script type="module" src="(\/assets\/[^"]+)"/)![1];
  const original = await previewResponse('', root);
  const retained = await previewResponse('', { core: bridge, civ5: root, civ6: root, civ7: root });
  return { releaseId, dataPath, title, entry, digests, original, retained };
}));
// Real adjacent releases often keep the same article title. Check the
// versioned request and cached bytes on restart, even when the text matches.
assert.notEqual(releases[0].dataPath, releases[1].dataPath);
// A tooling-only release can legitimately reuse a content-addressed client.
for (const { entry, digests } of releases) assert.ok(digests.has(documentFile(entry)));
if (releases[0].entry === releases[1].entry) {
  const file = documentFile(releases[0].entry);
  assert.equal(releases[0].digests.get(file), releases[1].digests.get(file));
}
type Release = typeof releases[number];
type Serve = Release['original'];
const trees = new Map<string, Serve>();
let intercept: ((path: string) => Promise<void>) | undefined;
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url!, 'http://localhost');
    await intercept?.(url.pathname + url.search);
    const result = await trees.get(owner(url.pathname).id)!(url);
    res.writeHead(result.status, result.headers).end(result.body);
  } catch (error) { res.writeHead(500).end(String(error)); }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port;
const ids = ['civ5', 'civ6', 'civ7'];
async function probe(path: string, release: Release) {
  const response = await fetch(origin + path);
  assert.equal(response.status, 200, path);
  assert.equal(sha256(Buffer.from(await response.arrayBuffer())), release.digests.get(documentFile(path)), path);
}
async function state(stable: Release, games: Release[], immutable: Release[]) {
  for (const path of ['/sw.js', '/offline/', '/library.json', '/404.html']) await probe(path, stable);
  for (const [i, path] of pages.entries()) await probe(path, games[i]);
  for (const release of immutable) for (const path of [release.entry, release.dataPath]) await probe(path, release);
}
function gate() {
  let open!: () => void;
  const promise = new Promise<void>(resolve => { open = resolve; });
  return { open, promise };
}
async function hydrated(page: Page, release: Release) {
  await page.locator('.app[data-release="' + release.releaseId + '"][data-hydrated="true"]').waitFor();
}
async function cacheContents(page: Page, version: string) {
  return page.evaluate(async version => {
    const name = 'civilopedia-shell-' + version;
    const library = await caches.match('/library.json', { cacheName: name });
    const html = await caches.match('/offline/', { cacheName: name });
    return { library: (await library?.json())?.version, html: (await html?.text())?.match(/data-release="([^"]+)"/)?.[1] };
  }, version);
}

async function exercise(source: Release, target: Release, bridgeAlreadyActive: boolean) {
  const games = ids.map(() => source);
  function startingState() {
    for (const id of ids) trees.set(id, source.original);
    trees.set('core', bridgeAlreadyActive ? source.retained : source.original);
  }
  startingState();
  const initialResources = bridgeAlreadyActive ? [source, target] : [source];
  await state(source, games, initialResources);
  // Model a rejected version selection at every boundary, then recover each
  // completed game selection independently before continuing the forward path.
  async function rejectedStep(id: string, stable: Release, available: Release[]) {
    await assert.rejects(async () => {
      const bad = await previewResponse('', join(transition, 'unavailable-version'));
      trees.set(id, bad);
    }, /ENOENT/);
    await state(stable, games, available);
  }
  await rejectedStep('core', source, initialResources);
  trees.set('core', source.retained);
  for (const [i, id] of ids.entries()) {
    await rejectedStep(id, source, [source, target]);
    trees.set(id, target.original);
    games[i] = target;
    // Recovery from a stop here reverses applied games, preserving both sets.
    for (let j = i; j >= 0; j--) {
      trees.set(ids[j], source.original);
      games[j] = source;
      await state(source, games, [source, target]);
    }
    for (let j = 0; j <= i; j++) { trees.set(ids[j], target.original); games[j] = target; }
  }
  await rejectedStep('core', source, [source, target]);
  trees.set('core', target.retained);
  await rejectedStep('core', target, [source, target]);
  startingState();

  const directory = await mkdtemp(join(tmpdir(), 'partition-browser-'));
  const executablePath = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  const launch = () => chromium.launchPersistentContext(directory, { executablePath, headless: true });
  let context = await launch();
  const packHeld = gate(), packResume = gate(), shellHeld = gate(), shellResume = gate();
  let cold: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const old = await context.newPage();
    await old.goto(origin + article);
    await hydrated(old, source);
    const unsaved = await context.newPage();
    await unsaved.goto(origin + article.replace('/en-US/', '/de-DE/'));
    await hydrated(unsaved, source);
    await old.getByRole('button', { name: 'Settings', exact: true }).click();
    intercept = async path => {
      if (path === source.dataPath) { packHeld.open(); await packResume.promise; }
    };
    await old.getByRole('button', { name: 'Save this edition', exact: true }).click();
    await Promise.race([packHeld.promise, old.waitForTimeout(30000).then(() => { throw Error('Pack did not reach barrier'); })]);
    trees.set('core', source.retained);
    for (const id of ids) trees.set(id, target.original);
    const fresh = await context.newPage();
    await fresh.goto(origin + article);
    await hydrated(fresh, target);
    assert.equal(await fresh.locator('h1').innerText(), target.title);
    await fresh.getByRole('button', { name: 'Settings', exact: true }).click();
    await fresh.getByRole('button', { name: 'Retry offline setup' }).waitFor();
    assert.equal(await fresh.getByRole('button', { name: 'Save this edition', exact: true }).isDisabled(), true);
    // A cache-busting query cannot match a shell or edition cache key.
    const uncached = await old.evaluate(async path => (await fetch(path + '?transition-probe', { cache: 'no-store' })).json(), source.dataPath);
    assert.equal(uncached['units/unit-warrior'].title, source.title);

    // Install in a clean profile. Hold one stable response until the other
    // release owns Core. The 200 with the wrong bytes must abort Cache.addAll.
    cold = await chromium.launch({ executablePath });
    const racing = await cold.newPage();
    intercept = async path => {
      if (path === source.dataPath) await packResume.promise;
      if (path === '/offline/') { shellHeld.open(); await shellResume.promise; }
    };
    await racing.goto(origin + article);
    await hydrated(racing, target);
    await Promise.race([shellHeld.promise, racing.waitForTimeout(30000).then(() => { throw Error('Install did not reach barrier'); })]);
    trees.set('core', target.retained);
    shellResume.open();
    packResume.open();
    intercept = undefined;
    await racing.getByRole('button', { name: 'Settings', exact: true }).click();
    await racing.getByRole('button', { name: 'Retry offline setup' }).waitFor();
    assert.deepEqual(await cacheContents(racing, source.releaseId), { library: undefined, html: undefined });
    await racing.getByRole('button', { name: 'Retry offline setup' }).click();
    await racing.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
    assert.deepEqual(await cacheContents(racing, target.releaseId), { library: target.releaseId, html: target.releaseId });
    await old.getByText('Saved for offline reading', { exact: true }).waitFor({ timeout: 120000 });
    const retainedBundle = await old.evaluate(async entry => {
      const bytes = await (await fetch(entry + '?cold-bundle', { cache: 'no-store' })).arrayBuffer();
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
    }, source.entry);
    assert.equal(retainedBundle, source.digests.get(documentFile(source.entry)));
    const previous = await fresh.evaluateHandle(() => navigator.serviceWorker.controller);
    await fresh.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
    await fresh.waitForFunction(worker => navigator.serviceWorker.controller !== worker && navigator.serviceWorker.controller?.state === 'activated', previous);
    await previous.dispose();
    assert.deepEqual(await cacheContents(old, source.releaseId), { library: source.releaseId, html: source.releaseId });
    assert.deepEqual(await cacheContents(fresh, target.releaseId), { library: target.releaseId, html: target.releaseId });
    const installed = await old.evaluate(async ({ edition, path }) => {
      const records = await (await caches.match('/__editions__', { cacheName: 'civilopedia-editions-v2' }))!.json();
      const record = records.find((item: { id: string }) => item.id === edition);
      const content = await (await caches.match(path, { cacheName: record.cache }))!.json();
      return { version: record.version, title: content['units/unit-warrior'].title };
    }, { edition, path: source.dataPath });
    assert.deepEqual(installed, { version: source.releaseId, title: source.title });

    trees.set('core', target.original);
    await state(target, ids.map(() => target), [target]);
    assert.equal((await fetch(origin + source.dataPath)).status, 404);
    if (target.digests.has(documentFile(source.entry))) await probe(source.entry, source);
    else assert.equal((await fetch(origin + source.entry)).status, 404);
    await unsaved.locator('.chapter-nav a[href*="/technologies/"]').click();
    await unsaved.getByRole('button', { name: 'Diese Seite neu laden', exact: true }).click();
    await hydrated(unsaved, target);
    await fresh.getByRole('button', { name: 'Retry offline setup' }).click();
    await fresh.waitForFunction(() => document.querySelector<HTMLButtonElement>('.download-summary button')?.disabled === false);
    await context.close();
    context = await launch();
    await context.setOffline(true);
    const restart = await context.newPage();
    const savedChapter = restart.waitForResponse(response => response.url() === origin + source.dataPath);
    await restart.goto(origin + article);
    await hydrated(restart, target);
    await restart.getByRole('heading', { level: 1, name: source.title, exact: true }).waitFor();
    const chapter = await savedChapter;
    assert.ok(chapter.fromServiceWorker());
    assert.equal(sha256(await chapter.body()), source.digests.get(documentFile(source.dataPath)));
    console.log(JSON.stringify({ from: source.releaseId, to: target.releaseId, browser: cold.version(), offlineShell: target.releaseId, installed, origin }));
  } finally {
    shellResume.open(); packResume.open(); intercept = undefined;
    await cold?.close();
    await context.close();
    await rm(directory, { recursive: true, force: true });
  }
}
try {
  await exercise(releases[0], releases[1], false);
  await exercise(releases[1], releases[0], true);
} finally { server.closeAllConnections(); server.close(); }
