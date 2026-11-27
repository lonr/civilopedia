import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Browser } from 'playwright-core';

export async function checkOfflineRecovery(browser: Browser, upstream: string, version: string) {
  const nextVersion = version.replace(/^./, initial => initial === '0' ? '1' : '0');
  let manifestStarted!: () => void, releaseManifest!: () => void;
  const requestedManifest = new Promise<void>(resolve => { manifestStarted = resolve; });
  const heldManifest = new Promise<void>(resolve => { releaseManifest = resolve; });
  let failShell = true, holdManifest = true, upgraded = false;
  // Serve a second release of the same target on the same origin, with the old
  // content URLs retired. The worker still installs and activates in Chrome.
  const gateway = createServer(async (request, response) => {
    try {
      const pathname = new URL(request.url!, upstream).pathname;
      if (failShell && pathname === '/offline/') {
        response.writeHead(503).end('Temporary shell failure');
        return;
      }
      if (holdManifest && pathname.endsWith('/pack.json')) {
        manifestStarted();
        await heldManifest;
      }
      if (upgraded && pathname.startsWith(`/content/${version}/`)) {
        response.writeHead(404).end('Retired release');
        return;
      }
      const path = upgraded && pathname.startsWith(`/content/${nextVersion}/`) ? pathname.replace(nextVersion, version) : pathname;
      const result = await fetch(new URL(path, upstream));
      const body = upgraded && (pathname === '/sw.js' || pathname === '/library.json' || pathname.endsWith('/'))
        ? (await result.text()).replaceAll(version, nextVersion)
        : Buffer.from(await result.arrayBuffer());
      response.writeHead(result.status, { 'Content-Type': result.headers.get('Content-Type') ?? 'application/octet-stream', 'Cache-Control': 'no-store' }).end(body);
    } catch (error) {
      response.writeHead(500).end(String(error));
    }
  });
  const context = await browser.newContext();
  try {
    gateway.listen(0, '127.0.0.1');
    await once(gateway, 'listening');
    const origin = 'http://127.0.0.1:' + (gateway.address() as AddressInfo).port;
    const warrior = origin + '/civilization/6/gathering-storm/en-US/units/unit-warrior/';
    const tab = await context.newPage();
    const settings = tab.getByRole('button', { name: 'Settings', exact: true });
    const save = tab.getByRole('button', { name: 'Save this edition', exact: true });
    const title = tab.getByRole('heading', { level: 1, name: 'Warrior', exact: true });

    await tab.goto(warrior);
    await tab.locator('[data-hydrated="true"]').waitFor();
    await settings.click();
    const retry = tab.getByRole('button', { name: 'Retry offline setup' });
    await retry.waitFor();
    assert.equal(await save.isDisabled(), true);
    failShell = false;
    await retry.click();
    await tab.waitForFunction(() => !!navigator.serviceWorker.controller);

    await save.click();
    await requestedManifest;
    await tab.getByRole('button', { name: 'Cancel', exact: true }).click();
    await tab.getByText(/Download cancelled/).waitFor();
    assert.equal(await save.isEnabled(), true);
    holdManifest = false;
    releaseManifest();
    await save.click();
    await tab.getByText('Saved for offline reading', { exact: true }).waitFor({ timeout: 120000 });

    const connection = tab.locator('.settings-footer').getByRole('status');
    assert.equal(await connection.innerText(), 'Online');
    await context.setOffline(true);
    await connection.filter({ hasText: 'Offline reading' }).waitFor();
    await tab.goto(warrior);
    await title.waitFor();
    await context.setOffline(false);
    upgraded = true;
    await tab.evaluate(async () => {
      const registration = (await navigator.serviceWorker.getRegistration())!;
      const activated = new Promise<void>(resolve => {
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
      });
      await registration.update();
      await activated;
    });
    await context.setOffline(true);
    await tab.goto(warrior);
    await title.waitFor();
    assert.equal(await tab.locator('.page-footer').innerText().then(text => text.includes(nextVersion.slice(0, 8))), true);
    await settings.click();
    await tab.locator('.saved-downloads').getByRole('link', { name: /Gathering Storm/ }).waitFor();
  } finally {
    releaseManifest();
    await context.close();
    gateway.close();
  }
}
