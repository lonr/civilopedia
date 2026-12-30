import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { articleFile } from '../../src/app/chapter-files.ts';
import { contentBase, type Article, type Catalog, type Page } from '../../src/app/model.ts';

export async function checkArtworkReuse(browser: Browser, origin: string) {
  const tab = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  const base = origin + '/civilization/6/gathering-storm/en-US/units/';
  let releaseCatalog!: () => void;
  const gate = new Promise<void>(resolve => { releaseCatalog = resolve; });
  let chapterRequests = 0;
  tab.on('request', request => { if (/\/units(?:\.\d+)?\.json$/.test(request.url())) ++chapterRequests; });
  try {
    await tab.route('**/catalog.json', async route => { await gate; await route.continue(); }, { times: 1 });
    await tab.goto(base + 'unit-warrior/', { waitUntil: 'domcontentloaded' });
    const current = tab.locator('#article-results a[aria-current="page"]');
    await current.locator('image').waitFor();
    const initial = await tab.evaluateHandle(() => ({
      history: history.length,
      artwork: [...document.querySelectorAll('.article-portrait image, .facts image, .adjacent-entries image')],
    }));
    releaseCatalog();
    await tab.locator('#article-results[data-chapter-list]').waitFor();
    assert.ok(await initial.evaluate(({ artwork }) => artwork.every(node => node.isConnected)),
      'Finishing the catalog keeps article artwork mounted');

    const sidebar = await current.locator('image').elementHandle();
    await current.click();
    await tab.locator('.breadcrumb-entry').click();
    await tab.locator('.entry-picker a[aria-current="page"]').click();
    await tab.locator('.entry-picker').waitFor({ state: 'hidden' });
    assert.equal(chapterRequests, 0, 'Selecting the displayed article does not fetch its chapter');
    assert.ok(await sidebar.evaluate(node => node.isConnected), 'Reselecting an entry preserves its sidebar icon');
    assert.ok(await initial.evaluate(state => state.history === history.length && state.artwork.every(node => node.isConnected)),
      'Selecting the current entry preserves history and artwork');

    const portrait = tab.locator('svg.portrait');
    const sheet = await portrait.locator('image').elementHandle();
    const source = await sheet.getAttribute('href');
    const crop = await portrait.getAttribute('viewBox');
    await tab.locator('#article-results a[href$="/unit-sumerian-war-cart/"]').click();
    await tab.waitForURL(base + 'unit-sumerian-war-cart/');
    assert.equal(await portrait.locator('image').getAttribute('href'), source);
    assert.notEqual(await portrait.getAttribute('viewBox'), crop);
    assert.ok(await sheet.evaluate(node => node === document.querySelector('svg.portrait image')),
      'Changing the crop on the same portrait sheet preserves its image element');
    // Move to search after the URL and heading change, before the next frame.
    await tab.evaluate(() => {
      const changed = new MutationObserver(() => {
        if (document.getElementById('article-title')?.textContent?.trim() !== 'Warrior') return;
        changed.disconnect();
        document.getElementById('search')!.focus();
      });
      changed.observe(document.querySelector('main')!, { subtree: true, childList: true, characterData: true });
    });
    await tab.locator('#article-results a[href$="/unit-warrior/"]').click();
    await tab.waitForURL(base + 'unit-warrior/');
    await tab.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
    assert.equal(await tab.evaluate(() => document.activeElement?.id), 'search', 'Navigation preserves new search focus');
    assert.equal(await portrait.getAttribute('viewBox'), crop);
    const fact = (text: string) => tab.locator('.facts .fact-row').filter({ hasText: text }).first();
    const production = await fact('Production').locator('image').elementHandle();
    const strength = await fact('Melee Strength').locator('image').elementHandle();
    await tab.locator('#search').fill('Slinger');
    await tab.locator('#search').press('Enter');
    await tab.waitForURL(base + 'unit-slinger/');
    assert.equal(await portrait.getAttribute('aria-label'), 'Slinger');
    assert.notEqual(await portrait.locator('image').getAttribute('href'), source);
    assert.equal(await sheet.evaluate(node => node.isConnected), false, 'A new portrait sheet replaces its image element');
    assert.ok(await production.evaluate(node => node.isConnected));
    assert.ok(await strength.evaluate(node => node.isConnected));
    assert.match(await fact('Production').innerText(), /35/);
    assert.equal(await fact('Melee Strength').locator('.fact-value').innerText(), '5');

    // A second click can cancel a switch while the first catalog is in flight.
    const pending = new Promise<void>(resolve => { releaseCatalog = resolve; });
    await tab.route('**/catalog.json', async route => { await pending; await route.continue(); }, { times: 1 });
    await tab.goto(base + 'unit-warrior/', { waitUntil: 'domcontentloaded' });
    await tab.locator('#search').waitFor();
    await tab.locator('#article-results a:visible:not([aria-current])').first().click();
    await tab.locator('main [aria-busy="true"]').waitFor({ state: 'attached' });
    await current.click();
    releaseCatalog();
    await tab.locator('#search').fill('Iron');
    await tab.locator('#article-results a[href$="/resources/resource-iron/"]').waitFor();
    assert.equal(tab.url(), base + 'unit-warrior/', 'A cancelled switch keeps the original article and completes its catalog');
  } finally {
    releaseCatalog();
    await tab.close();
  }
}

export async function checkPortraitNavigation(browser: Browser, origin: string) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  let releaseSheet!: () => void;
  const heldSheet = new Promise<void>(resolve => { releaseSheet = resolve; });
  try {
    const tab = await context.newPage();
    tab.setDefaultTimeout(15000);
    const base = '/civilization/5/brave-new-world/en-US/';
    const path = 'units/unit-jet-fighter';
    const destination = base + path + '/';
    await tab.goto(origin + base + 'units/unit-caravan/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const initial: Page = await tab.locator('#page-data').evaluate(node => JSON.parse(node.textContent!));
    const responseCatalog = await tab.request.get(origin + contentBase(initial.library, initial.route!) + '/catalog.json');
    assert.ok(responseCatalog.ok());
    const catalog: Catalog = await responseCatalog.json();
    const units = catalog.sections.find(section => section.id === 'units')!;
    const thumbnail = units.items.find(item => item.path === path)!.portrait!;
    const group = await tab.request.get(new URL(articleFile(units, path)!, responseCatalog.url()).href);
    const articles: Record<string, Article> = await group.json();
    const target = articles[path].portrait!;
    assert.notEqual(thumbnail.src, target.src);
    const portrait = tab.locator('svg.portrait');
    const previous = await portrait.elementHandle();
    assert.notEqual(target.src, await portrait.locator('image').getAttribute('href'));
    const targetSheet = origin + target.src;

    let requested = false;
    await tab.route(targetSheet, async route => {
      requested = true;
      await heldSheet;
      await route.continue();
    });
    await tab.locator('#search').fill('Jet Fighter');
    const result = tab.locator(`#article-results a[href="${destination}"]`);
    assert.equal(await result.locator('image').getAttribute('href'), thumbnail.src);
    assert.equal(requested, false, 'Searching must not request a full-size portrait');
    await Promise.all([tab.waitForRequest(targetSheet), result.click()]);
    await tab.waitForURL(origin + destination);
    assert.equal(await previous.evaluate(node => node.isConnected), false, 'A pending sheet must not paint the old bitmap using the new crop');
    assert.equal(await portrait.getAttribute('viewBox'), `${target.x} ${target.y} ${target.cell} ${target.cell}`);
    assert.equal(await portrait.getAttribute('aria-label'), 'Jet Fighter');
    assert.equal(await portrait.locator('image').getAttribute('href'), target.src);

    const response = tab.waitForResponse(targetSheet);
    releaseSheet();
    const loaded = await response;
    assert.ok(loaded.ok());
    assert.equal(await loaded.finished(), null);
  } finally {
    releaseSheet();
    await context.close();
  }
}
