import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { articleFile } from '../../src/app/chapter-files.ts';
import type { Catalog } from '../../src/app/model.ts';

function gate() {
  let release!: () => void;
  const wait = new Promise<void>(resolve => { release = resolve; });
  return { wait, release };
}

export async function checkArticlePriority(browser: Browser, origin: string) {
  await checkPortraitLimit(browser, origin, 'block');
  await checkPortraitLimit(browser, origin, 'allow');
}

async function checkPortraitLimit(browser: Browser, origin: string, serviceWorkers: 'allow' | 'block') {
  const limit = 3;
  const tab = await browser.newPage({ serviceWorkers, viewport: { width: 1440, height: 900 } });
  const sheets = gate(), article = gate();
  try {
    const catalogResponse = tab.waitForResponse('**/catalog.json');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/units/unit-warrior/');
    const rail = tab.locator('#article-results[data-chapter-list]');
    await rail.waitFor();
    if (serviceWorkers === 'allow') await tab.waitForFunction(() => !!navigator.serviceWorker.controller);
    const response = await catalogResponse;
    const catalog: Catalog = await response.json();
    const section = catalog.sections.find(section => section.id === 'civilizations')!;
    const norway = 'civilizations/civilization-norway';
    const data = new URL(articleFile(section, norway)!, response.url()).href;
    // The first sheet is also used by the adjacent article link. Hold distinct
    // sidebar-only sheets up to the limit and watch the next visible row.
    const [, ...sources] = new Set(section.items.flatMap(item => item.portrait ? [origin + item.portrait.src] : []));
    assert.ok(sources.length > limit, 'Enough independent thumbnail sheets to exercise the queue');
    const held = sources.slice(0, limit), queued = sources[limit];
    const next = section.items.find(item => item.portrait && origin + item.portrait.src === queued)!;
    // The context sees network requests from both the worker and the page.
    const network = tab.context();
    const waitForRequest = (url: string) => network.waitForEvent('request', r => r.url() === url);
    let requested = false;
    network.on('request', r => { if (r.url() === queued) requested = true; });
    await network.route(url => held.includes(url.href), async route => { await sheets.wait; await route.continue(); });
    await network.route(data, async route => { await article.wait; await route.continue(); });
    const started = Promise.all(held.map(waitForRequest));
    await tab.locator('.chapter-nav a[href*="/civilizations/"]').click();
    // Compact sheets cover many consecutive rows. Include both groups in the
    // viewport to exercise the cap even when many rows share a sheet.
    await tab.setViewportSize({ width: 1440, height: 8192 });
    await rail.locator('details[data-entry-group="Leaders"] summary').click();
    await started;
    assert.equal(requested, false, `The sidebar loads at most ${limit} distinct sheets at a time`);

    // Keep the same rows in view while selecting an article outside the first group.
    const loading = waitForRequest(data);
    await rail.locator(`a[href$="/${norway}/"]`).evaluate((link: HTMLAnchorElement) => link.click());
    await loading;
    const completed = held.map(async url => (await tab.waitForResponse(url)).finished());
    sheets.release();
    await Promise.all(completed);
    await tab.locator('main').getByRole('status').filter({ hasText: 'Loading content…' }).waitFor({ state: 'attached' });
    assert.equal(requested, false, 'Finishing sidebar sheets cannot start another while Norway is pending');

    const resumed = tab.waitForResponse(queued);
    article.release();
    await tab.getByRole('heading', { name: 'Norway', level: 1, exact: true }).waitFor();
    assert.ok((await resumed).ok());
    await rail.locator(`a[href$="/${next.path}/"] .breadcrumb-icon`).waitFor();
  } finally {
    sheets.release();
    article.release();
    await tab.close();
  }
}

export async function checkChapterLoading(browser: Browser, origin: string) {
  const tab = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  const edition = '/civilization/6/gathering-storm/en-US/';
  const warrior = origin + edition + 'units/unit-warrior/';
  const chapter = (id: string) => tab.locator(`.chapter-nav a[href*="/${id}/"]`);
  const articles: string[] = [];
  const errors: string[] = [];
  tab.on('pageerror', error => errors.push(error.message));
  tab.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/content/') && path.includes('/6/gathering-storm/en-US/') && !path.endsWith('/catalog.json')) {
      articles.push(request.url());
    }
  });
  try {
    const catalogResponse = tab.waitForResponse('**/catalog.json');
    const ready = tab.locator('#article-results[data-chapter-list]');
    await tab.goto(warrior);
    await ready.waitFor();
    const response = await catalogResponse;
    const catalog: Catalog = await response.json();
    const section = catalog.sections.find(section => section.id === 'civilizations')!;
    assert.ok(section.groupSize && section.groupSize > 1 && section.groupSize < section.items.length);
    const path = (index: number) => edition + section.items[index].path + '/';
    const file = (index: number) => new URL(articleFile(section, section.items[index].path)!, response.url()).href;
    const first = file(0), boundary = section.groupSize, next = file(boundary);
    assert.notEqual(first, next);
    const civilizations = chapter('civilizations');
    const prefetched = tab.waitForResponse(first);
    await civilizations.hover();
    assert.ok((await prefetched).ok());
    assert.equal(tab.url(), warrior);
    await civilizations.click();
    await tab.waitForURL(origin + path(0));
    await ready.locator(`a[href="${path(1)}"]`).click();
    await tab.waitForURL(origin + path(1));
    assert.deepEqual(articles, [first], 'Hover, click and a nearby article share the first group');
    await ready.locator(`a[href="${path(boundary)}"]`).click();
    await tab.waitForURL(origin + path(boundary));
    assert.deepEqual(articles, [first, next], 'Crossing the boundary loads only the destination group');
    await chapter('units').click();
    await tab.waitForURL(warrior);
    await tab.getByRole('heading', { level: 1, name: 'Warrior', exact: true }).waitFor();
    assert.deepEqual(articles, [first, next], 'Returning to the original article reuses the HTML payload');

    // Reload clears the in-memory groups but preserves the last article for each chapter.
    await tab.reload();
    await ready.waitFor();
    await tab.route(next, route => route.fulfill({ status: 503 }), { times: 1 });
    const failed = tab.waitForResponse(next);
    await civilizations.focus();
    assert.equal((await failed).status(), 503);
    await tab.evaluate(() => new Promise(requestAnimationFrame));
    assert.equal(await tab.locator('main [role="alert"]').count(), 0);
    assert.equal(tab.url(), warrior);
    await tab.keyboard.press('Enter');
    await tab.waitForURL(origin + path(boundary));
    assert.deepEqual(articles, [first, next, next, next], 'Focus prefetches the remembered group and a failed request is retried on selection');

    await tab.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
    await tab.clock.install();
    await tab.reload();
    await ready.waitFor();
    const resources = chapter('resources');
    await resources.hover();
    await resources.focus();
    await tab.clock.fastForward(1000);
    assert.equal(articles.length, 4, 'Data Saver suppresses speculative requests');
    await resources.click();
    await tab.waitForURL('**/resources/**');
    assert.equal(articles.length, 5, 'Data Saver still allows explicit chapter navigation');
    assert.deepEqual(errors, []);
  } finally { await tab.close(); }
}
