import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkOfflineNavigationDoesNotBlock(browser: Browser, origin: string) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 390, height: 430 } });
  try {
    await context.addInitScript(() => { Object.defineProperty(navigator, 'onLine', { get: () => false }); });
    const tab = await context.newPage();
    const base = origin + '/civilization/6/gathering-storm/en-US/units/';
    const settler = base + 'unit-settler/';
    const browse = tab.getByRole('dialog', { name: 'Browse' });
    const settings = tab.getByRole('dialog', { name: 'Settings' });
    const notice = tab.locator('main').getByRole('alert').filter({ hasText: 'This edition is not installed for offline reading.' });
    await tab.goto(base + 'unit-warrior/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.route('**/content/**/en-US/units*.json', route => route.fulfill({ status: 503 }), { times: 1 });
    await tab.getByRole('button', { name: 'Search articles', exact: true }).click();
    await tab.locator('#mobile-search').fill('Settler');
    await browse.locator(`a[href="${new URL(settler).pathname}"]`).click();
    await browse.waitFor({ state: 'hidden' });
    await notice.getByRole('button', { name: 'Retry', exact: true }).click();
    await tab.waitForURL(settler);
    await tab.getByRole('heading', { name: 'Settler', level: 1, exact: true }).waitFor();

    await tab.route('**/content/**/fr-FR/catalog.json', route => route.abort('internetdisconnected'));
    await tab.getByRole('button', { name: 'Settings', exact: true }).click();
    await settings.locator('#settings-language').selectOption('fr-FR');
    await settings.waitFor({ state: 'hidden' });
    await notice.waitFor();
    assert.equal(tab.url(), settler);
    const nextArticle = tab.locator('.adjacent-entries a').last();
    const nextUrl = new URL((await nextArticle.getAttribute('href'))!, origin);
    await nextArticle.click();
    await tab.waitForURL(nextUrl.href);
    await notice.waitFor({ state: 'hidden' });
  } finally {
    await context.close();
  }
}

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
    let releaseTechnology!: () => void;
    const heldTechnology = new Promise<void>(resolve => { releaseTechnology = resolve; });
    await tab.route('**/content/**/technologies*.json', async route => {
      await heldTechnology;
      await route.fulfill({ status: 503 });
    }, { times: 1 });
    await technology.click();
    const loading = tab.locator('main').getByRole('status').filter({ hasText: 'Loading content…' });
    try {
      await loading.waitFor({ state: 'attached' });
      assert.deepEqual(await loading.evaluate(element => {
        const { position, clipPath } = getComputedStyle(element);
        return { position, clipPath };
      }), { position: 'absolute', clipPath: 'inset(50%)' }, 'The loading announcement stays accessible without taking up space');
      assert.equal(await tab.locator('main > [aria-busy="true"]').count(), 1);
      await heading('Warrior').waitFor();
    } finally { releaseTechnology(); }
    await retry.waitFor();
    await loading.waitFor({ state: 'detached' });
    assert.equal(tab.url(), origin + warrior);
    await retry.click();
    await tab.waitForURL(origin + destination);
    await heading('Introduction').waitFor();

    await tab.route(catalog, route => route.fulfill({ status: 503 }));
    const french = base + 'fr-FR/units/';
    const retryFrench = tab.getByRole('button', { name: 'Réessayer', exact: true });
    const readMetadata = () => tab.evaluate(() => ({
      canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null,
      alternates: Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="alternate"][hreflang]'), link => [link.hreflang, link.href]),
      robots: document.querySelector<HTMLMetaElement>('meta[name="robots"]')?.content ?? null,
    }));
    await open(french);
    const expectedMetadata = await readMetadata();
    await retryFrench.waitFor();
    await tab.locator('#language').selectOption('en-US');
    await tab.waitForURL(origin + base + 'en-US/units/');
    const englishMetadata = await readMetadata();
    if (expectedMetadata.canonical) {
      assert.equal(englishMetadata.canonical, expectedMetadata.canonical.replace('/fr-FR/', '/en-US/'));
      assert.ok(englishMetadata.alternates.length > 1);
    }
    await tab.goBack();
    await heading('Article indisponible').waitFor();
    assert.deepEqual(await readMetadata(), { canonical: null, alternates: [], robots: 'noindex' });
    assert.equal(tab.url(), origin + french);
    await tab.unroute(catalog);
    await retryFrench.click();
    await tab.locator('.chapter-grid').waitFor();
    assert.equal(tab.url(), origin + french);
    assert.deepEqual(await readMetadata(), expectedMetadata);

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

    await tab.setViewportSize({ width: 390, height: 640 });
    await open(warrior);
    const searchButton = tab.locator('.breadcrumb-search');
    await searchButton.click();
    const mobileSearch = tab.locator('#mobile-search');
    const panel = tab.locator('#mobile-article-results');
    await mobileSearch.fill('zzzz-no-match');
    const browse = tab.getByRole('dialog', { name: 'Browse' });
    await browse.getByRole('status').filter({ hasText: '0 matching articles' }).waitFor();
    for (let i = 0; i < 4; i++) {
      await tab.keyboard.press('Tab');
      assert.ok(await browse.evaluate(dialog => document.activeElement === document.body || dialog.contains(document.activeElement)), 'Tab cannot reach the article while Browse is open');
    }
    await browse.getByRole('button', { name: 'Close', exact: true }).click();
    await browse.waitFor({ state: 'hidden' });
    await tab.waitForFunction(() => document.activeElement?.matches('.breadcrumb-search'));

    await tab.setViewportSize({ width: 390, height: 253 });
    await searchButton.click();
    await mobileSearch.fill('Warrior');
    await panel.locator(`a[href="${warrior}"]`).waitFor();
    const shortHeight = await panel.evaluate(list => list.clientHeight);
    await tab.setViewportSize({ width: 390, height: 750 });
    await tab.waitForFunction(height => document.getElementById('mobile-article-results')!.clientHeight > height, shortHeight);
    await mobileSearch.press('Escape');
    await tab.waitForFunction(() => document.activeElement?.matches('.breadcrumb-search'));

    await open(warrior);
    await searchButton.click();
    await mobileSearch.fill('Settler');
    const mobileResult = panel.locator(`a[href="${settler}"]`);
    await mobileResult.waitFor();
    let releaseResult!: () => void;
    const heldResult = new Promise<void>(resolve => { releaseResult = resolve; });
    await tab.route('**/content/**/units*.json', async route => {
      await heldResult;
      await route.fulfill({ status: 503 });
    }, { times: 1 });
    await mobileResult.click();
    try {
      await browse.getByRole('status').filter({ hasText: 'Loading content…' }).waitFor({ state: 'attached' });
      assert.equal(tab.url(), origin + warrior);
    } finally { releaseResult(); }
    const retryResult = browse.getByRole('button', { name: 'Retry', exact: true });
    await retryResult.waitFor();
    assert.equal(await mobileSearch.inputValue(), 'Settler');
    assert.equal(await mobileResult.isVisible(), true);
    await retryResult.click();
    await tab.waitForURL(origin + settler);
    await browse.waitFor({ state: 'hidden' });
    await tab.waitForFunction(() => document.activeElement?.id === 'article-title');

    await open(warrior);
    await tab.locator('.breadcrumb-chapter').click();
    const otherChapter = browse.getByRole('tabpanel').locator('a[href*="/technologies/"]');
    let releaseDismissed!: () => void;
    const heldDismissed = new Promise<void>(resolve => { releaseDismissed = resolve; });
    const technologyResource = '**/content/**/technologies*.json';
    await tab.route(technologyResource, async route => {
      await heldDismissed;
      await route.continue();
    }, { times: 1 });
    const startedDismissed = tab.waitForRequest(technologyResource);
    await otherChapter.click();
    try {
      await startedDismissed;
      await browse.getByRole('button', { name: 'Close', exact: true }).click();
      await tab.locator('main > [aria-busy="false"]').waitFor();
    } finally { releaseDismissed(); }
    await browse.waitFor({ state: 'hidden' });
    assert.equal(tab.url(), origin + warrior, 'Closing Browse cancels an uncommitted chapter selection');

    await tab.setViewportSize({ width: 320, height: 640 });
    await open(warrior);
    assert.equal(await tab.locator('.masthead').evaluate(header => {
      const game = header.querySelector<HTMLSelectElement>('#game')!;
      const edition = header.querySelector<HTMLSelectElement>('#edition')!;
      const gameBounds = game.getBoundingClientRect(), editionBounds = edition.getBoundingClientRect();
      const selected = edition.querySelector(':scope > button');
      return gameBounds.top === editionBounds.top && gameBounds.right <= editionBounds.left &&
        game.selectedOptions[0].textContent === 'Civilization VI' &&
        edition.selectedOptions[0].textContent === 'Gathering Storm' &&
        !!selected && selected.scrollWidth <= selected.clientWidth;
    }), true, 'The full Gathering Storm header selectors share a row at 320 px');

    await open(base + 'pl-PL/units/unit-warrior/');
    assert.equal(await heading('Wojownicy').evaluate(title => {
      const line = document.createRange();
      line.selectNodeContents(title);
      return line.getClientRects().length;
    }), 1, 'The Polish title fits beside its portrait without breaking the word');
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
}
