import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import type { AddressInfo } from 'node:net';
import { chromium, type Browser, type Page } from 'playwright-core';
import { articlePath, contentBase, parseRoute, type Catalog, type Library } from '../../src/app/model.ts';
import { articleFile } from '../../src/app/chapter-files.ts';
import type { InstalledPack } from '../../src/offline/packs.ts';

const warriorPath = '/civilization/6/gathering-storm/en-US/units/unit-warrior/';

export async function checkUnavailableOfflineStorage(browser: Browser, origin: string) {
  for (const missing of ['serviceWorker', 'caches'] as const) {
    const context = await browser.newContext();
    try {
      await context.addInitScript(key => {
        Reflect.deleteProperty(key === 'serviceWorker' ? Navigator.prototype : window, key);
      }, missing);
      const tab = await context.newPage();
      await tab.goto(origin + warriorPath);
      await tab.getByRole('button', { name: 'Settings', exact: true }).click();
      const save = tab.getByRole('button', { name: 'Save this edition', exact: true });
      await save.waitFor();
      assert.equal(await save.isDisabled(), true);
      await tab.locator('.download-status').getByText('Offline saving is unavailable in this browser or session.', { exact: true }).waitFor();
      await tab.locator('#settings-language').selectOption('de-DE');
      await tab.waitForURL('**/de-DE/**');
      await tab.locator('.download-status').getByText('Das Speichern zum Offline-Lesen ist in diesem Browser oder dieser Sitzung nicht verfügbar.', { exact: true }).waitFor();
      await tab.getByRole('button', { name: 'Schließen', exact: true }).click();
      await tab.getByRole('heading', { level: 1, name: 'Krieger', exact: true }).waitFor();
    } finally {
      await context.close();
    }
  }
}

const germanWarrior = warriorPath.replace('en-US', 'de-DE');
const shell = (version: string) => 'civilopedia-shell-' + version;
const settings = (tab: Page) => tab.getByRole('button', { name: 'Settings', exact: true });
const save = (tab: Page) => tab.getByRole('button', { name: 'Save this edition', exact: true });
const close = (tab: Page) => tab.getByRole('button', { name: 'Close', exact: true });
const saved = (tab: Page) => tab.getByText('Saved for offline reading', { exact: true });
const chapter = (tab: Page, id: string) => tab.locator('.chapter-nav a[href*="/' + id + '/"]');
const hydration = (tab: Page) => tab.locator('[data-hydrated="true"]');
const controlled = (tab: Page) => tab.waitForFunction(() => !!navigator.serviceWorker.controller);

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

type GatewayState = { upstream: string; requests: string[]; intercept?: (pathname: string) => Promise<number | void> };
export async function openPreviewGateway(upstream: string) {
  const state: GatewayState = { upstream, requests: [] };
  let disconnected = false;
  const gateway = createServer(async (request, response) => {
    if (disconnected) {
      request.socket.destroy();
      return;
    }
    try {
      // Capture the upstream at request time to model a deployment at a single origin.
      const url = new URL(request.url!, state.upstream);
      state.requests.push(url.pathname);
      const status = await state.intercept?.(url.pathname);
      if (response.destroyed) return;
      if (status) {
        response.writeHead(status, { 'Cache-Control': 'no-store' }).end('Injected test response');
        return;
      }
      const result = await fetch(url, { redirect: 'manual', method: request.method });
      const headers = Object.fromEntries(result.headers);
      delete headers['content-encoding'];
      delete headers['content-length'];
      delete headers['transfer-encoding'];
      headers['cache-control'] = 'no-store';
      response.writeHead(result.status, headers).end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      if (!response.destroyed) response.writeHead(500).end(String(error));
    }
  });
  gateway.listen(0, '127.0.0.1');
  await once(gateway, 'listening');
  gateway.unref();
  return {
    origin: 'http://127.0.0.1:' + (gateway.address() as AddressInfo).port,
    state,
    setDisconnected(value: boolean) {
      disconnected = value;
      if (value) gateway.closeAllConnections();
    },
    close() {
      gateway.closeAllConnections();
      gateway.close();
    },
  };
}

async function withGateway<T>(upstream: string, run: (origin: string, state: GatewayState) => Promise<T>) {
  const gateway = await openPreviewGateway(upstream);
  try { return await run(gateway.origin, gateway.state); } finally { gateway.close(); }
}

async function readStorage(tab: Page) {
  return tab.evaluate(async () => ({
    names: await caches.keys(),
    records: (await (await caches.match('/__editions__', { cacheName: 'civilopedia-editions-v2' }))?.json() ?? []) as InstalledPack[],
  }));
}

const heldAssets = (locale: string) => {
  const held = gate();
  let count = 0;
  return {
    release: held.release,
    intercept: async (pathname: string) => {
      if (pathname.includes('/' + locale + '/') && pathname.startsWith('/content/') && !pathname.endsWith('/pack.json') && ++count > 6) await held.promise;
    },
  };
};

async function waitForStorage<T>(read: () => Promise<T | undefined>, message: string) {
  const deadline = Date.now() + 30000;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    assert.ok(Date.now() < deadline, message);
    await delay(100);
  }
}

async function stagedCache(tab: Page, registered: string | null = null) {
  return waitForStorage(() => tab.evaluate(async existing => {
    const names = (await caches.keys()).filter(name => name.startsWith('civilopedia-edition-') && name !== existing);
    for (const name of names) {
      if ((await (await caches.open(name)).keys()).length) return name;
    }
  }, registered), 'The unpublished edition cache contains staged assets');
}

async function cancelDownload(tab: Page, stage: string) {
  await tab.getByRole('button', { name: 'Cancel', exact: true }).click();
  await tab.getByText(/Download cancelled/).waitFor();
  assert.ok(!(await readStorage(tab)).names.includes(stage));
}

export async function checkOfflineRecovery(browser: Browser, upstream: string) {
  await withGateway(upstream, async (origin, gateway) => {
    const context = await browser.newContext();
    const shellRequest = gate(), shellResponse = gate();
    gateway.intercept = async pathname => {
      if (pathname === '/offline/') {
        shellRequest.release();
        await shellResponse.promise;
        return 503;
      }
    };
    const assets = heldAssets('en-US');
    try {
      const tab = await context.newPage();
      await tab.goto(origin + warriorPath);
      await hydration(tab).waitFor();
      await settings(tab).click();
      await tab.locator('.download-status').getByText('Preparing offline storage…', { exact: true }).waitFor();
      assert.equal(await save(tab).isDisabled(), true);
      await shellRequest.promise;
      shellResponse.release();
      const retry = tab.getByRole('button', { name: 'Retry offline setup' });
      await retry.waitFor();
      assert.equal(await save(tab).isDisabled(), true);
      assert.ok((await readStorage(tab)).names.every(name => !/^civilopedia-shell-[a-f0-9]{16}$/.test(name)));

      gateway.intercept = assets.intercept;
      await retry.click();
      await controlled(tab);
      await save(tab).click();
      const stage = await stagedCache(tab);
      const spectator = await context.newPage();
      await spectator.goto(origin + '/');
      await hydration(spectator).waitFor();
      // Wait for the startup reconciliation attempt while the download owns the lock.
      await spectator.evaluate(async () => {
        await navigator.locks.request('civilopedia-editions-v2', { ifAvailable: true }, lock => {
          if (lock) throw new Error('The live download should hold the registry lock');
        });
      });
      assert.ok((await readStorage(spectator)).names.includes(stage));
      await spectator.close();
      await cancelDownload(tab, stage);
      assets.release();
      gateway.intercept = undefined;

      await save(tab).click();
      await saved(tab).waitFor({ timeout: 120000 });
      const connection = tab.locator('.settings-footer').getByRole('status');
      assert.equal(await connection.innerText(), 'Online');
      await context.setOffline(true);
      await connection.filter({ hasText: 'Offline reading' }).waitFor();
      await tab.goto(origin + warriorPath);
      await tab.getByRole('heading', { level: 1, name: 'Warrior', exact: true }).waitFor();
    } finally {
      shellResponse.release();
      assets.release();
      await context.close();
    }
  });
}

async function releaseAt(origin: string) {
  const library: Library = await (await fetch(new URL('/library.json', origin))).json();
  const html = await (await fetch(new URL('/offline/', origin))).text();
  const entry = html.match(/<script type="module" src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(entry, 'The alternate origin must serve a production app bundle');
  const response = await fetch(new URL(entry, origin));
  assert.ok(response.ok);
  return { origin, library, entry, bundle: Buffer.from(await response.arrayBuffer()) };
}

export async function checkReleaseTransitions(browser: Browser, upstream: string, alternate: string) {
  const releases = await Promise.all([releaseAt(upstream), releaseAt(alternate)]);
  assert.notEqual(releases[0].library.version, releases[1].library.version);
  assert.notDeepEqual(releases[0].bundle, releases[1].bundle, 'The production app bundle must change');
  assert.notEqual(releases[0].entry, releases[1].entry, 'Different app bundles must have distinct immutable URLs');
  assert.deepEqual(releases[0].library.games.map(game => game.id), releases[1].library.games.map(game => game.id));
  for (const [source, target] of [releases, releases.toReversed()]) {
    await withGateway(source.origin, async (origin, gateway) => {
      const context = await browser.newContext();
      try {
        const from = source.library.version, to = target.library.version;
        const reader = await context.newPage(), unsaved = await context.newPage();
        await reader.goto(origin + warriorPath);
        await settings(reader).click();
        await save(reader).click();
        await saved(reader).waitFor({ timeout: 120000 });
        const [pack] = (await readStorage(reader)).records;
        assert.equal(pack.version, from);
        await close(reader).click();
        await unsaved.goto(origin + germanWarrior);
        await controlled(unsaved);
        await unsaved.locator('[data-chapter-list]').waitFor();
        const technology = chapter(unsaved, 'technologies');
        const destination = (await technology.getAttribute('href'))!;
        const refresh = unsaved.getByRole('button', { name: 'Diese Seite neu laden', exact: true });
        const route = parseRoute(destination)!;
        const base = contentBase(source.library, route);
        const catalog: Catalog = await (await fetch(new URL(base + '/catalog.json', source.origin))).json();
        const file = articleFile(catalog.sections.find(section => section.id === route.section)!, articlePath(route));
        assert.ok(file);
        const retired = base + '/' + file;

        gateway.intercept = async pathname => { if (pathname === retired) return 404; };
        await technology.click();
        await unsaved.getByRole('button', { name: 'Erneut versuchen', exact: true }).waitFor();
        assert.equal(await refresh.count(), 0, 'A missing file on the current release remains retryable');

        async function activate(upstream: string) {
          const previous = await unsaved.evaluateHandle(() => navigator.serviceWorker.controller);
          gateway.upstream = upstream;
          try {
            await unsaved.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())!.update(); });
            // A controller can change before its activate event completes.
            await unsaved.waitForFunction(worker =>
              navigator.serviceWorker.controller !== worker &&
              navigator.serviceWorker.controller?.state === 'activated', previous);
          } finally { await previous.dispose(); }
        }
        await activate(target.origin);
        // The first click can schedule a delayed hover prefetch while the new
        // worker installs. Count only requests made under the new controller.
        gateway.intercept = undefined;
        gateway.requests.length = 0;
        await chapter(reader, 'technologies').click();
        await reader.waitForURL('**/technologies/**');
        assert.equal(await reader.locator('.app').getAttribute('data-release'), from);
        assert.equal(await reader.evaluate(async path => (await fetch(path, { cache: 'no-store' })).ok, source.entry), true,
          'An active document can still load its retired immutable bundle');
        await technology.click();
        await refresh.waitFor();
        assert.equal(unsaved.url(), origin + germanWarrior);
        await technology.click();
        await refresh.waitFor();
        assert.equal(gateway.requests.filter(path => path === retired).length, 1);
        await refresh.click();
        await unsaved.waitForURL(origin + destination);
        await unsaved.locator(`.app[data-release="${to}"][data-hydrated="true"]`).waitFor();
        await unsaved.goBack();
        await unsaved.waitForURL(origin + germanWarrior);
        await unsaved.getByRole('heading', { level: 1, name: 'Krieger', exact: true }).waitFor();
        await unsaved.goto(origin + germanWarrior);
        await unsaved.locator(`.app[data-release="${to}"][data-hydrated="true"]`).waitFor();

        await context.setOffline(true);
        await chapter(reader, 'civics').click();
        await reader.waitForURL('**/civics/**');
        await reader.goto(origin + warriorPath);
        await reader.getByRole('heading', { level: 1, name: 'Warrior', exact: true }).waitFor();
        await reader.locator(`.app[data-release="${to}"][data-hydrated="true"]`).waitFor();
        assert.deepEqual((await readStorage(reader)).records, [pack]);
        await context.setOffline(false);
        const replacement = heldAssets('en-US');
        gateway.intercept = replacement.intercept;
        try {
          await settings(reader).click();
          await save(reader).click();
          await cancelDownload(reader, await stagedCache(reader, pack.cache));
          assert.deepEqual((await readStorage(reader)).records, [pack]);
        } finally {
          replacement.release();
          gateway.intercept = undefined;
        }
        await reader.close();

        // Revisit both deployment versions without keeping either a source
        // document or a live source shell requirement. Its edition still stays.
        await activate(source.origin);
        await activate(target.origin);
        const storage = await readStorage(unsaved);
        assert.ok(storage.names.includes(shell(to)));
        assert.ok(!storage.names.includes(shell(from)));
        assert.ok(storage.names.includes(pack.cache));
      } finally { await context.close(); }
    });
  }
  return releases.map(({ library, entry }) => ({ version: library.version, entry }));
}

export async function checkInterruptedBrowser(upstream: string, executablePath: string) {
  const directory = await mkdtemp(join(tmpdir(), 'civilopedia-interrupted-'));
  const launch = () => chromium.launchPersistentContext(directory, { executablePath, headless: true });
  try {
    await withGateway(upstream, async (origin, gateway) => {
      const assets = heldAssets('de-DE');
      let context = await launch();
      try {
        let tab = await context.newPage();
        await tab.goto(origin + warriorPath);
        await settings(tab).click();
        await save(tab).click();
        await saved(tab).waitFor({ timeout: 120000 });
        const [pack] = (await readStorage(tab)).records;
        gateway.intercept = assets.intercept;
        await tab.goto(origin + germanWarrior);
        const germanSettings = tab.getByRole('button', { name: 'Einstellungen', exact: true });
        const germanSave = tab.getByRole('button', { name: 'Diese Ausgabe speichern', exact: true });
        await germanSettings.click();
        await germanSave.click();
        const stage = await stagedCache(tab, pack.cache);

        // Cache Storage acknowledges puts before Chrome persists its cache name
        // index. Kill the browser only once the orphan will survive restart.
        const cacheRoot = join(directory, 'Default', 'Service Worker', 'CacheStorage');
        await waitForStorage(async () => {
          const indexes = (await readdir(cacheRoot, { recursive: true })).filter(name => basename(name) === 'index.txt');
          const contents = await Promise.all(indexes.map(name => readFile(join(cacheRoot, name), 'utf8').catch(() => '')));
          return contents.some(index => index.includes(stage)) || undefined;
        }, 'Chrome persisted the incomplete edition cache index');
        const cdp = await context.browser()!.newBrowserCDPSession();
        const processes = await cdp.send('SystemInfo.getProcessInfo') as { processInfo: { type: string; id: number }[] };
        const pid = processes.processInfo.find(info => info.type === 'browser')!.id;
        const exited = context.waitForEvent('close');
        process.kill(pid, 'SIGKILL');
        await exited;
        assets.release();
        gateway.intercept = undefined;

        context = await launch();
        await context.setOffline(true);
        tab = await context.newPage();
        // A plain text resource allows inspection before app startup sweeps it.
        await tab.goto(origin + '/third-party-notices.txt');
        assert.ok((await readStorage(tab)).names.includes(stage), 'The killed browser left the incomplete cache on disk');
        await tab.goto(origin + warriorPath);
        await tab.getByRole('heading', { level: 1, name: 'Warrior', exact: true }).waitFor();
        await waitForStorage(async () => !(await readStorage(tab)).names.includes(stage) || undefined,
          'Startup removed the orphaned edition cache');
        assert.deepEqual((await readStorage(tab)).records, [pack]);

        await context.setOffline(false);
        await tab.goto(origin + germanWarrior);
        await tab.evaluate(() => {
          const put = Cache.prototype.put;
          Cache.prototype.put = function (key, value) {
            if (key === '/__editions__') return Promise.reject(new DOMException('Injected quota failure', 'QuotaExceededError'));
            return put.call(this, key, value);
          };
        });
        await tab.getByRole('button', { name: 'Einstellungen', exact: true }).click();
        await tab.getByRole('button', { name: 'Diese Ausgabe speichern', exact: true }).click();
        await tab.getByText('Die Ausgabe konnte nicht zum Offline-Lesen gespeichert werden.', { exact: true }).waitFor({ timeout: 120000 });
        assert.deepEqual((await readStorage(tab)).records, [pack]);
        assert.deepEqual((await readStorage(tab)).names.filter(name => name.startsWith('civilopedia-edition-')), [pack.cache]);
        await tab.reload();
        await tab.getByRole('button', { name: 'Einstellungen', exact: true }).click();
        await tab.getByRole('button', { name: 'Diese Ausgabe speichern', exact: true }).click();
        await tab.getByText('Zum Offline-Lesen gespeichert', { exact: true }).waitFor({ timeout: 120000 });
        assert.equal((await readStorage(tab)).records.length, 2);
      } finally {
        assets.release();
        await context.close();
      }
    });
  } finally { await rm(directory, { recursive: true, force: true }); }
}
