import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';

export async function checkStaticNavigation(browser: Browser, origin: string) {
  const chapter = '/civilization/6/gathering-storm/en-US/units/';
  const warrior = chapter + 'unit-warrior/';
  for (const delayed of [false, true]) {
    const context = await browser.newContext({
      javaScriptEnabled: delayed,
      viewport: { width: 390, height: 844 },
      serviceWorkers: 'block',
    });
    let releaseClient!: () => void;
    const clientReady = new Promise<void>(resolve => { releaseClient = resolve; });
    try {
      const page = await context.newPage();
      if (delayed) await page.route('**/assets/virtual_solid-ssr-entry-client-*.js', async route => {
        await clientReady;
        await route.continue();
      });
      await page.goto(origin + warrior, { waitUntil: 'commit' });
      await page.locator('[data-hydrated="false"]').waitFor();
      await page.locator('.header-context').filter({ hasText: 'Gathering Storm' }).waitFor();
      assert.equal(await page.locator('#game, #edition, #language, .settings-link, .breadcrumb-search, #search').count(), 0);
      assert.equal(await page.locator('span.breadcrumb-entry[aria-current="page"]').count(), 1);
      const chapterLink = page.locator('a#breadcrumb-chapter');
      assert.equal(await chapterLink.getAttribute('href'), chapter);
      await chapterLink.click();
      await page.waitForURL(origin + chapter, { waitUntil: 'commit' });
      await page.locator(`.chapter-grid a[href="${warrior}"]`).click();
      await page.waitForURL(origin + warrior, { waitUntil: 'commit' });
      if (!delayed) continue;

      await chapterLink.focus();
      releaseClient();
      const picker = page.getByRole('button', { name: 'Chapter: Units', exact: true });
      await picker.waitFor();
      await page.waitForFunction(() => document.activeElement?.matches('button#breadcrumb-chapter'));
      assert.equal(await page.locator('#edition').inputValue(), 'gathering-storm');
      await picker.press('Enter');
      await page.locator('#mobile-navigation[open] a[href*="/civilizations/"]').first().click();
      await page.waitForURL('**/civilizations/**');
      await page.goBack();
      await page.waitForURL(origin + warrior);
      await page.getByRole('heading', { level: 1, name: 'Warrior', exact: true }).waitFor();
    } finally {
      releaseClient();
      await context.close();
    }
  }
}
