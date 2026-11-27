import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkNavigationRecovery(browser: Browser, origin: string) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 650 } });
  try {
    const tab = await context.newPage();
    const errors: string[] = [];
    tab.on('pageerror', error => errors.push(error.message));
    const base = '/civilization/6/gathering-storm/';
    const warrior = base + 'en-US/units/unit-warrior/';
    const settler = base + 'en-US/units/unit-settler/';
    const catalog = '**/content/**/fr-FR/catalog.json';
    const heading = (name: string) => tab.getByRole('heading', { name, level: 1, exact: true });
    const retry = tab.getByRole('button', { name: 'Retry', exact: true });
    async function open(path: string) {
      await tab.goto(origin + path);
      await tab.locator('[data-hydrated="true"]').waitFor();
    }
    async function scrollTo(position: number) {
      await tab.evaluate(y => window.scrollTo(0, y), position);
      await tab.waitForFunction(y => scrollY === y, position);
    }

    await open(warrior);
    const technology = tab.locator('.chapter-nav a[href*="/technologies/"]').first();
    const destination = await technology.getAttribute('href');
    await tab.route('**/content/**/technologies.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await technology.click();
    await retry.waitFor();
    assert.equal(tab.url(), origin + warrior);
    await retry.click();
    await tab.waitForURL(origin + destination);
    await heading('Introduction').waitFor();

    await tab.route(catalog, route => route.fulfill({ status: 503 }));
    const french = base + 'fr-FR/';
    await open(french);
    await retry.waitFor();
    await tab.locator('#language').selectOption('en-US');
    await tab.waitForURL(origin + base + 'en-US/');
    await tab.goBack();
    await heading('Article unavailable').waitFor();
    assert.equal(tab.url(), origin + french);
    await tab.unroute(catalog);
    await retry.click();
    await tab.locator('.chapter-grid').waitFor();
    assert.equal(tab.url(), origin + french);

    await open(warrior);
    let release!: () => void, started!: () => void;
    const heldCatalog = new Promise<void>(resolve => { release = resolve; });
    const requestedCatalog = new Promise<void>(resolve => { started = resolve; });
    await tab.route(catalog, async route => {
      started();
      await heldCatalog;
      await route.continue();
    });
    await tab.locator('#language').selectOption('fr-FR');
    await requestedCatalog;
    await tab.locator('a.brand').click();
    await tab.waitForURL(origin + '/');
    const response = tab.waitForResponse(catalog);
    release();
    await (await response).finished();
    await tab.unroute(catalog);

    let finish!: () => void;
    const heldStartup = new Promise<void>(resolve => { finish = resolve; });
    const englishCatalog = '**/content/**/en-US/catalog.json';
    await tab.route(englishCatalog, async route => {
      await heldStartup;
      await route.fulfill({ status: 503 });
    });
    await open(warrior);
    await tab.locator('a.brand').click();
    await tab.waitForURL(origin + '/');
    const failed = tab.waitForResponse(englishCatalog);
    finish();
    await (await failed).finished();
    await tab.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await retry.count(), 0, 'A departed catalog cannot display an error on Home');
    await tab.unroute(englishCatalog);

    await open(warrior);
    const desktopSearch = tab.locator('#search');
    await desktopSearch.fill('Settler');
    const result = tab.locator(`#article-results a[href="${settler}"]`);
    await result.waitFor();
    await scrollTo(240);
    await result.evaluate((link: HTMLAnchorElement) => link.click());
    await heading('Settler').waitFor();
    await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
    await scrollTo(300);
    await tab.goBack();
    await heading('Warrior').waitFor();
    await tab.waitForFunction(() => scrollY === 240);
    await scrollTo(150);
    await tab.goForward();
    await heading('Settler').waitFor();
    await tab.waitForFunction(() => scrollY === 300);
    await tab.goBack();
    await heading('Warrior').waitFor();
    await tab.waitForFunction(() => scrollY === 150);

    await desktopSearch.fill('Amani');
    await tab.locator('#article-results a[href$="/governor-the-ambassador/"]').click();
    await tab.locator('img.portrait').waitFor();
    await desktopSearch.fill('Warrior');
    await tab.locator(`#article-results a[href="${warrior}"]`).click();
    await tab.locator('svg.portrait[viewBox$="256 256"]').waitFor();

    await tab.setViewportSize({ width: 390, height: 253 });
    await open(warrior);
    const searchButton = tab.locator('.breadcrumb-search');
    await searchButton.click();
    const mobileSearch = tab.locator('#mobile-search');
    await mobileSearch.fill('Warrior');
    const panel = tab.locator('#mobile-article-results');
    await panel.locator(`a[href="${warrior}"]`).waitFor();
    const shortHeight = await panel.evaluate(list => list.clientHeight);
    await tab.setViewportSize({ width: 390, height: 750 });
    await tab.waitForFunction(height => document.getElementById('mobile-article-results')!.clientHeight > height, shortHeight);
    await mobileSearch.press('Escape');
    await tab.waitForFunction(() => document.activeElement?.matches('.breadcrumb-search'));
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
