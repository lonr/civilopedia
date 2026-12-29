import assert from 'node:assert/strict';
import type { Browser } from 'playwright-core';
import { pwaShortcutHref, pwaStartHref, type Library } from '../../src/app/model.ts';

export async function checkLanguageNavigation(browser: Browser, origin: string, library: Library) {
  const context = await browser.newContext({ locale: 'fr-CA', serviceWorkers: 'block' });
  try {
    const tab = await context.newPage();
    const home = '/fr-FR/';
    const language = '#home-language';
    const ready = () => tab.locator('[data-hydrated="true"] main > [aria-busy="false"]').waitFor();
    const at = async (path: string, locale: string) => {
      await tab.waitForURL(origin + path);
      await tab.waitForFunction(locale => document.documentElement.lang === locale, locale);
      await ready();
    };
    await tab.goto(origin + '/');
    await at(home, 'fr-FR');
    await tab.goto(origin + pwaStartHref);
    await at(home, 'fr-FR');
    await tab.locator('footer [data-home-language][lang="en-US"]').click();
    await at('/', 'en-US');
    await tab.goBack();
    await at(home, 'fr-FR');
    await tab.goForward();
    await at('/', 'en-US');
    await tab.goto(origin + '/');
    await at('/', 'en-US');
    await tab.goto(origin + pwaStartHref);
    await at('/', 'en-US');
    const next = await context.newPage();
    await next.goto(origin + '/');
    await next.locator(language).waitFor();
    assert.equal(await next.locator(language).inputValue(), 'en-US');
    await next.close();

    if (!['5', '6', '7'].every(id => library.games.some(game => game.id === id))) return;

    const standard = '/civilization/6/standard/ja-JP/units/unit-warrior/';
    const modern = '/civilization/7/modern/ja-JP/concepts/intro/';
    const braveNewWorld = '/civilization/5/brave-new-world/ja-JP/home/home/';
    const japaneseHome = '/ja-JP/';
    await tab.locator(language).selectOption('ja-JP');
    await at(japaneseHome, 'ja-JP');
    await tab.goto(origin + standard);
    await at(standard, 'ja-JP');
    await tab.goto(origin + modern);
    await at(modern, 'ja-JP');
    await tab.goto(origin + '/');
    await at(japaneseHome, 'ja-JP');
    await tab.goto(origin + pwaStartHref);
    await at(modern, 'ja-JP');
    await tab.goto(origin + pwaShortcutHref('6'));
    await at(standard, 'ja-JP');
    await tab.goto(origin + pwaShortcutHref('5'));
    await at(braveNewWorld, 'ja-JP');
    await tab.reload();
    await at(braveNewWorld, 'ja-JP');
    assert.equal(await tab.locator('.brand-seal').getAttribute('href'), japaneseHome);
    await tab.locator('#game').selectOption('6');
    await at(standard, 'ja-JP');
    await tab.goBack();
    await at(braveNewWorld, 'ja-JP');
    await tab.goForward();
    await at(standard, 'ja-JP');
    await tab.goto(origin + pwaShortcutHref('7'));
    await at(modern, 'ja-JP');
    await tab.goto(origin + '/?lang=fr-FR');
    await at(home, 'fr-FR');
    await tab.goto(origin + '/?lang=en-US');
    await at('/?lang=en-US', 'en-US');
    await tab.reload();
    await at('/?lang=en-US', 'en-US');
    await tab.goto(origin + '/');
    await at(japaneseHome, 'ja-JP');

    // Portuguese still exercises fallback without changing the saved home language.
    await tab.locator(language).selectOption('pt-BR');
    await at('/pt-BR/', 'pt-BR');
    await tab.goto(origin + pwaShortcutHref('5'));
    await at('/civilization/5/brave-new-world/en-US/home/home/', 'en-US');
    assert.equal(await tab.locator('.brand-seal').getAttribute('href'), '/pt-BR/');
  } finally {
    await context.close();
  }
}
