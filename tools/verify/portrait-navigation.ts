import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { contentBase, type Article, type Page } from '../../src/app/model.ts';

export async function checkPortraitNavigation(browser: Browser, origin: string) {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  let releaseSheet!: () => void;
  const heldSheet = new Promise<void>(resolve => { releaseSheet = resolve; });
  try {
    const tab = await context.newPage();
    tab.setDefaultTimeout(15000);
    const base = '/civilization/5/brave-new-world/en-US/units/';
    const destination = base + 'unit-inquisitor/';
    await tab.goto(origin + base + 'unit-caravan/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const initial: Page = await tab.locator('#page-data').evaluate(node => JSON.parse(node.textContent!));
    const units = await tab.request.get(origin + contentBase(initial.library, initial.route!) + '/units.json');
    assert.ok(units.ok());
    const articles: Record<string, Article> = await units.json();
    const target = articles['units/unit-inquisitor'].portrait!;
    const portrait = tab.locator('svg.portrait');
    const previous = await portrait.elementHandle();
    assert.notEqual(target.src, await portrait.locator('image').getAttribute('href'));
    const targetSheet = origin + target.src;

    await tab.route(targetSheet, async route => {
      await heldSheet;
      await route.continue();
    });
    await tab.locator('#search').fill('Inquisitor');
    await Promise.all([
      tab.waitForRequest(targetSheet),
      tab.locator(`#article-results a[href="${destination}"]`).click(),
    ]);
    await tab.waitForURL(origin + destination);
    assert.equal(await previous.evaluate(node => node.isConnected), false, 'A pending sheet must not paint the old bitmap using the new crop');
    assert.equal(await portrait.getAttribute('viewBox'), `${target.x} ${target.y} ${target.cell} ${target.cell}`);
    assert.equal(await portrait.getAttribute('aria-label'), 'Inquisitor');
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
