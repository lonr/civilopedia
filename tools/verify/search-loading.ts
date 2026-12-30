import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import type { Catalog } from '../../src/app/model.ts';
import { indexCatalog, searchCatalog } from '../../src/app/search.ts';

const edition = '/civilization/6/gathering-storm/en-US/';
const warrior = edition + 'units/unit-warrior/';

async function checkDelayedCatalog(tab: Page, origin: string, mobile: boolean, supersede: boolean) {
  const catalog = '**/content/**/en-US/catalog.json';
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await tab.route(catalog, async route => {
    await held;
    await route.continue();
  }, { times: 1 });
  const input = tab.locator(mobile ? '#mobile-search' : '#search');
  const list = tab.locator(mobile ? '#mobile-article-results' : '#article-results');
  const status = tab.locator('.search-status');
  try {
    await tab.goto(origin + warrior, { waitUntil: 'domcontentloaded' });
    if (mobile) await tab.locator('.breadcrumb-search').click();
    // The static catalog contains Ironclad, but neither Settler nor Iron.
    await input.fill('Settler');
    await list.and(tab.locator('[aria-busy="true"]')).waitFor({ state: 'attached' });
    assert.doesNotMatch(await status.innerText(), /matching article/i, 'A partial catalog cannot announce zero results');
    assert.equal(await list.getByText('No matching articles', { exact: true }).count(), 0);
    await input.fill('Iron');
    await input.press('Enter');
    assert.equal(await list.getAttribute('aria-busy'), 'true');
    assert.doesNotMatch(await status.innerText(), /matching article/i, 'A partial match cannot be announced as final');
    assert.equal(await list.locator('a[href$="/units/unit-ironclad/"]').count(), 0);
    if (supersede) await input.fill('Settler');
    const response = tab.waitForResponse(catalog);
    release();
    const full: Catalog = await (await response).json();
    if (supersede) {
      await list.locator('a[href$="/units/unit-settler/"]').waitFor();
      assert.equal(tab.url(), origin + warrior, 'Changing the query cancels the pending Enter');
      assert.equal(await input.inputValue(), 'Settler');
    } else {
      await tab.waitForURL(origin + edition + 'resources/resource-iron/');
      await tab.getByRole('heading', { name: 'Iron', level: 1, exact: true }).waitFor();
    }
    return full;
  } finally { release(); }
}

export async function checkSearchLoading(browser: Browser, origin: string) {
  for (const width of [1440, 390]) {
    const mobile = width === 390;
    const tab = await browser.newPage({ serviceWorkers: 'block', viewport: { width, height: 844 } });
    try {
      await checkDelayedCatalog(tab, origin, mobile, false);
      const catalog = await checkDelayedCatalog(tab, origin, mobile, true);
      const input = tab.locator(mobile ? '#mobile-search' : '#search');
      const list = tab.locator(mobile ? '#mobile-article-results' : '#article-results');
      const links = list.locator('a');
      await input.fill('iro');
      const iron = list.locator('a[href$="/resources/resource-iron/"]');
      await iron.waitFor();
      await list.locator('details').filter({ has: tab.locator('a[href$="/resources/resource-iron/"]') }).locator('summary').click();
      await iron.waitFor({ state: 'hidden' });
      await input.fill('Iron');
      await iron.waitFor();
      assert.equal(await links.first().getAttribute('href'), edition + 'resources/resource-iron/', 'A changed query reveals the best match again');

      // Unlike "s", this query has portraits throughout the first batch.
      await input.fill('man');
      const portraits = list.locator('.entry-label[data-portrait]');
      await portraits.nth(1).waitFor();
      await portraits.first().locator('.breadcrumb-icon').waitFor();
      const distant = portraits.nth(await portraits.count() - 1);
      assert.equal(await distant.locator('.breadcrumb-icon').count(), 0, 'Offscreen rows keep a slot without mounting artwork');
      await distant.scrollIntoViewIfNeeded();
      await distant.locator('.breadcrumb-icon').waitFor();

      const matches = searchCatalog(indexCatalog(catalog), 's', '');
      const paths = [...matches.groups.values()].flat().map(item => edition + item.path + '/');
      await input.fill('s');
      await tab.locator('.search-status').filter({ hasText: paths.length.toLocaleString('en-US') + ' matching articles' }).waitFor();
      const firstBatch = await links.count();
      assert.ok(firstBatch > 0 && firstBatch < paths.length, 'Broad search announces every match but renders a subset');
      assert.equal(await links.first().getAttribute('href'), paths[0]);
      await list.evaluate(element => { element.scrollTop = element.scrollHeight; });
      await links.nth(firstBatch).waitFor();
      assert.equal(await links.nth(firstBatch).getAttribute('href'), paths[firstBatch], 'Scrolling continues in grouped order');

      const boundary = await links.count();
      await links.nth(boundary - 1).focus();
      await tab.keyboard.press('ArrowDown');
      await links.nth(boundary).and(tab.locator(':focus')).waitFor();
      assert.equal(await links.nth(boundary).getAttribute('href'), paths[boundary], 'Keyboard navigation crosses batches');
      if (mobile) {
        const top = await list.evaluate(element => element.scrollTop);
        await tab.keyboard.press('Escape');
        await tab.locator('.breadcrumb-search').click();
        await links.nth(boundary).waitFor();
        assert.equal(await list.evaluate(element => element.scrollTop), top, 'Reopening restores results beyond the first batch');
      }
      await input.fill('Settler');
      await input.press('Enter');
      await tab.waitForURL(origin + edition + 'units/unit-settler/');
    } finally { await tab.close(); }
  }
}

export async function checkMobileRailArtwork(browser: Browser, origin: string) {
  const tab = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
  const media = new Set<string>();
  tab.on('request', request => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/media/5/')) media.add(path);
  });
  try {
    const catalog = tab.waitForResponse('**/catalog.json');
    await tab.goto(origin + '/civilization/5/brave-new-world/en-US/units/unit-warrior/');
    await tab.locator('.breadcrumb-search').waitFor();
    await tab.locator('.rail').waitFor({ state: 'detached' });
    const full: Catalog = await (await catalog).json();
    const mobileRequests = new Set(media);
    assert.ok(mobileRequests.size > 0, 'The article still loads its artwork');
    const article = await tab.locator('img[src], image[href], link[as="image"]').evaluateAll(nodes =>
      nodes.map(node => node.getAttribute('src') ?? node.getAttribute('href')));
    await tab.setViewportSize({ width: 1440, height: 844 });
    const rail = tab.locator('#article-results[data-chapter-list]');
    await rail.locator('a[aria-current="page"] .breadcrumb-icon').waitFor();
    // Some entries share sheets with the adjacent links or facts on mobile.
    const units = full.sections.find(s => s.id === 'units')!.items;
    const group = units.find(item => item.path === 'units/unit-warrior')!.group;
    const other = units.find(item => item.group === group && item.portrait && !article.includes(item.portrait.src));
    assert.ok(other, 'The open group has at least one sidebar-only sheet');
    const link = rail.locator(`a[href$="/${other.path}/"]`);
    await link.scrollIntoViewIfNeeded();
    await link.locator('.breadcrumb-icon').waitFor();
    const portraits = await rail.locator('image[href]').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')!));
    const railOnly = portraits.filter(path => !article.includes(path));
    assert.ok(railOnly.length > 0, 'Desktop rows display additional portraits');
    assert.deepEqual(railOnly.filter(path => mobileRequests.has(path)), [], 'A hidden desktop rail must not fetch artwork');
  } finally { await tab.close(); }
}
