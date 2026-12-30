import assert from 'node:assert/strict';
import { chromium, type Locator } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { paths } from '../build/target.ts';
import { libraryPath } from '../../src/app/page-data.ts';
import { editionStartHref, href, parseRoute, plain, pwaShortcutHref, pwaStartHref, thirdPartyNotices, type Catalog, type Image, type Library, type Page } from '../../src/app/model.ts';
import type { InstalledPack } from '../../src/offline/packs.ts';
import { checkNavigationRecovery, checkOfflineNavigationDoesNotBlock } from './navigation-recovery.ts';
import { checkStaticNavigation } from './static-navigation.ts';
import { checkInterruptedBrowser, checkOfflineRecovery, checkReleaseTransitions, checkUnavailableOfflineStorage, openPreviewGateway } from './offline-recovery.ts';
import { checkArtworkReuse, checkPortraitNavigation } from './portrait-navigation.ts';
import { checkLanguageNavigation } from './language-navigation.ts';
import { checkMobileRailArtwork, checkSearchLoading } from './search-loading.ts';
import { checkArticlePriority, checkChapterLoading } from './chapter-loading.ts';
const previewOrigin = process.env.PROTOTYPE_ORIGIN ?? 'http://127.0.0.1:4421';
const gateway = await openPreviewGateway(previewOrigin);
const { origin } = gateway;
const executablePath = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const reportPath = resolve(paths.reports, 'browser-report.json');
rmSync(reportPath, { force: true });
const directory = resolve(paths.reports, 'browser-profile'); rmSync(directory, { recursive: true, force: true }); mkdirSync(directory, { recursive: true });
const launch = () => chromium.launchPersistentContext(directory, { executablePath, headless: true, viewport: { width: 1440, height: 1000 } });
let context = await launch();
const errors: string[] = [], checks: string[] = [];
let transitionReleases: Awaited<ReturnType<typeof checkReleaseTransitions>> | undefined;
function observe(tab: import('playwright-core').Page) { tab.on('pageerror', error => { errors.push(error.message); console.error(error.message); }); tab.on('console', message => { if (/hydration|mismatch/i.test(message.text()) || message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); }); tab.setDefaultTimeout(15000); }
async function checkEntryIcon(link: Locator, portrait?: Image) {
  await link.waitFor();
  const icon = link.locator('.entry-label .breadcrumb-icon');
  if (!portrait) {
    assert.equal(await icon.count(), 0);
    return;
  }
  assert.equal(await icon.evaluate(element => {
    const { width, height } = element.getBoundingClientRect();
    const size = element.closest('.app')?.getAttribute('data-game') === '5' ? 37.8 : 27;
    return Math.abs(width - size) < .1 && Math.abs(height - size) < .1 &&
      getComputedStyle(element.parentElement!).columnGap === '12px';
  }), true, 'Entry icons reserve the game’s artwork size and keep the label gap');
  if (portrait.cell) {
    assert.equal(await icon.getAttribute('aria-hidden'), 'true');
    assert.equal(await icon.getAttribute('viewBox'), `${portrait.x} ${portrait.y} ${portrait.cell} ${portrait.cell}`);
    assert.equal(await icon.locator('image').getAttribute('href'), portrait.src);
  } else {
    assert.equal(await icon.getAttribute('alt'), '');
    assert.equal(await icon.getAttribute('src'), portrait.src);
  }
}
async function checkReadingLabels() {
  const tab = await context.browser()!.newPage({ viewport: { width: 320, height: 568 } });
  const base = origin + '/civilization/6/gathering-storm/en-US/';
  try {
    for (const [path, title] of [
      ['civilizations/civilizations-intro/', 'Civilizations — Introduction'],
      ['civilizations/leaders-intro/', 'Leaders — Introduction'],
      ['concepts/victory-1/', 'Victory and Defeat — Introduction'],
    ]) {
      await tab.goto(base + path);
      await tab.locator('[data-hydrated="true"]').waitFor();
      await tab.locator('.brand-seal').click();
      await tab.waitForURL(origin + '/');
      const resume = tab.locator('.edition-resume');
      assert.equal(await resume.innerText(), 'Continue: ' + title);
      assert.ok(await resume.evaluate(el => el.scrollWidth <= el.clientWidth));
    }
    await tab.locator('a[data-last-visited]').click();
    await tab.waitForURL(base + 'concepts/victory-1/');
    const adjacent = tab.locator('.adjacent-entries .entry-label-text');
    assert.deepEqual(await adjacent.allTextContents(), ['Tourism — Cultural Dominance', 'Victory and Defeat — Domination Victory']);
    await tab.locator('.adjacent-entries a[rel="next"]').click();
    await tab.waitForURL(base + 'concepts/victory-2/');
    assert.equal(await adjacent.first().innerText(), 'Victory and Defeat — Introduction');
  } finally {
    await tab.close();
  }
}
async function checkStaticEditionLinks() {
  const scriptless = await context.browser()!.newContext({ javaScriptEnabled: false });
  try {
    const tab = await scriptless.newPage();
    const catalogs: string[] = [];
    tab.on('request', request => { if (request.url().endsWith('/catalog.json')) catalogs.push(request.url()); });
    await tab.goto(origin);
    assert.equal(await tab.locator('.footer-links').getByRole('link', { name: /^Wikipedia/ }).count(), 0);
    for (const game of library.games) for (const profile of game.profiles) {
      const edition = `/civilization/${game.id}/${profile.id}/en-US/`;
      const catalog: Catalog = JSON.parse(readFileSync(`${paths.client}/content/${library.version}/${game.id}/${profile.id}/en-US/catalog.json`, 'utf8'));
      const first = catalog.sections.find(section => section.items.length)?.items[0];
      assert.ok(first);
      const row = tab.locator('.edition-row').filter({ has: tab.locator(`a[href^="${edition}"]`) });
      const links = await row.locator(':scope > a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href')));
      assert.deepEqual(links, [edition + first.path + '/']);
      const redirect = await tab.request.get(origin + edition, { maxRedirects: 0 });
      assert.equal(redirect.status(), 308);
      assert.equal(redirect.headers().location, edition + first.path + '/');
    }
    for (const row of library.games) {
      const profile = row.profiles[0];
      const edition = `/civilization/${row.id}/${profile.id}/`;
      const article = `wonders/${greatLibraryId(row.id)}/`;
      await tab.goto(origin + edition + 'de-DE/' + article);
      const link = tab.locator('.footer-links').getByRole('link', { name: 'Wikipedia · Bibliothek von Alexandria', exact: true });
      assert.equal(await link.getAttribute('href'), 'https://de.wikipedia.org/wiki/Bibliothek_von_Alexandria');
      assert.equal(await link.getAttribute('hreflang'), 'de');
      for (const [locale, variant, displayTitle] of [
        ['zh-Hans-CN', 'zh-cn', '亚历山大图书馆'],
        ['zh-Hant-HK', 'zh-hk', '亞歷山大圖書館'],
      ]) {
        if (!profile.locales.some(option => option.id === locale)) continue;
        await tab.goto(origin + edition + locale + '/' + article);
        const chineseLink = tab.locator('.footer-links').getByRole('link', { name: `Wikipedia · ${displayTitle}`, exact: true });
        const url = new URL((await chineseLink.getAttribute('href'))!);
        assert.equal(url.origin, 'https://zh.wikipedia.org');
        assert.equal(decodeURIComponent(url.pathname), `/${variant}/亚历山大图书馆`);
        assert.equal(await chineseLink.getAttribute('hreflang'), locale);
        assert.equal(await chineseLink.locator('span').getAttribute('lang'), locale);
      }
    }
    assert.deepEqual(catalogs, []);
  } finally { await scriptless.close(); }
  checks.push('Scriptless edition rows link directly to the first native article, and edition Overview URLs redirect 308 to it');
  checks.push('Scriptless articles include Wikipedia footer links in the article language and the matching Chinese script');
}
async function checkClosedGroupArtwork() {
  const edition = '/civilization/6/gathering-storm/en-US/';
  const tab = await context.newPage(); observe(tab);
  try {
    await tab.goto(origin + edition + 'units/unit-warrior/');
    const rail = tab.locator('#article-results');
    const link = rail.locator('a[href$="/units/unit-biplane/"]');
    await tab.locator('[data-chapter-list]').waitFor();
    await link.waitFor({ state: 'attached' });
    const group = link.locator('xpath=ancestor::details');
    const icon = link.locator('.breadcrumb-icon');
    assert.equal(await group.getAttribute('open'), null);
    assert.equal(await rail.locator('details:not([open]) :is(img, image)').count(), 0, 'Closed groups have no active artwork');
    const initial = await link.evaluate(element => {
      element.closest('details')!.querySelector('summary')!.click();
      return {
        labelX: element.querySelector('.entry-label-text')!.getBoundingClientRect().x,
        hasIcon: !!element.querySelector('.breadcrumb-icon'),
      };
    });
    assert.equal(initial.hasIcon, false, 'Native disclosure reveals the label before artwork is mounted');
    await link.scrollIntoViewIfNeeded();
    await icon.waitFor();
    assert.equal(await link.locator('.entry-label-text').evaluate(element => element.getBoundingClientRect().x), initial.labelX, 'Mounting the portrait keeps the label aligned');
    await group.locator('summary').press('Space');
    await icon.waitFor({ state: 'detached' });
    await group.locator('summary').press('Enter');
    await link.scrollIntoViewIfNeeded();
    await icon.waitFor();
    await tab.keyboard.press('Tab');
    assert.equal(await group.locator('a').first().evaluate(element => element === document.activeElement), true);
    await group.locator('summary').press('Space');
    await icon.waitFor({ state: 'detached' });
    assert.equal(await link.count(), 1, 'Closed links remain available for native text search');
  } finally { await tab.close(); }

  const scriptless = await context.browser()!.newContext({ javaScriptEnabled: false, viewport: { width: 1440, height: 900 } });
  try {
    const staticPage = await scriptless.newPage();
    await staticPage.goto(origin + edition + 'units/unit-warrior/');
    await staticPage.locator('#article-results a[aria-current="page"] .breadcrumb-icon').waitFor();
    const group = staticPage.locator('#article-results details[data-entry-group="Air Combat"]');
    const link = group.locator('a').first();
    assert.equal(await link.isVisible(), false);
    await group.locator('summary').press('Enter');
    await link.locator('.breadcrumb-icon').waitFor();
    assert.match((await link.getAttribute('href'))!, /\/units\/unit-biplane\/$/);
  } finally { await scriptless.close(); }
  checks.push('Closed rail groups retain native links and defer artwork with scripting enabled, while static groups reveal links and artwork');
}
async function browserInstalledPacks(): Promise<InstalledPack[]> {
  return (await caches.match('/__editions__', { cacheName: 'civilopedia-editions-v2' }))?.json() ?? [];
}
async function checkChapterOrder(tab: import('playwright-core').Page, game: string) {
  const startingURL = tab.url();
  const expected = await tab.evaluate(() => JSON.parse(document.getElementById('page-data')!.textContent!).catalog.sections.map((section: Catalog['sections'][number]) => section.id));
  const links = await tab.locator('.chapter-nav a').evaluateAll(elements => elements.map(element => new URL((element as HTMLAnchorElement).href).pathname.split('/')[5]));
  assert.deepEqual(links, expected, `Top navigation must include every Civilization ${game} chapter in catalog order`);
  {
    const icons = await tab.locator('.chapter-nav a').evaluateAll(elements => elements.map(element => ({
      src: element.querySelector('svg image')?.getAttribute('href'),
      box: element.querySelector('svg')?.getAttribute('viewBox'),
      native: element.querySelector('svg')?.classList.contains('chapter-native-icon'),
    })));
    const sections = await tab.evaluate(() => JSON.parse(document.getElementById('page-data')!.textContent!).catalog.sections);
    assert.deepEqual(icons, sections.map((section: Catalog['sections'][number]) => ({ src: section.icon!.src, box: `${section.icon!.x} ${section.icon!.y} ${section.icon!.cell} ${section.icon!.cell}`, native: true })));
    assert.ok(icons.every(icon => icon.src?.startsWith(`/media/${game}/`)));
    assert.equal(new Set(icons.map(icon => `${icon.src}:${icon.box}`)).size, expected.length, 'Each native chapter has its own icon');
  }
  const viewport = tab.viewportSize()!;
  for (const width of [320, 390, 580, 850, 851, 1110, 1440, 7680]) {
    await tab.setViewportSize({ width, height: viewport.height });
    assert.equal(await tab.locator('.chapter-nav a').evaluateAll(elements => elements.every(link => !link.textContent?.trim() && !!link.querySelector('svg'))), true, 'Chapters must show only icons at every width');
    assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await tab.locator('.chapter-nav a:visible').count(), expected.length);
    const rowCenters = await tab.locator('.chapter-nav').evaluate(nav => {
      const rows = new Map<number, DOMRect[]>();
      for (const link of nav.querySelectorAll('a')) {
        const bounds = link.getBoundingClientRect();
        const row = rows.get(bounds.top) ?? [];
        row.push(bounds);
        rows.set(bounds.top, row);
      }
      const navBounds = nav.getBoundingClientRect();
      const navCenter = (navBounds.left + navBounds.right) / 2;
      return [...rows.values()].map(row => (row[0].left + row.at(-1)!.right) / 2 - navCenter);
    });
    assert.ok(rowCenters.every(offset => Math.abs(offset) < 1), `Civilization ${game}: each chapter row is centered at ${width}px`);
    assert.equal(await tab.locator('.chapter-nav a').evaluateAll(elements => elements.every(link => {
      const bounds = link.getBoundingClientRect();
      const tooltip = document.getElementById(link.getAttribute('interestfor') ?? '');
      return !!link.getAttribute('aria-label') && !link.hasAttribute('title') && tooltip?.textContent === link.getAttribute('aria-label') && bounds.width >= 44 && bounds.height >= 44;
    })), true);
    for (const index of [0, expected.length - 1]) {
      await tab.locator('.chapter-nav a').nth(index).hover();
      const edgeTooltip = tab.locator('.chapter-tooltip:popover-open');
      await edgeTooltip.waitFor({ state: 'visible', timeout: 500 });
      await tab.evaluate(() => new Promise(requestAnimationFrame));
      const bounds = await edgeTooltip.boundingBox();
      assert.ok(bounds && bounds.x >= 11 && bounds.x + bounds.width <= width - 11, 'Tooltips remain inside the viewport at both ends of wrapped navigation');
      await tab.keyboard.press('Escape');
      await tab.mouse.move(0, 0);
    }
  }
  await tab.setViewportSize(viewport);
  const linksForTooltip = tab.locator('.chapter-nav a');
  const tooltip = tab.locator('.chapter-tooltip:popover-open');
  await linksForTooltip.nth(0).hover();
  await tooltip.waitFor({ state: 'visible', timeout: 500 });
  assert.equal(await tooltip.innerText(), await linksForTooltip.nth(0).getAttribute('aria-label'));
  const firstTooltip = await tooltip.boundingBox();
  const firstLink = await linksForTooltip.nth(0).boundingBox();
  assert.ok(firstTooltip && firstLink && Math.abs(firstTooltip.x + firstTooltip.width / 2 - firstLink.x - firstLink.width / 2) < 1 && Math.abs(firstTooltip.y - firstLink.y - firstLink.height - 8) < 1, 'Tooltip is centered below its own chapter');
  await linksForTooltip.nth(0).hover({ position: { x: 10, y: 10 } });
  assert.deepEqual(await tooltip.boundingBox(), firstTooltip, 'Moving within an icon does not move its tooltip');
  await linksForTooltip.nth(1).hover();
  await tab.waitForFunction(() => document.querySelector('.chapter-tooltip:popover-open')?.textContent === document.querySelectorAll('.chapter-nav a')[1].getAttribute('aria-label'), undefined, { timeout: 500 });
  const secondTooltip = await tooltip.boundingBox();
  const secondLink = await linksForTooltip.nth(1).boundingBox();
  assert.ok(secondTooltip && secondLink && Math.abs(secondTooltip.x + secondTooltip.width / 2 - secondLink.x - secondLink.width / 2) < 1 && Math.abs(secondTooltip.y - secondLink.y - secondLink.height - 8) < 1, 'Each chapter has its own tooltip position');
  await tooltip.hover();
  await tab.waitForTimeout(250);
  assert.equal(await tooltip.isVisible(), true, 'Tooltip stays open when its content is hovered');
  await tab.keyboard.press('Escape');
  assert.equal(await tooltip.count(), 0, 'Escape dismisses the tooltip');
  await tab.mouse.move(0, 0);
  await linksForTooltip.nth(0).focus();
  await tab.keyboard.press('Tab');
  await tab.waitForFunction(() => document.querySelector('.chapter-tooltip:popover-open')?.textContent === document.querySelectorAll('.chapter-nav a')[1].getAttribute('aria-label'), undefined, { timeout: 500 });
  assert.equal(await tooltip.innerText(), await linksForTooltip.nth(1).getAttribute('aria-label'));
  await tab.keyboard.press('Escape');
  assert.equal(await tooltip.count(), 0, 'Escape dismisses without moving keyboard focus');
  assert.equal(await linksForTooltip.nth(1).evaluate(element => element === document.activeElement), true);
  await linksForTooltip.nth(1).blur();
  checks.push(`Civilization ${game}: immediate tooltips stay below their own chapters, remain stationary as the pointer moves, support hover and keyboard focus, and dismiss with Escape`);
  await tab.screenshot({ path: `${paths.reports}/chapters-civ${game}.png` });
  checks.push(`Civilization ${game}: chapter rows stay centered and icon-only from 320px to 7680px with named 44px targets`);
  const destination = await linksForTooltip.nth(1).getAttribute('href');
  await tab.locator('#search').fill('Warrior');
  await tab.locator('#article-results.searching[aria-busy="false"]').waitFor();
  await linksForTooltip.nth(1).click();
  await tab.waitForURL(origin + destination!);
  await tab.locator('main > [aria-busy="false"]').waitFor();
  await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
  await tab.locator('#search').fill('');
  const activeEntry = tab.locator('#article-results a[aria-current]');
  await activeEntry.waitFor();
  assert.equal(await activeEntry.getAttribute('href'), destination);
  assert.equal(await tab.locator('.chapter-grid').count(), 0);
  assert.equal(await tab.locator('.breadcrumb > ol > li').count(), 2);
  checks.push(`Civilization ${game}: chapter navigation opens an article and hides overview links`);
  await tab.goto(startingURL);
  await tab.locator('[data-hydrated="true"]').waitFor();
}
async function checkChapterScroll(tab: import('playwright-core').Page) {
  const startingURL = tab.url(), viewport = tab.viewportSize()!;
  for (const width of [390, 1440]) {
    await tab.setViewportSize({ width, height: 480 });
    await tab.goto(startingURL);
    await tab.locator('[data-hydrated="true"]').waitFor();
    const link = tab.locator('.chapter-nav a:not([aria-current])').first();
    const destination = await link.getAttribute('href');
    await tab.evaluate(() => window.scrollTo(0, 24));
    const before = await tab.evaluate(() => scrollY);
    assert.equal(before, 24);
    await link.click();
    await tab.waitForURL(origin + destination!);
    await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
    assert.equal(await tab.locator('#article-title').evaluate(heading => {
      const bounds = heading.getBoundingClientRect();
      return bounds.top >= 0 && bounds.bottom <= innerHeight;
    }), true, `Chapter navigation shows the new heading at ${width}px`);
    const destinationScroll = await tab.evaluate(() => scrollY);
    await tab.goBack();
    await tab.waitForURL(startingURL);
    await tab.waitForFunction(expected => scrollY === expected, before);
    await tab.goForward();
    await tab.waitForURL(origin + destination!);
    await tab.waitForFunction(expected => scrollY === expected, destinationScroll);
  }
  await tab.setViewportSize(viewport);
  await tab.goto(startingURL);
  await tab.locator('[data-hydrated="true"]').waitFor();
  checks.push('Top chapter links show and focus the new heading on mobile and desktop; Back and Forward restore scroll');
}

async function checkChapterResume() {
  // Playwright sees a page request even when the worker handles it before
  // page.route can hold it. This scenario tests navigation scheduling directly.
  const isolated = await context.browser()!.newContext({ serviceWorkers: 'block' });
  const tab = await isolated.newPage();
  observe(tab);
  const route = parseRoute(warrior)!;
  const chapter = (section: string, picker = false) => {
    const mobile = tab.viewportSize()!.width < 1200;
    const navigation = picker ? mobile ? '[aria-labelledby=browse-tab-chapter]' : '.chapter-picker' : '.chapter-nav';
    return tab.locator(`${navigation} a[href*="/${section}/"]`);
  };
  const scroller = tab.locator('.entry-picker .breadcrumb-picker-scroll');
  const chapterButton = tab.locator('button.breadcrumb-chapter');
  const rail = tab.locator('#article-results');
  const railState = () => rail.evaluate(list => ({
    top: list.scrollTop,
    groups: [...list.querySelectorAll<HTMLDetailsElement>('details')].filter(group => group.open).map(group => group.dataset.entryGroup),
  }));
  const open = async (path: string) => {
    await tab.goto(origin + path);
    await tab.locator('[data-hydrated="true"]').waitFor();
  };
  const first = async (target: typeof route, section: string) => {
    const data = await tab.request.get(origin + `/content/${library.version}/${target.game}/${target.profile}/${target.locale}/catalog.json`);
    const full: Catalog = await data.json();
    const [id, entry] = full.sections.find(row => row.id === section)!.items[0].path.split('/');
    return href({ ...target, section: id, id: entry });
  };
  const switchTo = async (section: string, destination: string, picker = false) => {
    if (picker) await chapterButton.click();
    await chapter(section, picker).click();
    await tab.waitForURL(origin + destination);
    await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
  };
  try {
    await tab.setViewportSize({ width: 1440, height: 900 });
    await open(warrior);
    await rail.and(tab.locator('[data-chapter-list]')).waitFor();
    const technologies = await first(route, 'technologies');
    const intro = await first(route, 'units');
    assert.notEqual(intro, warrior, 'The fixture must start on a nondefault article');
    await rail.evaluate(list => {
      const closed = [...list.querySelectorAll('details:not([open]) > summary')].slice(0, 3);
      for (const summary of closed) (summary as HTMLElement).click();
      list.scrollTop = 120;
    });
    const browse = await railState();
    assert.ok(browse.top > 0 && browse.groups.length >= 3);
    await tab.setViewportSize({ width: 1199, height: 900 });
    await rail.waitFor({ state: 'detached' });
    await tab.setViewportSize({ width: 1200, height: 900 });
    await rail.waitFor();
    await tab.setViewportSize({ width: 1440, height: 900 });
    assert.deepEqual(await railState(), browse, 'Resizing across the rail breakpoint restores desktop groups and scroll');
    await tab.locator('.breadcrumb-entry').click();
    const pickerTop = await scroller.evaluate(list => { list.scrollTop = 150; return list.scrollTop; });
    assert.ok(pickerTop > 0);
    await tab.keyboard.press('Escape');
    await scroller.waitFor({ state: 'detached' });

    const historyLength = await tab.evaluate(() => history.length);
    await tab.evaluate(() => window.scrollTo(0, 24));
    await chapter('units').click();
    assert.equal(tab.url(), origin + warrior);
    assert.equal(await tab.evaluate(() => [history.length, scrollY]).then(value => value.join('/')), `${historyLength}/24`);
    let release!: () => void, intercepted!: () => void;
    const held = new Promise<void>(resolve => { release = resolve; });
    const started = new Promise<void>(resolve => { intercepted = resolve; });
    await tab.route('**/content/**/technologies*.json', async request => {
      intercepted();
      await held;
      await request.continue();
    }, { times: 1 });
    try {
      await chapter('technologies').click();
      await started;
      await chapter('units').click();
      await tab.locator('main > [aria-busy="false"]').waitFor();
      assert.equal(tab.url(), origin + warrior, 'Reselecting the visible chapter cancels a pending switch');
    } finally { release(); }
    await switchTo('technologies', technologies);
    await switchTo('units', warrior, true);
    assert.deepEqual(await railState(), browse, 'Chapter resume restores desktop groups and scroll');
    await tab.locator('.breadcrumb-entry').click();
    assert.equal(await scroller.evaluate(list => list.scrollTop), pickerTop, 'Chapter resume restores the entry picker scroll');
    await tab.keyboard.press('Escape');
    await scroller.waitFor({ state: 'detached' });
    await chapterButton.click();
    const previousLength = await tab.evaluate(() => history.length);
    await chapter('units', true).click();
    await tab.locator('.chapter-picker').waitFor({ state: 'hidden' });
    assert.equal(tab.url(), origin + warrior);
    assert.equal(await tab.evaluate(() => history.length), previousLength);
    await tab.goBack(); await tab.waitForURL(origin + technologies);
    await tab.goForward(); await tab.waitForURL(origin + warrior);

    await open(intro);
    assert.equal(await chapter('units').getAttribute('href'), intro, 'An explicit entry URL takes precedence over chapter memory');
    await switchTo('technologies', technologies);
    await tab.locator('#search').fill('Warrior');
    await rail.locator(`a[href="${warrior}"]`).click();
    await tab.waitForURL(origin + warrior);
    await tab.locator('#search').fill('');
    await rail.and(tab.locator('[data-chapter-list]')).waitFor();
    const beforeReload = await railState();
    await switchTo('technologies', technologies);
    await tab.reload();
    await tab.locator('[data-hydrated="true"]').waitFor();
    await switchTo('units', warrior);
    assert.deepEqual(await railState(), beforeReload, 'The tab session restores desktop groups and scroll after reload');
    await tab.setViewportSize({ width: 390, height: 844 });
    await switchTo('technologies', technologies);
    await switchTo('units', warrior, true);
    await tab.locator('.breadcrumb-entry').click();
    assert.equal(await tab.locator('[aria-labelledby=browse-tab-entry] #mobile-article-results').evaluate((list, top) =>
      list.scrollTop === Math.min(top, list.scrollHeight - list.clientHeight), pickerTop), true, 'Mobile chapter resume restores entry scroll within the shared list');
    await tab.keyboard.press('Escape');
    await tab.setViewportSize({ width: 1440, height: 900 });

    const profile = { ...route, profile: profiles[1], section: '', id: '' };
    await open(firstEditionPath(profile.game, profile.profile, profile.locale));
    await switchTo('units', await first(profile, 'units'));
    const otherLanguage = library.games.find(row => row.id === game)!.profiles.find(row => row.id === route.profile)!.locales.find(locale => locale.id !== route.locale)!;
    const language = { ...route, locale: otherLanguage.id, section: '', id: '' };
    await open(firstEditionPath(language.game, language.profile, language.locale));
    await switchTo('units', await first(language, 'units'));

    await open(technologies);
    await tab.evaluate(key => sessionStorage.setItem(key, JSON.stringify({ article: 'units/retired-entry' })), `civilopedia:chapter:${route.game}/${route.profile}/${route.locale}/units`);
    await tab.reload();
    await tab.locator('[data-hydrated="true"]').waitFor();
    await switchTo('units', intro, true);
    checks.push('Chapter switching opens the catalog default, resumes exact articles and list state across controls and reload, respects explicit URLs and history, isolates profiles and languages, and falls back for removed entries');
  } finally { await isolated.close(); }
}

async function checkBreadcrumbNavigation(tab: import('playwright-core').Page) {
  const startingURL = tab.url(), viewport = tab.viewportSize()!;
  const width = 1440;
  await tab.setViewportSize({ width, height: 844 });
  await tab.goto(startingURL); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.evaluate(() => window.scrollTo(0, 24));
  await tab.evaluate(() => new Promise(requestAnimationFrame));
  const chapterButton = tab.locator('.breadcrumb-chapter'), entryButton = tab.locator('.breadcrumb-entry');
  const checkSelectionScroll = async (before: number) => {
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const { top, max } = await tab.evaluate(() => ({ top: scrollY, max: document.documentElement.scrollHeight - innerHeight }));
    assert.equal(top, Math.min(before, Math.max(0, max)), 'Breadcrumb selection preserves the page scroll position');
  };
  await chapterButton.click();
  await tab.locator('.chapter-picker a').first().waitFor();
  const chapters = await tab.locator('.chapter-picker a').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).pathname));
  const topChapters = await tab.locator('.chapter-nav a').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).pathname));
  assert.deepEqual(chapters, topChapters, 'Breadcrumb picker preserves complete native chapter order');
  const panel = await tab.locator('.chapter-picker').boundingBox();
  assert.ok(panel && panel.x >= 0 && panel.y >= 0 && panel.x + panel.width <= width && panel.y + panel.height <= 844, 'Chapter picker stays inside the viewport');
  const chapterAligned = await tab.locator('.chapter-picker a').first().evaluate(link => {
    const style = getComputedStyle(link);
    // Civ V centers its larger native sprite in the standard icon slot with a negative margin.
    const icon = link.firstElementChild!;
    const box = link.getBoundingClientRect();
    const start = icon.getBoundingClientRect().left - parseFloat(getComputedStyle(icon).marginInlineStart);
    return Math.round(start - box.left) === Math.round(parseFloat(style.borderInlineStartWidth) + parseFloat(style.paddingInlineStart));
  });
  assert.equal(chapterAligned, true, 'Chapter picker items are start-aligned rather than horizontally centered');
  await tab.keyboard.press('Escape');
  assert.equal(await chapterButton.evaluate(element => element === document.activeElement), true);
  for (const height of [480, 1800]) {
    await tab.setViewportSize({ width, height });
    await chapterButton.click();
    const chapterList = tab.locator('.chapter-picker .breadcrumb-picker-scroll');
    await chapterList.waitFor();
    const overflow = await chapterList.evaluate(list => list.scrollHeight > list.clientHeight);
    const bounds = (await tab.locator('.chapter-picker').boundingBox())!;
    assert.equal(overflow, height === 480);
    if (overflow) assert.equal(bounds.height, height - 24, 'Long chapter lists use the available viewport height');
    else assert.ok(bounds.height < height - 24, 'Short chapter lists fit their content');
    await tab.keyboard.press('Escape');
  }
  await tab.setViewportSize({ width, height: 844 });
  await entryButton.click();
  await tab.locator('.entry-picker a').first().waitFor();
  const entryBounds = await tab.locator('.entry-picker').boundingBox();
  assert.ok(entryBounds && entryBounds.x >= 0 && entryBounds.y >= 0 && entryBounds.x + entryBounds.width <= width && entryBounds.y + entryBounds.height <= 844, 'Entry picker stays inside the viewport');
  const currentSection = new URL(tab.url()).pathname.split('/')[5];
  assert.equal(await tab.locator('.entry-picker a').evaluateAll((links, section) => links.every(link => new URL((link as HTMLAnchorElement).href).pathname.split('/')[5] === section), currentSection), true);
  assert.equal(await tab.locator('.entry-picker a[aria-current="page"]').count(), 1);
  const entries = tab.locator('.entry-picker .breadcrumb-picker-scroll');
  const pickerSpacing = await entries.evaluate(list => {
    const group = list.querySelector('details.entry-group');
    if (!group) return { hasGroup: false, groupToItem: 0, samePadding: true, matchesEm: true, ulMarginStart: '16px' };
    const summary = group.querySelector(':scope > summary')!;
    const ul = group.querySelector(':scope > ul')!;
    const item = group.querySelector('a')!;
    const sStyle = getComputedStyle(summary), aStyle = getComputedStyle(item);
    const expected = parseFloat(aStyle.fontSize) * 0.4;
    return {
      hasGroup: true,
      groupToItem: Math.round(item.getBoundingClientRect().top - summary.getBoundingClientRect().bottom),
      samePadding: sStyle.paddingBlockStart === aStyle.paddingBlockStart && sStyle.paddingBlockEnd === aStyle.paddingBlockEnd,
      matchesEm: Math.abs(parseFloat(aStyle.paddingBlockStart) - expected) < 0.1,
      ulMarginStart: getComputedStyle(ul).marginInlineStart,
    };
  });
  assert.deepEqual(pickerSpacing, { hasGroup: true, groupToItem: 0, samePadding: true, matchesEm: true, ulMarginStart: '16px' }, 'Entry picker uses collapsible EntryGroup with 0.4em vertical padding and 16px guide margin');
  const entryListScroll = await entries.evaluate(list => { list.scrollTop = 160; return list.scrollTop; });
  assert.ok(entryListScroll > 0, 'The entry list can scroll');
  const reopenEntries = async () => {
    await entries.waitFor({ state: 'detached' });
    await entryButton.click();
    await entries.waitFor();
    assert.equal(await entries.evaluate(list => list.scrollTop), entryListScroll, 'Reopening restores the entry list scroll position');
  };
  await tab.keyboard.press('Escape');
  await reopenEntries();
  const siblings = tab.locator('.entry-picker a:not([aria-current])');
  const sibling = siblings.nth(await siblings.evaluateAll(links => links.findIndex(link => {
    const row = link.getBoundingClientRect(), list = link.closest('.breadcrumb-picker-scroll')!.getBoundingClientRect();
    return row.top >= list.top && row.bottom <= list.bottom;
  })));
  const destination = await sibling.getAttribute('href');
  const entryScroll = await tab.evaluate(() => scrollY);
  await sibling.click(); await tab.waitForURL(origin + destination!);
  await tab.waitForFunction(() => !document.querySelector('.entry-picker')?.matches(':popover-open'));
  await checkSelectionScroll(entryScroll);
  assert.equal(await tab.locator('.breadcrumb-entry > span:not([aria-hidden="true"])').innerText(), await tab.locator('h1').innerText());
  await reopenEntries();
  await tab.keyboard.press('Escape');
  await chapterButton.click();
  const otherChapter = tab.locator('.chapter-picker [data-chapter-switch]:not([aria-current])').first();
  const chapterDestination = await otherChapter.getAttribute('href');
  await otherChapter.click(); await tab.waitForURL(origin + chapterDestination!);
  await tab.waitForFunction(() => !document.querySelector('.chapter-picker')?.matches(':popover-open'));
  await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
  assert.equal(await tab.locator('.breadcrumb-chapter .breadcrumb-chevron').count(), 1, 'The chapter picker has a visible dropdown indicator');
  await tab.setViewportSize(viewport); await tab.goto(startingURL); await tab.locator('[data-hydrated="true"]').waitFor();
  checks.push('Breadcrumb pickers preserve native chapter order, keep page scroll during entry selection, fit chapters to the available height, and restore entry scroll after dismissal and selection');
}
async function checkMobileBreadcrumb(tab: import('playwright-core').Page) {
  const startingURL = tab.url(), viewport = tab.viewportSize()!;
  await tab.setViewportSize({ width: 320, height: 844 });
  await tab.goto(origin + '/civilization/6/gathering-storm/en-US/civilizations/leader-harald-alt/');
  const trail = tab.locator('.breadcrumb > ol');
  const geometry = await trail.evaluate(list => {
    const chapter = list.querySelector('.breadcrumb-chapter')!.getBoundingClientRect();
    const entry = list.querySelector('.breadcrumb-entry')!.getBoundingClientRect();
    const separator = getComputedStyle(list.lastElementChild!, '::before');
    const icons = [...list.querySelectorAll('.breadcrumb-chevron')];
    const iconsFollowLabels = icons.every(icon => {
      const iconBox = icon.getBoundingClientRect();
      const label = icon.previousElementSibling!;
      return Math.abs(iconBox.left - label.getBoundingClientRect().right) < 1 && iconBox.width > 0;
    });
    const editionIcon = getComputedStyle(document.querySelector('#edition')!, '::picker-icon').maskImage;
    const iconsMatch = editionIcon.startsWith('url(') && icons.every(icon => getComputedStyle(icon, '::after').maskImage === editionIcon);
    const label = list.querySelector('.breadcrumb-entry > span')!;
    const entryEllipsized = label.scrollWidth > label.clientWidth && getComputedStyle(label).textOverflow === 'ellipsis';
    return { sameRow: entry.top === chapter.top, entryEllipsized, iconsFollowLabels, iconsMatch, separatorAbsent: separator.content === 'none' };
  });
  assert.deepEqual(geometry, { sameRow: true, entryEllipsized: true, iconsFollowLabels: true, iconsMatch: true, separatorAbsent: true });
  const dialog = tab.getByRole('dialog', { name: 'Browse' });
  const headerRow = dialog.locator('.browse-header');
  const close = dialog.getByRole('button', { name: 'Close', exact: true });
  const originalLayout = await tab.locator('.article-heading').evaluate(element => ({
    top: element.getBoundingClientRect().top + scrollY, height: document.documentElement.scrollHeight,
  }));
  const search = tab.locator('.breadcrumb-search');
  const chapter = tab.locator('.breadcrumb-chapter');
  const entry = tab.locator('.breadcrumb-entry');
  const chapterBounds = (await chapter.boundingBox())!;
  assert.equal((await search.boundingBox())!.y, chapterBounds.y, 'Search aligns with the breadcrumb row');
  const dialogSize = await tab.evaluate(() => ({ x: 0, y: 0, width: document.documentElement.clientWidth, height: visualViewport!.height }));
  let header: Awaited<ReturnType<typeof headerRow.boundingBox>> = null;
  for (const [trigger, tabName] of [[chapter, 'Chapter'], [entry, 'Entry'], [search, 'Search']] as const) {
    await trigger.click();
    const selected = dialog.getByRole('tab', { name: tabName, selected: true });
    await selected.waitFor();
    assert.deepEqual(await dialog.boundingBox(), dialogSize);
    assert.ok((await close.boundingBox())!.width >= 44);
    assert.equal(await dialog.getByRole('heading', { name: 'Browse', exact: true }).count(), 0);
    if (header) assert.deepEqual(await headerRow.boundingBox(), header, 'All tabs share the same compact header');
    else header = await headerRow.boundingBox();
    await close.click();
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await trigger.evaluate(button => button === document.activeElement), true);
  }
  assert.deepEqual(await tab.locator('.article-heading').evaluate(element => ({
    top: element.getBoundingClientRect().top + scrollY, height: document.documentElement.scrollHeight,
  })), originalLayout, 'Opening and dismissing the dialog preserves the article layout');
  await chapter.click();
  const chapterTab = dialog.getByRole('tab', { name: 'Chapter' });
  assert.deepEqual(await dialog.getByRole('tabpanel').getByRole('link').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).pathname)),
    await tab.locator('.chapter-nav a').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).pathname)));
  await chapterTab.press('ArrowRight');
  const entryTab = dialog.getByRole('tab', { name: 'Entry', selected: true });
  await entryTab.waitFor();
  assert.equal(await entryTab.evaluate(element => element === document.activeElement), true);
  const list = dialog.locator('#mobile-article-results');
  assert.equal(await list.locator('a[aria-current="page"]').innerText(), await tab.locator('#article-title').innerText());
  const sectionLabel = dialog.locator('.browse-section-label');
  const entryBar = dialog.locator('.browse-section-bar');
  const entrySearch = dialog.getByRole('button', { name: 'Search articles', exact: true });
  const query = dialog.getByRole('searchbox');
  assert.equal(await query.count(), 0, 'Entry shows a compact search control');
  const tabHeader = (await headerRow.boundingBox())!;
  const bar = (await entryBar.boundingBox())!;
  const button = (await entrySearch.boundingBox())!;
  const label = (await sectionLabel.boundingBox())!;
  const barBorder = await entryBar.evaluate(row => {
    const style = getComputedStyle(row);
    return { style: style.borderBlockEndStyle, width: parseFloat(style.borderBlockEndWidth), color: style.borderBlockEndColor };
  });
  assert.equal(barBorder.style, 'solid', 'The pinned row has a bottom border');
  assert.ok(barBorder.width > 0, 'The pinned row has a visible bottom border');
  assert.equal(bar.y, tabHeader.y + tabHeader.height, 'The pinned row sits flush below the tab header');
  assert.equal(button.x + button.width, bar.x + bar.width, 'Search sits at the end of the pinned bar');
  const center = (bounds: { y: number; height: number }) => bounds.y + bounds.height / 2;
  const barInnerCenter = bar.y + (bar.height - barBorder.width) / 2;
  assert.equal(center(button), barInnerCenter, 'The search button is vertically centered in the pinned row');
  assert.equal(center(label), barInnerCenter, 'The header label is vertically centered in the pinned row');
  const chapterName = await sectionLabel.innerText();
  const group = list.locator('.entry-group > summary').last();
  const groupName = await group.innerText();
  const alignment = await group.evaluate(summary => {
    const row = summary.closest('.browse-panel')!.querySelector('.browse-section-bar')!;
    const label = row.querySelector('.browse-section-label')!;
    const button = row.querySelector('.browse-search')!;
    const textStart = (element: Element) => {
      const text = document.createRange();
      text.selectNodeContents(element);
      return text.getBoundingClientRect().left;
    };
    const labelStyle = getComputedStyle(label), buttonStyle = getComputedStyle(button);
    return {
      matchesList: labelStyle.fontSize === getComputedStyle(summary).fontSize && textStart(label) === textStart(summary),
      evenPadding: labelStyle.paddingBlockStart === labelStyle.paddingBlockEnd
        && labelStyle.paddingBlockStart === buttonStyle.paddingBlockStart
        && labelStyle.paddingBlockEnd === buttonStyle.paddingBlockEnd,
    };
  });
  assert.deepEqual(alignment, { matchesList: true, evenPadding: true });
  const sectionTop = (await sectionLabel.boundingBox())!.y;
  const entryListTop = (await list.boundingBox())!.y;
  const mobileSpacing = await list.evaluate(nav => {
    const summary = nav.querySelector('.entry-group > summary')!;
    const item = nav.querySelector('.entry-group a')!;
    const sStyle = getComputedStyle(summary), aStyle = getComputedStyle(item);
    const expected = parseFloat(aStyle.fontSize) * 0.4;
    return {
      matchesEm: Math.abs(parseFloat(aStyle.paddingBlockStart) - expected) < 0.1,
      samePadding: sStyle.paddingBlockStart === aStyle.paddingBlockStart && sStyle.paddingBlockEnd === aStyle.paddingBlockEnd,
      minHeight: aStyle.minBlockSize,
    };
  });
  assert.deepEqual(mobileSpacing, { matchesEm: true, samePadding: true, minHeight: '0px' }, 'Mobile entry list matches desktop 0.4em article-list vertical spacing');
  const groupTop = await group.evaluate(summary => {
    const list = summary.closest('nav')!;
    list.scrollTop += summary.getBoundingClientRect().top - list.getBoundingClientRect().top + 2;
    return list.scrollTop;
  });
  assert.ok(groupTop > 0);
  await sectionLabel.filter({ hasText: groupName }).waitFor();
  assert.equal((await sectionLabel.boundingBox())!.y, sectionTop, 'The group name replaces the chapter name in the fixed bar');
  await entryTab.press('End');
  await dialog.getByRole('tab', { name: 'Search', selected: true }).waitFor();
  assert.equal(await list.evaluate(element => element.scrollTop), groupTop, 'Blank Search shares Entry’s scroll position');
  assert.equal((await query.boundingBox())!.y, label.y, 'The search field takes the pinned bar’s row');
  assert.equal((await list.boundingBox())!.y, entryListTop, 'Switching between Entry and Search does not shift the list');
  const searchBarStyle = await dialog.locator('.browse-panel .rail-search').evaluate(bar => {
    const style = getComputedStyle(bar);
    return { paddingTop: style.paddingBlockStart, paddingBottom: style.paddingBlockEnd, borderBottomColor: style.borderBlockEndColor };
  });
  assert.deepEqual(searchBarStyle, { paddingTop: '4px', paddingBottom: '4px', borderBottomColor: 'rgba(0, 0, 0, 0)' }, 'Active mobile search uses 4px vertical padding and a transparent bottom border');
  assert.equal(await sectionLabel.count(), 0, 'The expanded field uses the full row');
  await list.evaluate(element => { element.scrollTop = 0; });
  await dialog.getByRole('tab', { name: 'Entry' }).click();
  await sectionLabel.filter({ hasText: chapterName }).waitFor();
  await entrySearch.click();
  await dialog.getByRole('tab', { name: 'Search', selected: true }).waitFor();
  await tab.waitForFunction(() => document.activeElement?.id === 'mobile-search');
  const focusStyle = await query.evaluate(input => {
    const focused = getComputedStyle(input);
    const { outlineStyle, borderBottomColor, borderBottomWidth } = focused;
    (input as HTMLElement).blur();
    return { outlineStyle, borderBottomWidth, highlighted: borderBottomColor !== getComputedStyle(input).borderBottomColor };
  });
  assert.deepEqual(focusStyle, { outlineStyle: 'none', borderBottomWidth: '1px', highlighted: true });
  await query.fill('Harald');
  await dialog.getByRole('tab', { name: 'Entry' }).click();
  assert.equal(await query.count(), 0, 'Returning to Entry collapses the field');
  await sectionLabel.filter({ hasText: chapterName }).waitFor();
  await dialog.getByRole('tab', { name: 'Search' }).click();
  assert.equal(await query.inputValue(), 'Harald', 'Search retains its query when returning from Entry');
  const clear = dialog.getByRole('button', { name: 'Clear search' });
  const clearBounds = (await clear.boundingBox())!;
  assert.ok(clearBounds.width >= 48 && clearBounds.height >= 48);
  await clear.click();
  assert.equal(await query.inputValue(), '');
  assert.equal(await query.evaluate(element => element === document.activeElement), true);
  await dialog.getByRole('tab', { name: 'Entry' }).click();
  await sectionLabel.filter({ hasText: chapterName }).waitFor();
  await tab.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await chapter.evaluate(element => element === document.activeElement), true);
  await tab.setViewportSize({ width: 580, height: 844 });
  const singleRow = await trail.evaluate(list => {
    const [chapter, entry] = list.children;
    return chapter.getBoundingClientRect().top === entry.getBoundingClientRect().top
      && getComputedStyle(entry, '::before').content === 'none';
  });
  assert.ok(singleRow, 'Both pickers still share a row at wider mobile widths, with no separator');
  await tab.setViewportSize({ width: 320, height: 844 });
  await tab.goto(origin + '/civilization/6/gathering-storm/zh-Hans-CN/civilizations/leader-harald-alt/');
  await tab.locator('[data-hydrated="true"]').waitFor();
  await entry.click();
  const localized = tab.getByRole('dialog', { name: '浏览' });
  const current = localized.getByRole('tabpanel').locator('a[aria-current="page"]');
  assert.equal(await current.innerText(), await tab.locator('#article-title').innerText());
  assert.equal(await current.evaluate(link => {
    const title = document.createRange();
    title.selectNodeContents(link);
    const row = link.getBoundingClientRect();
    return [...title.getClientRects()].every(line => line.top >= row.top && line.bottom <= row.bottom && line.right <= row.right);
  }), true, 'The full Chinese title fits in the current entry row');
  await tab.keyboard.press('Escape');
  await tab.setViewportSize(viewport); await tab.goto(startingURL); await tab.locator('[data-hydrated="true"]').waitFor();
  checks.push('Mobile Entry keeps a sticky group label and a search button in one row, expands and focuses search in that row, and preserves list state across tabs');
}
const game = paths.target === 'all' ? '7' : paths.target;
const profiles = { '5': ['brave-new-world', 'base'], '6': ['gathering-storm', 'standard'], '7': ['antiquity', 'exploration'] }[game];
const warrior = `/civilization/${game}/${profiles[0]}/en-US/units/unit-warrior/`;
const greatLibraryId = (game: Page['library']['games'][number]['id']) => game === '7' ? 'wonder-great-library' : 'building-great-library';
const library: Library = JSON.parse(readFileSync(`${paths.client}/library.json`, 'utf8'));
function firstEditionPath(game: Page['library']['games'][number]['id'], profile: string, locale = 'en-US') {
  const edition = library.games.find(row => row.id === game)!.profiles.find(row => row.id === profile)!;
  return editionStartHref({ game, profile, locale, section: '', id: '' }, edition);
}
const catalog: Catalog = JSON.parse(readFileSync(`${paths.client}/content/${library.version}/${game}/${profiles[1]}/en-US/catalog.json`, 'utf8'));
const units = catalog.sections.find(section => section.id === 'units')!.items;
const secondItem = units.find(item => item.path === 'units/unit-warrior') ?? units[0];
const [section, id] = secondItem.path.split('/');
const second = paths.target === 'all' ? '/civilization/5/brave-new-world/en-US/units/unit-caravan/' : href({ game, profile: profiles[1], locale: 'en-US', section, id });
const secondTitle = paths.target === 'all' ? 'Caravan' : secondItem.name;
const secondPack = { '5': 'Base', '6': 'Standard', '7': 'Exploration' }[game];
const removedPack = paths.target === 'all' ? 'Brave New World' : secondPack;
const searchPlaceholders: Record<string, string> = {
  'de-DE': 'Artikel suchen…', 'en-US': 'Search articles…', 'es-ES': 'Buscar artículos…',
  'fr-FR': 'Rechercher des articles…', 'it-IT': 'Cerca articoli…', 'ja-JP': '記事を検索…',
  'ko-KR': '문서 검색…', 'pl-PL': 'Szukaj artykułów…', 'pt-BR': 'Buscar artigos…',
  'ru-RU': 'Поиск статей…', 'zh-Hans-CN': '搜索词条…', 'zh-Hant-HK': '搜尋條目…',
};
async function checkLocalizedInterfaces(tab: import('playwright-core').Page) {
  const english = searchPlaceholders['en-US'];
  for (const game of library.games) {
    const profile = game.profiles[0];
    for (const locale of profile.locales) {
      const path = firstEditionPath(game.id, profile.id, locale.id);
      await tab.goto(origin + path);
      await tab.locator('[data-hydrated="true"]').waitFor();
      assert.equal(await tab.locator('html').getAttribute('lang'), locale.id, path);
      assert.equal(await tab.locator('#language').inputValue(), locale.id, path);
      assert.equal(await tab.locator('#settings-language').inputValue(), locale.id, path);
      assert.equal(await tab.locator('#search').getAttribute('placeholder'), searchPlaceholders[locale.id], path);
      const edition = (await tab.locator('#edition option:checked').innerText()).trim();
      assert.equal(edition, locale.shortProfileName ?? locale.profileName ?? profile.name, path);
      assert.ok((await tab.title()).startsWith(await tab.locator('h1').innerText() + ' · '), path);
      assert.equal(await tab.locator('#edition > button').innerText(), edition, path);
      if (locale.id === 'fr-FR') {
        assert.equal(await tab.locator('#game option:checked').innerText(), 'Civilization ' + ({ '5': 'V', '6': 'VI', '7': 'VII' })[game.id]);
        const expected = {
          '5': ['Brave New World', 'Gods & Kings', 'Jeu de base'],
          '6': ['Gathering Storm', 'Rise and Fall', 'Règles classiques'],
          '7': ['Antiquité', "Âge de l'exploration", 'Âge moderne'],
        };
        assert.deepEqual((await tab.locator('#edition option').allTextContents()).map(plain), expected[game.id]);
        if (game.id !== '7') {
          const viewport = tab.viewportSize()!;
          await tab.setViewportSize({ width: 320, height: 568 });
          assert.equal(await tab.locator('#edition').evaluate(select => {
            const game = document.getElementById('game')!.getBoundingClientRect();
            const edition = select.getBoundingClientRect();
            const settings = document.querySelector('.settings-link')!.getBoundingClientRect();
            return game.top === edition.top && game.right <= edition.left && edition.right <= settings.left
              && select.scrollWidth <= select.clientWidth;
          }), true, path);
          await tab.setViewportSize(viewport);
        }
      }
      if (locale.id !== 'en-US') {
        assert.notEqual(await tab.locator('#search').getAttribute('placeholder'), english, path);
        assert.notEqual(await tab.locator('#settings-language-title').innerText(), 'Language', path);
      }
      await tab.locator('.settings-link').click();
      const settings = tab.getByRole('dialog');
      await settings.locator('.settings-done').waitFor();
      if (locale.id !== 'en-US') {
        assert.notEqual(await settings.locator('#settings-title').innerText(), 'Settings', path);
        assert.notEqual(await settings.locator('#downloads-title').innerText(), 'Offline downloads', path);
        assert.notEqual(await settings.locator('.saved-downloads h4').innerText(), 'Saved editions', path);
      }
      await settings.locator('.settings-done').click();
    }
  }
  const game = library.games.find(game => game.profiles[0].locales.some(locale => locale.id === 'pt-BR'));
  if (game) {
    const viewport = tab.viewportSize()!;
    await tab.setViewportSize({ width: 320, height: 568 });
    await tab.goto(origin + firstEditionPath(game.id, game.profiles[0].id, 'pt-BR'));
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.getByRole('button', { name: 'Configurações', exact: true }).click();
    const settings = tab.getByRole('dialog', { name: 'Configurações' });
    assert.equal(await settings.evaluate(dialog => dialog.scrollWidth <= dialog.clientWidth), true);
    await settings.getByRole('button', { name: 'Fechar', exact: true }).click();
    await tab.setViewportSize(viewport);
  }
  checks.push('Every supported game and locale loads localized search and settings with the edition title in the browser tab');
}
try {
  await checkStaticEditionLinks();
  for (const unavailable of [false, true]) {
    const tab = await context.browser()!.newPage({ serviceWorkers: 'block' });
    try {
      observe(tab);
      const url = libraryPath(library, game);
      const requests: string[] = [];
      tab.on('request', request => {
        const path = new URL(request.url()).pathname;
        if (path === '/library.json' || path.startsWith('/page-libraries/')) requests.push(path);
      });
      if (unavailable) await tab.route(origin + url, route => route.fulfill({ status: 503 }));
      await tab.goto(origin + warrior);
      await tab.locator('.app[data-hydrated="true"][data-release="' + library.version + '"]').waitFor();
      assert.deepEqual(requests, unavailable ? [url, '/library.json'] : [url]);
    } finally { await tab.close(); }
  }
  checks.push('Game pages reuse one library preload and can start with the compatible combined library if it fails');
  if (paths.target === 'all' || game === '5') {
    await checkMobileRailArtwork(context.browser()!, origin);
    checks.push('Civ V skips desktop-only rail artwork on mobile and displays the portraits after resizing');
  }
  if (paths.target === 'all' || game === '6') {
    await checkReadingLabels();
    checks.push('Continue and adjacent links distinguish VI introductions by their destination group');
    await checkStaticNavigation(context.browser()!, origin);
    checks.push('Before hydration, chapter links reach the static index, controls match their capabilities, and the enhanced picker preserves focus and Back');
    await checkClosedGroupArtwork();
    await checkSearchLoading(context.browser()!, origin);
    checks.push('Search waits for the full edition, cancels superseded selections and reveals more results by scrolling and keyboard');
    await checkArtworkReuse(context.browser()!, origin);
    checks.push('Current-entry clicks preserve history and artwork, shared portraits and fact icons update in place');
    await checkChapterLoading(context.browser()!, origin);
    checks.push('Chapter switches reuse the initial article and load groups on demand. Hover and focus respect chapter memory, retry and Data Saver');
    await checkArticlePriority(context.browser()!, origin);
    checks.push('The sidebar limits artwork to three simultaneous requests, pauses during navigation and resumes when the article opens');
    await checkOfflineNavigationDoesNotBlock(context.browser()!, origin);
    checks.push('An unavailable offline edition closes the active dialog and leaves Retry and other page links accessible');
    await checkNavigationRecovery(context.browser()!, origin);
    checks.push('Failed navigation retries the intended URL, history restores both directions, superseded requests are ignored, and portraits and mobile search react to changes');
    await checkUnavailableOfflineStorage(context.browser()!, origin);
    checks.push('Missing service workers or Cache Storage explain why offline saving is unavailable in both English and German');
    await checkOfflineRecovery(context.browser()!, origin);
    checks.push('Offline setup retries after a failed shell, a second tab preserves a live download, and cancellation removes the incomplete cache');
    await checkInterruptedBrowser(origin, executablePath);
    checks.push('A killed Chrome process leaves a partial edition that is removed after restart; an injected registry quota error preserves a saved edition and a subsequent attempt succeeds');
    if (process.env.BROWSER_ALTERNATE_ORIGIN) {
      // The transition test creates its own switchable gateway. Give it both
      // previews directly so shell installation takes the same path either way.
      transitionReleases = await checkReleaseTransitions(context.browser()!, previewOrigin, process.env.BROWSER_ALTERNATE_ORIGIN);
      checks.push('Distinct production bundles exercise upgrade, rollback, targeted refresh, offline reading and retirement of unused shells on the same origin');
    }
  }
  let tab = await context.newPage(); observe(tab);
  if (paths.target === 'all' || game === '6') {
    const concepts = origin + '/civilization/6/gathering-storm/en-US/concepts/';
    await tab.goto(concepts + 'consumeable-resources/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.getByRole('heading', { name: 'Consumable Resources', exact: true, level: 1 }).count(), 1);
    assert.equal(await tab.getByRole('heading', { name: 'Consumable Resources', exact: true, level: 2 }).count(), 0);
    assert.match(await tab.locator('.article-body').innerText(), /Strategic Resources are now extracted/);
    assert.equal(await tab.locator('.article-body .text-list li').count(), 7);
    await tab.goto(concepts);
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.getByRole('heading', { name: 'Concepts', exact: true, level: 1 }).count(), 1);
    assert.equal(await tab.locator('.chapter-grid h2').filter({ hasText: /^Concepts$/ }).count(), 0);
    assert.ok(await tab.locator('.chapter-grid li a.chapter-card').count() > 0);
    assert.match(await tab.locator('.chapter-intro').innerText(), /Welcome to the Civilopedia/);
    assert.ok(await tab.locator('.chapter-card-summary').count() > 0);
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/districts/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.deepEqual(await tab.locator('.chapter-cards > li').first().evaluate(li => {
      const card = li.querySelector('.chapter-card')!;
      const portrait = card.querySelector('.chapter-card-portrait')!;
      const image = card.querySelector('.chapter-card-image')!;
      return {
        contentVisibility: getComputedStyle(li).contentVisibility,
        overflow: getComputedStyle(li).overflow,
        portraitBg: getComputedStyle(portrait).backgroundImage,
        imageFilter: getComputedStyle(image).filter,
      };
    }), { contentVisibility: 'visible', overflow: 'visible', portraitBg: 'none', imageFilter: 'none' });
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/religions/belief-dance-of-the-aurora/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.match(await tab.locator('#article-results .entry-group a[aria-current="page"] .breadcrumb-icon').evaluate(el => getComputedStyle(el).filter), /drop-shadow/);
    assert.match(await tab.locator('.adjacent-entries a[rel="prev"] .breadcrumb-icon').evaluate(el => getComputedStyle(el).filter), /drop-shadow/);
    assert.match(await tab.locator('.adjacent-entries a[rel="next"] .breadcrumb-icon').evaluate(el => getComputedStyle(el).filter), /drop-shadow/);
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/buildings/building-cathedral/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.match(await tab.locator('.fact-row:has(> a[href*="/religions/"]) > .inline-icon').evaluate(el => getComputedStyle(el).filter), /drop-shadow/);
    assert.equal(await tab.locator('.fact-row:has(> a[href*="/districts/"]) > .inline-icon').evaluate(el => getComputedStyle(el).filter), 'none');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/religions/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.match(await tab.locator('.chapter-card[data-portrait] .chapter-card-image').first().evaluate(el => getComputedStyle(el).filter), /drop-shadow/);
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/units/unit-warrior/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.locator('#article-results .entry-group a[aria-current="page"] .breadcrumb-icon').evaluate(el => getComputedStyle(el).filter), 'none');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/greatpeople/great-person-individual-francis-drake/');
    const abilities = tab.locator('.article-body section').filter({ has: tab.getByRole('heading', { name: 'Unique Ability', exact: true, level: 2 }) });
    assert.equal(await abilities.count(), 1);
    assert.equal(await abilities.locator('h2').count(), 1);
    assert.equal(await abilities.locator('p').count(), 2);
    checks.push('VI article and chapter titles appear once, and consecutive abilities share a heading');
  }
  if (paths.target === 'all' || game === '5') {
    await tab.goto(origin + '/civilization/5/brave-new-world/fr-FR/buildings/building-market/');
    const gold = tab.locator('.facts section').filter({ has: tab.getByRole('heading', { name: 'Or :', exact: true, level: 2 }) });
    assert.equal(await gold.count(), 1);
    assert.equal(await gold.locator('h2').count(), 1);
    assert.equal(await gold.locator('.fact-row').count(), 2);
    checks.push('V localized fact rows with matching labels share a heading');
  }
  await checkLocalizedInterfaces(tab);
  const portraitSizes = new Map<number, { artWidth: number; frameWidth: number; frameHeight: number; glow: string }[]>();
  const navigationRows: number[][] = [];
  const rowGeometry = (link: Locator) => link.evaluate(element => {
    const row = element.parentElement!.getBoundingClientRect();
    const icon = element.querySelector('.breadcrumb-icon')!.getBoundingClientRect();
    const label = element.querySelector('.entry-label-text, :scope > span:not(.entry-label)')!.getBoundingClientRect();
    return [row.height, icon.left + icon.width / 2 - row.left, label.left - row.left];
  });
  for (const [portraitGame, path] of [
    ['5', 'brave-new-world/en-US/units/unit-warrior'],
    ['6', 'gathering-storm/en-US/units/unit-warrior'],
    ['7', 'antiquity/en-US/units/unit-warrior'],
  ]) {
    if (paths.target !== 'all' && paths.target !== portraitGame) continue;
    await tab.goto(`${origin}/civilization/${portraitGame}/${path}/`);
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.setViewportSize({ width: 1440, height: 1000 });
    const initial: Page = await tab.locator('#page-data').evaluate(node => JSON.parse(node.textContent!));
    const article = initial.article!;
    const portrait = initial.catalog!.sections.find(section => section.id === initial.route!.section)!
      .items.find(item => item.path === article.path)!.portrait;
    assert.ok(portrait && article.portrait);
    if (portraitGame !== '7') {
      assert.notEqual(portrait.src, article.portrait.src, 'Navigation uses a separate thumbnail sheet');
      assert.ok(portrait.cell && portrait.cell < article.portrait.cell!);
      assert.equal(await tab.locator('.article-portrait image').getAttribute('href'), article.portrait.src);
    } else {
      assert.deepEqual(portrait, article.portrait, 'VII Units reuse native artwork in navigation');
      assert.equal(await tab.locator('.article-portrait img').getAttribute('src'), portrait.src);
    }
    const browse = tab.locator('#article-results a[aria-current="page"]');
    await checkEntryIcon(browse, portrait);
    await tab.locator('#search').fill('Warrior');
    await checkEntryIcon(tab.locator('#article-results.searching[aria-busy="false"] a[aria-current="page"]'), portrait);
    await tab.locator('#search').fill('');
    const railRow = await rowGeometry(browse);
    await tab.locator('.breadcrumb-entry').click();
    const selectedEntry = tab.locator('.entry-picker a[aria-current="page"]');
    await checkEntryIcon(selectedEntry, portrait);
    const entryRow = await rowGeometry(selectedEntry);
    await tab.keyboard.press('Escape');
    await tab.locator('#breadcrumb-chapter').click();
    const chapterRow = await rowGeometry(tab.locator('.chapter-picker a[aria-current="location"]'));
    navigationRows.push([...railRow, ...entryRow, ...chapterRow]);
    await tab.keyboard.press('Escape');
    for (const width of [320, 390, 679, 700, 744, 960, 1032, 1100, 1199, 1200, 1440]) {
      await tab.setViewportSize({ width, height: 1000 });
      const sizes = await tab.locator('.article-portrait').evaluate(figure => {
        const portrait = figure.querySelector('.portrait')!;
        const frame = figure.getBoundingClientRect(), art = portrait.getBoundingClientRect();
        const image = portrait.querySelector('image') ?? portrait;
        const { backgroundPosition, backgroundSize, marginBlockEnd } = getComputedStyle(figure);
        return { artWidth: art.width, artHeight: art.height, frameWidth: frame.width, frameHeight: frame.height,
          glow: backgroundSize, glowPosition: backgroundPosition, marginBlockEnd,
          centered: Math.abs(art.x + art.width / 2 - frame.x - frame.width / 2) < 1 &&
            Math.abs(art.y + art.height / 2 - frame.y - frame.height / 2) < 1,
          artTop: art.top,
          scale: getComputedStyle(image).scale, transform: getComputedStyle(image).transform };
      });
      assert.ok(sizes.centered, 'The artwork is centered on both axes inside the portrait slot');
      assert.equal(sizes.glowPosition, '50% 50%', 'The glow shares the artwork center');
      assert.equal(sizes.marginBlockEnd, '0px', 'The portrait itself has no bottom margin');
      if (width <= 850) {
        assert.ok(Math.abs(sizes.frameWidth - sizes.artWidth) < 1 && Math.abs(sizes.frameHeight - sizes.artHeight) < 1,
          'The compact frame fits the artwork');
      }
      assert.ok(Math.abs(sizes.artWidth - sizes.artHeight) < 1, 'Portraits preserve the square source cell');
      assert.equal(sizes.scale, 'none', 'Enlarge the sprite viewport instead of cropping a scaled sprite sheet');
      assert.equal(sizes.transform, 'none');
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const body = (await tab.locator('.article-body').boundingBox())!;
      const facts = (await tab.locator('.article-reference').boundingBox())!;
      const history = (await tab.locator('.article-history').boundingBox())!;
      if (width <= 679) {
        const title = (await tab.locator('#article-title').boundingBox())!;
        const stage = (await tab.locator('.article-portrait').boundingBox())!;
        assert.ok(title.x + title.width <= stage.x && stage.width <= 96, 'The compact portrait sits alongside the title');
        assert.ok(stage.y + stage.height <= body.y && body.y + body.height <= facts.y &&
          facts.y + facts.height <= history.y,
          'Stacked articles show the description and full reference before history');
        assert.equal(await tab.locator('.article-layout > :last-child').getAttribute('class'), 'article-copy article-history',
          'History ends the article in source order');
      } else {
        const sidebar = (await tab.locator('.article-sidebar').boundingBox())!;
        const stage = (await tab.locator('.article-sidebar > .article-portrait').boundingBox())!;
        const gap = await tab.locator('.article-sidebar').evaluate(element => parseFloat(getComputedStyle(element).rowGap));
        assert.ok(Math.abs(stage.x + stage.width / 2 - sidebar.x - sidebar.width / 2) < 1, 'The portrait is centered in the sidebar');
        assert.ok(Math.abs(facts.y - stage.y - stage.height - gap) < 1, 'The reference follows the portrait slot');
        if (width > 850) {
          assert.ok(Math.abs(gap - stage.height * 0.1) < 1, 'The desktop sidebar uses portrait gap spacing');
          const layers = await tab.locator('.article-sidebar').evaluate(element => {
            const portrait = element.querySelector('.article-portrait')!;
            const reference = element.querySelector('.article-reference')!;
            return {
              portrait: Number(getComputedStyle(portrait).zIndex) || 0,
              reference: Number(getComputedStyle(reference).zIndex) || 0,
              pointerEvents: getComputedStyle(portrait.querySelector('.portrait')!).pointerEvents,
            };
          });
          assert.ok(layers.portrait > layers.reference, 'The artwork paints above the reference');
          assert.equal(layers.pointerEvents, 'none', 'Overhanging artwork lets pointer events reach the reference');
          const breadcrumb = (await tab.locator('.breadcrumb').boundingBox())!;
          const chapters = (await tab.locator('.chapter-nav').boundingBox())!;
          assert.ok(Math.abs(sidebar.y - breadcrumb.y) < 1 && Math.abs(stage.y - breadcrumb.y - gap) < 1 && breadcrumb.x + breadcrumb.width <= sidebar.x,
            'The breadcrumb and portrait sidebar start in the same row in separate columns');
          assert.ok(sizes.artTop >= chapters.y + chapters.height, 'The portrait stays below the chapter controls');
        }
        assert.ok(body.x < facts.x && history.x === body.x && history.y >= body.y + body.height,
          'The full facts panel sits beside the prose on wider screens');
      }
      const rail = tab.locator('.workspace > .rail');
      const search = tab.locator('.breadcrumb-search');
      await rail.waitFor({ state: width < 1200 ? 'detached' : 'visible' });
      await search.waitFor({ state: width < 1200 ? 'visible' : 'hidden' });
      if (width === 1032) {
        await search.press('Enter');
        await tab.locator('#mobile-navigation[open] #mobile-search').waitFor();
        await tab.keyboard.press('Escape');
        await tab.locator('#mobile-navigation').waitFor({ state: 'hidden' });
      }
      portraitSizes.set(width, [...(portraitSizes.get(width) ?? []), sizes]);
    }
  }
  if (paths.target === 'all') for (const [width, rows] of portraitSizes) {
    const [v, vi, vii] = rows;
    assert.ok(Math.abs(v.artWidth / vi.artWidth - 1.4) < .01 && Math.abs(vi.artWidth - vii.artWidth) < 1);
    assert.ok(rows.every(row => row.glow === v.glow) && parseFloat(v.glow) > 0, 'All games share the same glow size at a given width');
    if (width > 850) {
      assert.ok(rows.every(row => Math.abs(row.frameWidth - v.frameWidth) < 1 &&
        Math.abs(row.frameHeight - v.frameHeight) < 1 &&
        Math.abs(row.frameWidth - row.frameHeight) < 1 &&
        Math.abs(row.frameWidth - parseFloat(row.glow)) < 1),
        'Desktop portraits share a square base-sized frame across games');
    }
  }
  if (paths.target === 'all') {
    for (const geometry of navigationRows.slice(1)) {
      assert.ok(geometry.every((value, index) => Math.abs(value - navigationRows[0][index]) < 1),
        'Single-line rail and trail rows match in height, icon center, and label inset across games');
    }
    checks.push('Civ V rail and trail rows match other games in height, icon center, and label inset');
  }
  checks.push('Tablet portrait widths use two columns with Browse, and the rail returns at 1200 CSS px');
  checks.push('Artwork and glow center within shared desktop portrait frames, above the reference and clear of navigation controls');
  await tab.setViewportSize({ width: 320, height: 780 });
  for (const [articleGame, profile] of [['5', 'brave-new-world'], ['6', 'gathering-storm'], ['7', 'antiquity']]) {
    if (paths.target !== 'all' && paths.target !== articleGame) continue;
    const entry = articleGame === '5' ? 'concept-cities' : 'intro';
    await tab.goto(`${origin}/civilization/${articleGame}/${profile}/en-US/concepts/${entry}/`);
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.locator('.article-history, .article-portrait').count(), 0, 'Text-only entries render no empty history or portrait');
    await tab.locator('.breadcrumb-entry').click();
    await checkEntryIcon(tab.locator('#mobile-article-results a[aria-current="page"]'));
    await tab.keyboard.press('Escape');
    assert.ok(await tab.locator('article section').first().isVisible());
  }
  await tab.setViewportSize({ width: 1440, height: 1000 });
  checks.push('Phone article order is title with compact portrait, description, full reference, and history across V, VI and VII');
  if (paths.target === 'all' || game === '7') {
    await tab.goto(origin + '/civilization/7/antiquity/en-US/concepts/intro/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    for (const width of [390, 1440]) {
      for (const height of [1200, 400]) {
        await tab.setViewportSize({ width, height });
        await tab.evaluate(() => window.scrollTo(0, 0));
        const article = (await tab.locator('.article-layout').boundingBox())!;
        const entries = (await tab.locator('.adjacent-entries').boundingBox())!;
        const footer = (await tab.locator('.page-footer').boundingBox())!;
        assert.equal(footer.y - entries.y - entries.height, 24, 'The footer follows the entry links with a 24px gap');
        const articleGap = entries.y - article.y - article.height;
        if (height === 1200) {
          assert.ok(Math.abs(footer.y + footer.height - height) < 1, 'The short article footer reaches the viewport bottom');
          assert.ok(articleGap > 24, 'The entry links move down with the footer when the article is short');
        } else {
          assert.ok(footer.y + footer.height > height, 'The footer follows long articles below the fold');
          assert.equal(articleGap, 24, 'Entry links follow long articles with a 24px gap');
        }
      }
    }
    checks.push('Entry links and the footer reach the viewport bottom for short articles and follow content on long articles');
  }
  await tab.goto(origin); await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.evaluate(() => JSON.parse(document.getElementById('page-data')!.textContent!).library.version), library.version, 'Preview must serve the selected candidate');
  assert.equal(await tab.locator('.game-card').count(), paths.target === 'all' ? 3 : 1);
  for (const [height, gap] of [[700, 24], [1000, 60], [1400, 80]]) {
    await tab.setViewportSize({ width: 1440, height });
    const masthead = (await tab.locator('.masthead').boundingBox())!;
    const grid = (await tab.locator('.game-grid').boundingBox())!;
    assert.equal(grid.y - masthead.y - masthead.height, gap, 'The desktop library gap grows with viewport height within its bounds');
  }
  await tab.setViewportSize({ width: 1440, height: 1000 });
  assert.equal(await tab.locator('.edition-stats:visible').count(), library.games.reduce((count, game) => count + game.profiles.length, 0));
  const landscape = () => tab.locator('.landing, .workspace').evaluate(page => {
    const style = getComputedStyle(page, '::before');
    return { image: style.backgroundImage, position: style.backgroundPosition, size: style.backgroundSize,
      width: style.width, bottom: style.bottom, right: style.right, mask: style.maskImage, opacity: style.opacity };
  });
  const homeLandscape = await landscape();
  const imageUrl = /url\("([^"]+)"\)/.exec(homeLandscape.image)?.[1];
  assert.ok(imageUrl);
  assert.ok((await tab.request.get(imageUrl)).ok());
  const desktopHeader = () => tab.locator('.masthead').evaluate(header => {
    const title = header.querySelector('.brand')!.getBoundingClientRect();
    const select = header.querySelector<HTMLSelectElement>('select.language-select')!;
    const control = select.getBoundingClientRect();
    const style = getComputedStyle(select);
    return { title: [title.x, title.y], language: [control.right, control.y, control.height, style.font, style.borderRadius],
      labelWidth: select.labels![0].getBoundingClientRect().width };
  });
  const homeHeader = await desktopHeader();
  assert.equal(homeHeader.labelWidth, 1, 'The desktop language label is visually hidden');
  await tab.goto(origin + warrior);
  await tab.locator('[data-hydrated="true"]').waitFor();
  assert.deepEqual(await desktopHeader(), homeHeader, 'The desktop title and language control align across Home and articles');
  assert.deepEqual(await landscape(), homeLandscape, 'Home and article pages share the landscape settings');
  await tab.goto(origin);
  await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.locator('.downloads').isVisible(), false);
  await tab.getByRole('button', { name: 'Settings', exact: true }).click();
  assert.equal(await tab.getByRole('dialog', { name: 'Settings', exact: true }).isVisible(), true);
  assert.equal(await tab.getByText('Open an encyclopedia edition to download it for offline reading.').isVisible(), true);
  await tab.getByRole('button', { name: 'Close', exact: true }).click();
  assert.equal(await tab.locator('.downloads').isVisible(), false);
  assert.equal(await tab.getByRole('button', { name: 'Settings', exact: true }).evaluate(element => element === document.activeElement), true);
  checks.push('Settings contains offline downloads, opens from home, and restores focus when closed');
  await tab.setViewportSize({ width: 390, height: 1000 });
  assert.ok(await tab.locator('.page-footer').evaluate(footer => Math.abs(footer.getBoundingClientRect().bottom - innerHeight) < 1));
  await tab.setViewportSize({ width: 320, height: 568 });
  async function checkHomeFits() {
    const elements = tab.locator('.game-card, .edition-row a');
    assert.equal(await elements.count(), library.games.reduce((count, game) => count + 1 + game.profiles.length, 0));
    assert.ok(await elements.evaluateAll(nodes => nodes.every(node => {
      const { top, bottom, left, right, height } = node.getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth && (node.tagName !== 'A' || height >= 34);
    })), 'All game and edition links fit on the short phone screen');
  }
  const homeLanguage = tab.locator('#home-language');
  assert.ok(await homeLanguage.isVisible());
  assert.ok(await homeLanguage.evaluate(select => {
    const box = select.getBoundingClientRect();
    const gap = document.querySelector('.game-grid')!.getBoundingClientRect().top - box.bottom;
    const style = getComputedStyle(select);
    return gap >= 8 && gap <= 20 && style.borderRadius === '999px' && style.backgroundImage !== 'none';
  }));
  assert.equal(await tab.locator('.edition-stats:visible').count(), library.games.reduce((count, game) => count + game.profiles.length, 0));
  assert.equal(await tab.locator('.game-card button, .edition-row a:not([data-home-edition])').count(), 0);
  const englishLanguageLabel = await tab.locator('label[for="home-language"]').textContent();
  for (const locale of await homeLanguage.locator('option').evaluateAll(options => options.map(option => (option as HTMLOptionElement).value))) {
    await homeLanguage.selectOption(locale);
    await tab.waitForFunction(locale => document.documentElement.lang === locale, locale);
    await checkHomeFits();
  }
  await homeLanguage.selectOption('fr-FR');
  await tab.waitForURL(origin + '/fr-FR/');
  assert.equal(await tab.locator('html').getAttribute('lang'), 'fr-FR');
  assert.notEqual(await tab.locator('label[for="home-language"]').textContent(), englishLanguageLabel);
  assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await tab.reload();
  await tab.waitForFunction(() => document.documentElement.lang === 'fr-FR');
  assert.equal(await tab.locator('#home-language').inputValue(), 'fr-FR');
  await checkHomeFits();
  const frenchGame = library.games[0], frenchEdition = frenchGame.profiles[0];
  const frenchBase = `/civilization/${frenchGame.id}/${frenchEdition.id}/fr-FR/`;
  const editionLink = tab.locator(`.edition-row a[href^="${frenchBase}"]`);
  const articleURL = origin + firstEditionPath(frenchGame.id, frenchEdition.id, 'fr-FR');
  const visitKey = `civilopedia:last-visited:${frenchGame.id}/${frenchEdition.id}/fr-FR`;
  await tab.evaluate(key => localStorage.removeItem(key), visitKey);
  await tab.reload();
  await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.waitForFunction(() => document.documentElement.lang === 'fr-FR');
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await editionLink.count(), 1);
  assert.equal(await editionLink.getAttribute('href'), new URL(articleURL).pathname);
  await editionLink.press('Enter');
  await tab.waitForURL(articleURL);
  for (const width of [320, 1440]) {
    await tab.setViewportSize({ width, height: 844 });
    // Start keyboard interaction after history restoration and responsive layout settle.
    await tab.reload();
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('#breadcrumb-chapter').scrollIntoViewIfNeeded();
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const picker = tab.locator(width === 320 ? '.mobile-picker' : '.chapter-picker');
    await tab.locator('#breadcrumb-chapter').press('Enter');
    const links = picker.getByRole('link');
    await links.first().waitFor();
    assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))),
      await tab.locator('.chapter-nav a').evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))));
    await tab.keyboard.press('Escape');
  }
  const nextFrenchEntry = tab.locator('.adjacent-entries a[rel="next"]');
  const lastURL = origin + await nextFrenchEntry.getAttribute('href');
  await nextFrenchEntry.click();
  await tab.waitForURL(lastURL);
  const lastArticleTitle = (await tab.locator('#article-title').innerText()).trim();
  await tab.locator('.brand-seal').click();
  await tab.waitForURL(origin + '/fr-FR/');
  assert.equal(await tab.locator('#home-language').inputValue(), 'fr-FR');
  assert.equal(await editionLink.getAttribute('href'), new URL(lastURL).pathname);
  assert.equal(await tab.locator('.edition-row a[data-last-visited]').count(), 1);
  assert.equal(await editionLink.getAttribute('data-last-visited'), '');
  const resumeLabel = editionLink.locator('.edition-stats.edition-resume');
  assert.ok((await resumeLabel.textContent())?.includes(lastArticleTitle));
  await tab.setViewportSize({ width: 320, height: 568 });
  await checkHomeFits();
  await tab.setViewportSize({ width: 1440, height: 844 });
  await tab.reload();
  await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.locator('.edition-row a[data-last-visited]').count(), 1);
  assert.ok((await resumeLabel.textContent())?.includes(lastArticleTitle));
  await editionLink.click();
  await tab.waitForURL(lastURL);
  await tab.locator('.brand-seal').click();
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.evaluate(([key, path]) => localStorage.setItem(key, path), [visitKey, frenchBase + 'removed-chapter/removed-entry/']);
  await tab.reload();
  await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.locator('.edition-row a[data-last-visited]').count(), 0);
  await editionLink.click();
  await tab.waitForURL(articleURL);
  await tab.locator('.brand-seal').click();
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.goto(origin + '/?lang=fr-FR');
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.locator('#home-language').selectOption('en-US');
  await tab.waitForURL(origin + '/');
  assert.equal(await tab.locator('.edition-row a[data-last-visited]').count(), 0);
  assert.equal(await tab.locator('label[for="home-language"]').textContent(), englishLanguageLabel);
  await tab.setViewportSize({ width: 1440, height: 1000 });
  checks.push('Localized home links open the first entry, resume the last page after reload, and recover from removed entries');
  checks.push('Desktop Home and article headers align; mobile Home shows edition counts, a compact language selector and a bottom-aligned footer');
  checks.push('Desktop Home shows edition statistics and loads the landscape backdrop');
  checks.push('All game headings and edition links fit in a 320×568 viewport in every homepage language');

  const webManifest = await (await tab.request.get(origin + '/manifest.webmanifest')).json();
  assert.equal(webManifest.id, '/');
  assert.equal(webManifest.scope, '/');
  assert.equal(webManifest.start_url, pwaStartHref);
  assert.deepEqual(webManifest.launch_handler, { client_mode: ['focus-existing', 'auto'] });
  assert.equal(webManifest.lang, 'en-US');
  assert.equal(webManifest.name, 'Civilopedia');
  assert.equal(webManifest.name_localized['fr-FR'], 'Civilopédia');
  assert.equal(webManifest.short_name_localized['zh-Hans-CN'], '文明百科');
  assert.match(webManifest.description_localized['fr-FR'], /en ligne ou hors ligne/);
  assert.deepEqual(webManifest.shortcuts.map(({ url }: { url: string }) => url),
    library.games.map(game => pwaShortcutHref(game.id)));
  for (const [index, game] of library.games.entries()) {
    const shortcut = webManifest.shortcuts[index];
    assert.equal(shortcut.name, 'Open ' + game.name);
    assert.equal(shortcut.name_localized['fr-FR'], 'Ouvrir ' + game.name);
    assert.equal(shortcut.name_localized['zh-Hans-CN'], '打开' + game.names?.['zh-Hans-CN']);
  }
  const settled = async () => {
    await tab.locator('[data-hydrated="true"] [aria-busy="false"] .game-card').first().waitFor();
    await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  await tab.evaluate(() => ['civilopedia:last-page', 'civilopedia:last-article'].forEach(key => localStorage.removeItem(key)));
  await tab.goto(origin + webManifest.start_url);
  await tab.waitForURL(origin + '/');
  assert.equal(await tab.evaluate(() => document.documentElement.hasAttribute('data-pwa-launch')), false);
  assert.equal(await tab.locator('.game-card').count(), library.games.length);
  await tab.goto(lastURL);
  await tab.locator('[data-hydrated="true"]').waitFor();
  let releaseResume!: () => void;
  const resumeGate = new Promise<void>(resolve => { releaseResume = resolve; });
  const resumeCatalog = `/content/${library.version}/${frenchGame.id}/${frenchEdition.id}/fr-FR/catalog.json`;
  // The active service worker can issue this fetch outside the page's route handlers.
  gateway.state.intercept = async path => { if (path === resumeCatalog) await resumeGate; };
  try {
    await Promise.all([
      tab.waitForRequest(origin + resumeCatalog),
      tab.goto(origin + webManifest.start_url, { waitUntil: 'domcontentloaded' }),
    ]);
    assert.equal(await tab.evaluate(() => document.documentElement.hasAttribute('data-pwa-launch')), true, 'PWA launch guard hides Home before hydration');
    assert.equal(await tab.locator('.game-grid').isVisible(), false, 'Home grid stays hidden during PWA article resume');
  } finally {
    releaseResume();
    gateway.state.intercept = undefined;
  }
  await tab.waitForURL(lastURL);
  await tab.locator('.article-body').waitFor();
  await tab.waitForFunction(() => !document.documentElement.hasAttribute('data-pwa-launch'));
  assert.equal(await tab.locator('.article-body').isVisible(), true);
  assert.equal(await tab.locator('html').getAttribute('lang'), 'fr-FR');
  await tab.locator('.brand-seal').click();
  await tab.waitForURL(origin + '/');
  await tab.locator('#home-language').selectOption('fr-FR');
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.goto(origin + webManifest.start_url);
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.locator('[aria-busy="false"] .game-card').first().waitFor();
  assert.equal(await tab.locator('#home-language').inputValue(), 'fr-FR');
  await tab.locator('#home-language').selectOption('en-US');
  await tab.waitForURL(origin + '/');
  await tab.goto(origin + webManifest.start_url);
  await settled();
  assert.equal(tab.url(), origin + '/');
  assert.equal(await tab.locator('html').getAttribute('lang'), 'en-US');
  await tab.locator('#home-language').selectOption('fr-FR');
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.evaluate(path => localStorage.setItem('civilopedia:last-page', path), frenchBase + 'removed-chapter/removed-entry/');
  await tab.goto(origin + webManifest.start_url);
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.locator('[aria-busy="false"] .game-card').first().waitFor();
  await tab.waitForFunction(() => !document.documentElement.hasAttribute('data-pwa-launch'));
  assert.equal(await tab.locator('.game-grid').isVisible(), true);
  assert.equal(await tab.locator('main [role="alert"]').count(), 0);
  for (const [index, { url }] of webManifest.shortcuts.entries()) {
    const game = library.games[index], edition = game.profiles[0];
    const language = edition.locales.some(locale => locale.id === 'fr-FR') ? 'fr-FR' : 'en-US';
    assert.ok((await tab.goto(origin + url))?.ok());
    await tab.waitForURL(target => target.pathname.startsWith(`/civilization/${game.id}/${edition.id}/${language}/`));
    await tab.locator('.article-body').waitFor();
    if (game.id === frenchGame.id && edition.id === frenchEdition.id) assert.equal(tab.url(), lastURL);
  }
  checks.push('The app launch URL opens Home on first launch, resumes the last article or Home language, and falls back to localized Home for removed entries. Game shortcuts open the remembered language and resume the edition.');
  await checkLanguageNavigation(context.browser()!, origin, library);
  checks.push('Browser language, manual choice, localized links, history, and per-game PWA destinations stay consistent');

  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.locator('h1').innerText(), 'Warrior');
  assert.equal(await tab.locator('.header-selectors select').count(), 2);
  assert.equal(await tab.locator('#game').inputValue(), game);
  assert.equal(await tab.locator('#edition').inputValue(), profiles[0]);
  await tab.locator('#edition').selectOption(profiles[1]);
  await tab.waitForURL(new RegExp(`/civilization/${game}/${profiles[1]}/en-US/`));
  assert.equal(await tab.locator('#edition').inputValue(), profiles[1]);
  await tab.goBack(); await tab.waitForURL(new RegExp(`/civilization/${game}/${profiles[0]}/en-US/units/unit-warrior/$`));
  await tab.waitForFunction(profile => document.querySelector<HTMLSelectElement>('#edition')?.value === profile, profiles[0]);
  assert.equal(await tab.locator('#edition').inputValue(), profiles[0]);
  if (paths.target === 'all') {
    const nextArticle = '/civilization/6/standard/fr-FR/units/unit-warrior/';
    await tab.evaluate(path => {
      localStorage.setItem('civilopedia:last-profile:6', 'standard');
      localStorage.setItem('civilopedia:last-visited:6/standard/fr-FR', path);
    }, nextArticle);
    await tab.locator('#game').selectOption('6');
    await tab.waitForURL(origin + nextArticle);
    assert.equal(await tab.locator('#edition').inputValue(), 'standard');
    await tab.goBack(); await tab.waitForURL(new RegExp(`/civilization/${game}/${profiles[0]}/en-US/units/unit-warrior/$`));
    await tab.waitForFunction(([game, profile]) => document.querySelector<HTMLSelectElement>('#game')?.value === game && document.querySelector<HTMLSelectElement>('#edition')?.value === profile, [game, profiles[0]]);
    assert.equal(await tab.locator('#game').inputValue(), game);
    assert.equal(await tab.locator('#edition').inputValue(), profiles[0]);
  }
  checks.push('Header game and edition dropdowns navigate and stay synchronized with browser history');
  await checkChapterOrder(tab, game);
  await checkChapterScroll(tab);
  await checkChapterResume();
  await checkBreadcrumbNavigation(tab);
  if (paths.target === 'all' || game === '6') await checkMobileBreadcrumb(tab);
  if (paths.target === 'all' || game === '7') {
    for (const age of ['antiquity', 'exploration', 'modern']) {
      await tab.goto(origin + `/civilization/7/${age}/en-US/concepts/intro/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const intro = tab.locator('.article-list a[href$="/concepts/intro/"]');
      assert.equal(await intro.isVisible(), true);
      assert.equal(await intro.evaluate(element => element.closest('.entry-group') === null), true, 'Getting Started is outside General Concepts');
      const spacing = await intro.evaluate(element => {
        const list = element.closest('.article-list')!;
        const summary = list.querySelector('.entry-group > summary')!;
        const firstChild = list.querySelector('.entry-group a')!;
        const a = element.getBoundingClientRect(), b = summary.getBoundingClientRect(), c = firstChild.getBoundingClientRect();
        return { introToGroup: Math.round(b.top - a.bottom), groupToItem: Math.round(c.top - b.bottom), sameHeight: Math.round(a.height) === Math.round(b.height) };
      });
      assert.deepEqual(spacing, { introToGroup: 0, groupToItem: 0, sameHeight: true }, 'Standalone intro, group headers and entries share consistent vertical spacing');
      const links = await tab.locator('.article-list a').evaluateAll(elements => elements.slice(0, 5).map(element => new URL((element as HTMLAnchorElement).href).pathname.split('/').at(-2)));
      assert.deepEqual(links, ['intro', 'ages-1', 'attribute-1', 'projects', 'tiles-1'], 'VII rail uses native page sort indices');
      assert.equal(await tab.locator('.chapter-nav a[href*="/religion/"]').count(), age === 'modern' ? 0 : 1);
    }
    await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
    checks.push('VII rail preserves native item order, keeps Getting Started standalone, and hides empty Modern religion');
  }
  if (game === '7') {
    const art = JSON.parse(readFileSync('data/civ7/profiles/antiquity/artwork.json', 'utf8'));
    const inlineSrc = '/media/7/' + art.icons.YIELD_GOLD.small.src.slice('images/'.length);
    assert.ok(await tab.locator(`.facts svg.inline-icon image[href="${inlineSrc}"]`).count() >= 2, 'VII cost and maintenance use native yield icons');
    const exploration = `${origin}/civilization/7/exploration/en-US/`;
    for (const chapter of ['buildings', 'wonders', 'improvements']) {
      const { path, portrait } = catalog.sections.find(section => section.id === chapter)!.items.find(item => item.portrait)!;
      assert.ok(portrait && portrait.cell === 64);
      await tab.goto(exploration + chapter + '/');
      await tab.locator('[data-hydrated="true"]').waitFor();
      const card = tab.locator(`.chapter-card[href$="/${path}/"]`);
      assert.equal(await card.locator('.chapter-card-image').getAttribute('viewBox'), `${portrait.x} ${portrait.y} 64 64`);
      assert.equal(await card.locator('.chapter-card-image image').getAttribute('href'), portrait.src);
      await card.click();
      await tab.waitForURL(exploration + path + '/');
      await checkEntryIcon(tab.locator('#article-results a[aria-current="page"]'), portrait);
      const detail = tab.locator('.article-portrait img');
      assert.notEqual(await detail.getAttribute('src'), portrait.src);
      assert.ok(await detail.evaluate(async (image: HTMLImageElement) => { await image.decode(); return image.naturalWidth >= 256; }));
    }
    checks.push('VII Buildings, Wonders and Improvements share 64px thumbnails across cards and sidebar while articles decode full-size portraits');
    await tab.goto(origin + '/civilization/7/antiquity/en-US/buildings/building-ancient-bridge/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const gold = tab.locator('.article-copy svg.inline-icon').first();
    assert.equal(await gold.locator('image').getAttribute('href'), inlineSrc);
    assert.equal(await tab.locator('article .missing-icon').count(), 0, 'Gold must render from game artwork');
    assert.equal(await tab.locator('.facts svg.inline-icon').first().evaluate(element => getComputedStyle(element).filter), 'none', 'Preserve native VII icon colors');
    const sprite = (await gold.locator('image').getAttribute('href'))!;
    assert.ok((await tab.request.get(origin + sprite)).ok());
    await tab.screenshot({ path: `${paths.reports}/civ7-native-inline-icons.png` });
    checks.push('VII inline gold and sidebar yields use native game sprites with original colors');
    for (const age of ['antiquity', 'exploration', 'modern']) {
      await tab.goto(origin + `/civilization/7/${age}/en-US/improvements/improvement-hawelt/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const cost = tab.locator('.fact-row').filter({ hasText: 'Base Cost' });
      assert.equal(await cost.count(), 1);
      assert.equal((await cost.innerText()).replace(/\s+/g, ' ').trim(), 'Base Cost 40');
      assert.equal(await cost.evaluate(row => {
        const icon = row.querySelector('svg.inline-icon');
        return icon?.parentElement === row.firstElementChild &&
          icon.previousElementSibling?.textContent?.trim() === 'Base Cost' &&
          icon.nextElementSibling?.textContent?.trim() === '40';
      }), true, 'The production icon sits between Base Cost and 40 in one inline phrase');
    }
    checks.push('VII Hawelt cost places the native hammer between its label and amount in all three Ages');
    await tab.goto(origin + '/civilization/7/antiquity/en-US/leaders/leader-gilgamesh/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const trait = tab.locator('article section').first();
    assert.equal(await trait.locator(':scope > ul > li').count(), 3, 'Gilgamesh has three semantic trait items');
    assert.equal(await trait.locator('br').count(), 0, 'Source indentation must not create blank lines');
    assert.equal(await trait.locator('p ul').count(), 0, 'Lists must be siblings of paragraphs');
    assert.doesNotMatch(await trait.innerText(), /\[(?:\/?BLIST|\/?LIST|LI)\]/i);
    assert.match(await trait.locator('li').first().innerText(), /War Support/);
    assert.ok(await trait.locator('li .strong').count() >= 2, 'List content preserves emphasis');
    for (const width of [390, 1440]) {
      await tab.setViewportSize({ width, height: 1000 });
      assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      assert.equal(await trait.locator('li > p').first().evaluate(element => getComputedStyle(element).marginBlockStart), '0px');
      await tab.screenshot({ path: `${paths.reports}/gilgamesh-lists-${width}.png` });
    }
    checks.push('VII Gilgamesh renders three semantic list items without duplicate breaks on desktop and mobile');
    await tab.setViewportSize({ width: 390, height: 1000 });
    await tab.goto(origin + '/civilization/7/antiquity/en-US/leaders/leader-alexander/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const ability = (await tab.locator('.article-body > section:last-child > .text-list:last-child > li:last-child').boundingBox())!;
    const quote = (await tab.locator('.article-quote blockquote').boundingBox())!;
    assert.equal(await tab.locator('aside.facts').count(), 0, 'A quote-only article has no Facts landmark');
    const articleGap = await tab.locator('.article-layout').evaluate(element => parseFloat(getComputedStyle(element).rowGap));
    assert.equal(quote.y - ability.y - ability.height, articleGap, 'The last ability item and quote are separated by a single gap');
    await tab.setViewportSize({ width: 1440, height: 1000 });
    checks.push('VII Alexander uses a single gap above the quote on phones');
    await tab.goto(origin + '/civilization/7/antiquity/en-US/wonders/wonder-colosseum/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const attribution = tab.locator('.article-quote > blockquote + figcaption');
    assert.ok((await attribution.innerText()).trim(), 'Attribution is a caption following the quotation');
    await tab.goto(origin + '/civilization/7/antiquity/ko-KR/civilizations/civilization-great-britain/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.ok(await tab.locator('article li > ul > li').count() > 0, 'Localized VII nested lists retain their hierarchy');
    await tab.goto(origin + '/civilization/7/antiquity/en-US/units/unit-spearman/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.ok(await tab.locator('.facts a[href$="/units/unit-warrior/"]').count() >= 1, 'VII unit facts link to upgrade units');
    await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  }
  assert.equal(await tab.locator('#chapter').count(), 0);
  const searchBounds = await tab.locator('.rail-search').boundingBox();
  const listBounds = await tab.locator('.article-list').boundingBox();
  const railBounds = await tab.locator('.rail').boundingBox();
  assert.ok(searchBounds && listBounds && railBounds && searchBounds.y > railBounds.y && searchBounds.x > railBounds.x && searchBounds.x + searchBounds.width < railBounds.x + railBounds.width && searchBounds.y + searchBounds.height <= listBounds.y, 'Search is inside the rail frame above its scrolling results');
  const activeCatalog: Catalog = await tab.evaluate(async () => {
    const data = JSON.parse(document.getElementById('page-data')!.textContent!);
    const route = data.route;
    return (await fetch(`/content/${data.library.version}/${route.game}/${route.profile}/${route.locale}/catalog.json`)).json();
  });
  assert.equal(await tab.locator('.chapter-nav a[aria-current]').getAttribute('href'), warrior);
  const otherChapter = activeCatalog.sections.find(section => section.id !== 'units' && section.items.length)!;
  const crossChapter = otherChapter.items[0];
  // Hold result computations to verify input stays independent, then resolve
  // them out of order to catch stale answers overwriting the latest query.
  await tab.evaluate(() => {
    const pending: (() => void)[] = [];
    const original = Object.getOwnPropertyDescriptor(window, 'scheduler');
    Object.defineProperty(window, 'scheduler', { configurable: true, value: { yield: () => new Promise<void>(resolve => pending.push(resolve)) } });
    (window as any).searchTest = { pending, restore: () => {
      if (original) Object.defineProperty(window, 'scheduler', original);
      else delete (window as any).scheduler;
    } };
  });
  const initialLinks = await tab.locator('.article-list a').count();
  await tab.locator('#search').fill('Settler');
  await tab.waitForFunction(() => (window as any).searchTest.pending.length === 1);
  assert.equal(await tab.locator('#search').inputValue(), 'Settler');
  assert.equal(await tab.locator('#article-results').getAttribute('aria-busy'), 'true');
  assert.equal(await tab.locator('.article-list a').count(), initialLinks, 'Previous results stay visible while work is pending');
  await tab.locator('#search').press('Enter');
  assert.ok(tab.url().endsWith(warrior), 'Enter must wait for pending search rather than opening a stale chapter result');
  await tab.locator('#search').fill('Warrior');
  await tab.waitForFunction(() => (window as any).searchTest.pending.length === 2);
  assert.equal(await tab.locator('#search').inputValue(), 'Warrior', 'Further typing commits before search completes');
  await tab.evaluate(() => (window as any).searchTest.pending[1]());
  await tab.waitForFunction(() => document.querySelector('#article-results')?.getAttribute('aria-busy') === 'false');
  assert.ok((await tab.locator('.article-list a span').allTextContents()).every(name => name.toLowerCase().includes('warrior')));
  await tab.evaluate(() => (window as any).searchTest.pending[0]());
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.ok((await tab.locator('.article-list a span').allTextContents()).every(name => name.toLowerCase().includes('warrior')), 'Obsolete results must not replace the latest query');
  await tab.locator('#search').evaluate((element: HTMLInputElement) => {
    element.value = '勇'; element.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  });
  assert.equal(await tab.locator('#search').inputValue(), '勇');
  assert.equal(await tab.evaluate(() => (window as any).searchTest.pending.length), 2, 'IME composition does not search unfinished text');
  await tab.locator('#search').evaluate(element => element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })));
  await tab.waitForFunction(() => (window as any).searchTest.pending.length === 3);
  await tab.locator('#search').fill('');
  await tab.evaluate(() => (window as any).searchTest.pending[2]());
  await tab.waitForFunction(() => !document.querySelector('#article-results')?.classList.contains('searching'));
  assert.equal(await tab.locator('.article-list a').count(), initialLinks, 'Clearing supersedes pending work and restores the chapter');
  await tab.evaluate(() => Object.defineProperty(window, 'scheduler', { configurable: true, value: undefined }));
  await tab.locator('#search').fill('Settler');
  await tab.waitForFunction(() => document.querySelector('#article-results')?.getAttribute('aria-busy') === 'false');
  await tab.locator('.article-list a[href$="/units/unit-settler/"]').waitFor();
  await tab.evaluate(() => { (window as any).searchTest.restore(); delete (window as any).searchTest; });
  await tab.locator('#search').fill('');
  checks.push('Search keeps input responsive with pending results, rejects stale answers, respects IME composition and supports browsers without scheduler.yield');
  await tab.locator('#search').fill('a');
  await tab.waitForFunction(() => document.querySelector('#article-results')?.classList.contains('searching') && document.querySelector('#article-results')?.getAttribute('aria-busy') === 'false');
  const keyboardLinks = tab.locator('#article-results a:visible');
  assert.ok(await keyboardLinks.count() > 2);
  await tab.locator('#search').press('ArrowDown');
  assert.equal(await keyboardLinks.nth(0).evaluate(element => element === document.activeElement), true);
  await tab.keyboard.press('ArrowDown');
  assert.equal(await keyboardLinks.nth(1).evaluate(element => element === document.activeElement), true);
  await tab.screenshot({ path: `${paths.reports}/search-keyboard.png` });
  await tab.keyboard.press('ArrowUp');
  assert.equal(await keyboardLinks.nth(0).evaluate(element => element === document.activeElement), true);
  await tab.keyboard.press('ArrowUp');
  assert.equal(await tab.locator('#search').evaluate(element => element === document.activeElement), true, 'Up from the first result returns to input');
  await tab.keyboard.press('ArrowUp');
  assert.equal(await keyboardLinks.last().evaluate(element => element === document.activeElement), true, 'Up from input reaches the last visible result');
  assert.ok(await tab.locator('#article-results').evaluate(element => element.scrollTop > 0), 'Arrow navigation scrolls the results');
  const searchAfterScroll = await tab.locator('.rail-search').boundingBox();
  assert.equal(searchAfterScroll!.y, searchBounds!.y, 'Search stays in place while results scroll');
  await tab.keyboard.press('Escape');
  assert.equal(await tab.locator('#search').evaluate(element => element === document.activeElement), true);
  await tab.keyboard.press('ArrowDown');
  const keyboardTarget = await keyboardLinks.first().getAttribute('href');
  await tab.keyboard.press('Enter');
  await tab.waitForURL(origin + keyboardTarget);
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.locator('#search').fill(crossChapter.name);
  await tab.locator('#search').press('Enter');
  await tab.waitForURL(url => url.pathname !== warrior);
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.locator('#search').fill('no-keyboard-matches-918273');
  await tab.locator('.empty').waitFor();
  for (const key of ['ArrowDown', 'ArrowUp', 'Enter']) await tab.locator('#search').press(key);
  assert.ok(tab.url().endsWith(warrior));
  assert.equal(await tab.locator('#search').evaluate(element => element === document.activeElement), true);
  await tab.locator('#search').evaluate(element => element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })));
  assert.ok(tab.url().endsWith(warrior), 'IME confirmation never opens a result');
  checks.push('Search inside the rail supports Up/Down focus, Enter from input or links, Escape, empty results and independent result scrolling');
  await tab.locator('#search').fill(crossChapter.name);
  await tab.locator(`.article-list a[href$="/${crossChapter.path}/"]`).waitFor();
  await tab.locator(`.article-list a[href$="/${crossChapter.path}/"]`).click();
  await tab.waitForURL(new RegExp(`/${crossChapter.path}/$`));
  await tab.locator('#search').fill('');
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  checks.push('Search inside rail finds and opens articles outside the current chapter');
  await tab.locator('.brand').evaluate(element => element.setAttribute('data-persistent', 'yes'));
  await tab.locator('#search').fill('no-matching-name-98374'); await tab.locator('.empty').waitFor();
  await tab.locator('#search').fill('Settler'); await tab.locator('.article-list a[href$="/units/unit-settler/"]').click();
  await tab.waitForURL(/unit-settler\/$/); assert.equal(await tab.locator('.brand').getAttribute('data-persistent'), 'yes');
  await tab.goBack(); await tab.waitForURL(/unit-warrior\/$/); await tab.goForward(); await tab.waitForURL(/unit-settler\/$/);
  const translatedLocale = game === '5' ? 'fr-FR' : 'zh-Hans-CN';
  await tab.locator('#language').selectOption(translatedLocale);
  await tab.waitForURL(new RegExp(translatedLocale)); assert.equal(await tab.locator('html').getAttribute('lang'), translatedLocale); if (game !== '5') assert.ok(!(await tab.title()).startsWith('Settler'));
  checks.push('Target game libraries; hydrated persistent shell, search, history and language switching');
  if (paths.target === 'all' || game === '6') {
    const promotions = origin + '/civilization/6/rise-and-fall/en-US/unitpromotions/';
    const viewport = tab.viewportSize()!;
    await tab.setViewportSize({ width: 1200, height: 844 });
    await tab.goto(promotions + 'promotion-tactical-maintenance/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.evaluate(() => window.scrollTo(0, 132));
    await tab.waitForFunction(() => scrollY === Math.min(132, document.documentElement.scrollHeight - innerHeight));
    const entryButton = tab.locator('.breadcrumb-entry');
    const picker = tab.locator('.entry-picker');
    for (const [title, id] of [['Long Range', 'promotion-long-range'], ['Tactical Maintenance', 'promotion-tactical-maintenance']]) {
      await entryButton.click();
      const row = picker.getByRole('link', { name: title, exact: true });
      await row.waitFor();
      assert.equal((await picker.boundingBox())!.y, 12, 'The reopened picker is positioned from the viewport');
      const bounds = (await row.boundingBox())!;
      await tab.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await row.and(picker.locator('[data-pointer-hover]')).waitFor();
      await tab.mouse.down();
      await tab.mouse.up();
      await tab.waitForURL(promotions + id + '/');
      await picker.waitFor({ state: 'hidden' });
    }
    await tab.setViewportSize(viewport);
    checks.push('VI promotion picker follows the pointer when reopened on a scrolled article');

    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/greatpeople/great-person-individual-francis-drake/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('.breadcrumb-entry').click();
    const entryPicker = tab.locator('.entry-picker');
    const grace = entryPicker.getByRole('link', { name: 'Grace Hopper', exact: true });
    const joaquim = entryPicker.getByRole('link', { name: 'Joaquim Marques Lisboa', exact: true });
    const point = await grace.evaluate(link => {
      const scroller = link.closest('.breadcrumb-picker-scroll')!;
      const row = link.getBoundingClientRect(), view = scroller.getBoundingClientRect();
      scroller.scrollTop += row.top + row.height / 2 - (view.top + view.height / 2);
      const { left, top, width, height } = link.getBoundingClientRect();
      return { x: left + width / 2, y: top + height / 2 };
    });
    const distance = (await joaquim.boundingBox())!.y - (await grace.boundingBox())!.y;
    const destination = await joaquim.getAttribute('href');
    await tab.mouse.move(point.x, point.y);
    const hoveredEntry = entryPicker.locator('a[data-pointer-hover]');
    await hoveredEntry.and(grace).waitFor();
    await tab.mouse.wheel(0, distance);
    await hoveredEntry.and(joaquim).waitFor();
    await tab.mouse.down();
    await tab.mouse.up();
    await tab.waitForURL(origin + destination!);
    checks.push('VI breadcrumb entry hover and click both follow the visible row when it scrolls under a stationary pointer');

    for (const [profile, path, token] of [
      ['rise-and-fall', 'buildings/building-gov-science', 'ICON_GOVERNOR'],
      ['gathering-storm', 'buildings/building-gov-citystates', 'ICON_FAVOR'],
      ['gathering-storm', 'governments/government-autocracy', 'ICON_TURN'],
    ]) {
      await tab.goto(`${origin}/civilization/6/${profile}/en-US/${path}/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const icon = await tab.evaluate(name => JSON.parse(document.getElementById('page-data')!.textContent!).article.icons[name], token);
      const art = JSON.parse(readFileSync(`data/civ6/profiles/${profile}/artwork.json`, 'utf8'));
      const source = art.icons['ICON_FONT_' + token.slice(5)]?.small ?? art.icons[token]?.small;
      assert.ok(icon?.src.includes(source.src.split('/')[1].split('.')[0]), `${profile}/${token} must use native artwork`);
      const rendered = tab.locator(`.article-layout svg.inline-icon[viewBox="${icon.x} ${icon.y} ${icon.cell} ${icon.cell}"] image`).filter({ visible: true });
      assert.ok((await rendered.evaluateAll(elements => elements.map(element => element.getAttribute('href')))).includes(icon.src));
      assert.equal(await tab.locator('.missing-icon').count(), 0);
      assert.equal(await tab.evaluate(async src => {
        const image = new Image(); image.src = src; await image.decode(); return image.naturalWidth > 0;
      }, icon.src), true);
      await tab.screenshot({ path: `${paths.reports}/civ6-${token.toLowerCase()}.png` });
    }
    checks.push('VI Governor, Favor and Turn use decoded native atlas cells in their affected profiles');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/buildings/building-coal-power-plant/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.locator('article ul.text-list > li').count(), 2, 'VI line-start bullets become semantic items');
    assert.equal(await tab.locator('article p ul').count(), 0);
    checks.push('VI coal power plant renders line-start icon bullets as a list');
    for (const ruleset of ['standard', 'rise-and-fall', 'gathering-storm']) {
      await tab.goto(`${origin}/civilization/6/${ruleset}/en-US/features/feature-floodplains/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const facts = tab.locator('.facts');
      const appeal = facts.locator('.fact-row').filter({ hasText: 'Appeal to Adjacent Tiles: -1' });
      assert.equal(await appeal.textContent(), 'Appeal to Adjacent Tiles: -1');
      assert.equal(await appeal.locator('svg').count(), 0);
      assert.equal(await facts.locator('.fact-row').filter({ hasText: 'Food' }).locator('svg').count(), 1);
      await facts.getByRole('link', { name: 'Wheat', exact: true }).waitFor();
    }
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/unitpromotions/promotion-close-air-support/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const promotionBreadcrumb = (await tab.locator('.breadcrumb').boundingBox())!;
    const promotionSidebar = (await tab.locator('.article-sidebar').boundingBox())!;
    assert.ok(promotionSidebar.y - (promotionBreadcrumb.y + promotionBreadcrumb.height) >= 23,
      'A sidebar without a portrait keeps comfortable top spacing below the breadcrumb');
    const prerequisite = tab.locator('.facts').getByRole('link', { name: 'Box Formation', exact: true });
    assert.match((await prerequisite.getAttribute('href'))!, /\/unitpromotions\/promotion-box-formation\/$/);
    assert.equal(await prerequisite.locator('svg').count(), 0);
    checks.push('VI Facts rows omit decorative bullets across rulesets and preserve yields and links');
    await tab.setViewportSize({ width: 390, height: 844 });
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/civilizations/leader-kublai-khan-mongolia/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const quote = (await tab.locator('.article-quote blockquote').boundingBox())!;
    const history = (await tab.locator('.article-history').boundingBox())!;
    const articleGap = await tab.locator('.article-layout').evaluate(element => parseFloat(getComputedStyle(element).rowGap));
    assert.equal(history.y - quote.y - quote.height, articleGap, 'Only the article gap separates the quote from history');
    assert.equal(await tab.locator('.article-quote figcaption').count(), 0, 'An unattributed quote has no empty caption');
    assert.equal(await tab.locator('aside.facts + figure.article-quote').count(), 1, 'The quote sits outside the Facts landmark');
    const textEdges = await tab.locator('.facts h2, .facts h3, .fact-row, .article-history h2, .article-history p')
      .evaluateAll(elements => elements.map(element => element.getBoundingClientRect().left));
    assert.ok(textEdges.every(edge => edge === textEdges[0]), 'Headings, facts and prose share a mobile text edge');
    const dividers = tab.locator('.facts hr:visible');
    assert.equal(await dividers.count(), 1, 'Only the interior native separator is visible');
    assert.equal(await dividers.evaluate(element => getComputedStyle(element).borderBlockStartWidth), '1px');
    for (const [width, desktop] of [[390, false], [850, false], [851, true], [1440, true]] as const) {
      await tab.setViewportSize({ width, height: 1000 });
      const portrait = (await tab.locator('.article-portrait .portrait').boundingBox())!;
      const quote = (await tab.locator('.article-quote').boundingBox())!;
      const facts = (await tab.locator('.facts-panel').boundingBox())!;
      assert.ok(portrait.y + portrait.height <= quote.y, 'The quote sits below the portrait');
      if (desktop) {
        const stage = (await tab.locator('.article-portrait').boundingBox())!;
        const gap = await tab.locator('.article-sidebar').evaluate(element => parseFloat(getComputedStyle(element).rowGap));
        const referenceGap = await tab.locator('.article-reference').evaluate(element => parseFloat(getComputedStyle(element).rowGap));
        assert.ok(Math.abs(quote.y - stage.y - stage.height - gap) < 1, 'The quote follows the portrait slot by the sidebar gap');
        assert.ok(Math.abs(facts.y - quote.y - quote.height - referenceGap) < 1, 'The facts panel follows the quote by the reference gap');
        assert.ok(gap < referenceGap, 'Portrait-to-quote gap is smaller than quote-to-facts gap');
      } else {
        assert.ok(facts.y + facts.height <= quote.y, 'Mobile shows the facts before the quote');
      }
    }
    await tab.setViewportSize(viewport);
    checks.push('VI Kublai Khan has aligned text, visible fact-group dividers and one gap between the quote and history');
    checks.push('VI Kublai Khan shows the quote below the portrait, above facts on desktop and below facts on mobile');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/units/unit-settler/'); await tab.locator('[data-hydrated="true"]').waitFor();
    await checkChapterOrder(tab, '6');
    await tab.locator('.facts').getByText('Production Cost', { exact: true }).waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('Movement'));
    await tab.getByLabel('Ruleset / Age', { exact: true }).selectOption('standard'); await tab.waitForURL(/6\/standard\/en-US\/units\/unit-settler\/$/);
    await tab.goto(origin + firstEditionPath('6', 'standard'));
    await tab.locator('[data-hydrated="true"]').waitFor();
    const unitsLink = tab.locator('.chapter-nav').getByRole('link', { name: 'Units', exact: true });
    const firstUnit = await unitsLink.getAttribute('href');
    await unitsLink.click();
    await tab.waitForURL(origin + firstUnit!);
    assert.equal(await tab.locator('.article-list a[aria-current]').getAttribute('href'), firstUnit);
    assert.equal(await tab.locator('.chapter-grid').count(), 0);
    assert.ok((await tab.locator('.article-list small').allTextContents()).every(value => value === 'Units'));
    checks.push('VI native ordered facts and ruleset variants; chapter filtering');
    await tab.goto(origin + '/civilization/6/standard/en-US/technologies/tech-pottery/'); await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('.facts a[href$="/buildings/building-granary/"]').waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('Granary'));
    checks.push('VI icon-only unlock rows retain visible names and destination links');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/civics/civic-nationalism/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const nationalismUnlocks = tab.locator('.facts section', { has: tab.getByRole('heading', { name: 'Unlocks', exact: true }) });
    assert.equal(await nationalismUnlocks.locator('.icon-group').count(), 1);
    assert.deepEqual(await nationalismUnlocks.getByRole('link').allTextContents(), [
      'Casus Belli', 'Open-Air Museum', 'Grande Armée', 'National Identity', 'Minas Geraes',
    ]);
    await nationalismUnlocks.getByText('Declare Colonial War', { exact: true }).waitFor();
    checks.push('VI Nationalism unlocks render as one list in native order');
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/technologies/tech-currency/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const currencyUnlocks = tab.locator('.facts section', { has: tab.getByRole('heading', { name: 'Unlocks', exact: true }) });
    const unlockTargets = await currencyUnlocks.getByRole('link').evaluateAll(links => links.map(link => ({
      path: link.getAttribute('href')?.split('/').slice(-3, -1).join('/'),
      decoration: getComputedStyle(link).textDecorationLine,
    })));
    assert.deepEqual(unlockTargets, [
      { path: 'buildings/building-market', decoration: 'none' },
      { path: 'buildings/building-sukiennice', decoration: 'none' },
      { path: 'districts/district-commercial-hub', decoration: 'none' },
      { path: 'districts/district-suguba', decoration: 'none' },
    ]);
    await currencyUnlocks.getByRole('link', { name: 'Commercial Hub', exact: true }).click();
    await tab.waitForURL(origin + '/civilization/6/gathering-storm/en-US/districts/district-commercial-hub/');
    await tab.getByRole('heading', { name: 'Commercial Hub', level: 1 }).waitFor();
    await tab.goto(origin + '/civilization/6/gathering-storm/zh-Hans-CN/buildings/building-film-studio/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('.facts').getByText('基础负荷：3 电力', { exact: true }).waitFor();
    checks.push('VI Currency unlocks use undecorated links and Film Studio shows power cost without a quantifier');
    await tab.goto(origin + '/civilization/6/gathering-storm/ja-JP/technologies/tech-printing/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.title(), '印刷 · シヴィライゼーション VI (嵐の訪れ) · シヴィロペディア');
    await tab.getByRole('heading', { name: '説明', exact: true }).waitFor();
    await tab.getByPlaceholder('記事を検索…').waitFor();
    assert.deepEqual(await tab.getByLabel('ルールセット', { exact: true }).locator('option').allTextContents(), ['嵐の訪れ', '文明の興亡', '標準ルール']);
    await tab.getByRole('button', { name: '設定', exact: true }).click();
    const settings = tab.getByRole('dialog', { name: '設定' });
    await settings.getByRole('heading', { name: 'オフライン用ダウンロード' }).waitFor();
    await settings.getByRole('heading', { name: '保存済みのエディション' }).waitFor();
    await settings.getByRole('button', { name: '完了', exact: true }).click();
    await tab.setViewportSize({ width: 390, height: 844 });
    await tab.getByRole('button', { name: '記事を検索', exact: true }).click();
    assert.equal(await tab.locator('#mobile-search').getAttribute('placeholder'), '記事を検索…');
    await tab.locator('#mobile-search').fill('印刷');
    await tab.locator('#mobile-navigation').getByRole('status').filter({ hasText: /一致する記事/ }).waitFor();
    await tab.getByRole('button', { name: '閉じる', exact: true }).click();
    await tab.setViewportSize(viewport);
    await tab.locator('#language').selectOption('en-US');
    await tab.waitForURL('**/en-US/technologies/tech-printing/');
    await tab.waitForFunction(() => document.title === 'Printing · Civilization VI (Gathering Storm) · Civilopedia' && document.documentElement.lang === 'en-US');
    assert.equal(await tab.locator('#edition > button').innerText(), 'Gathering Storm');
    await tab.getByPlaceholder('Search articles…').waitFor();
    await tab.goBack();
    await tab.waitForFunction(() => document.documentElement.lang === 'ja-JP');
    assert.equal(await tab.locator('#edition > button').innerText(), '嵐の訪れ');
    await tab.locator('#edition').selectOption('standard');
    await tab.waitForURL('**/6/standard/ja-JP/technologies/tech-printing/');
    for (const id of ['language', 'settings-language']) {
      const menu = tab.locator('#' + id);
      assert.equal(await menu.inputValue(), 'ja-JP');
      assert.equal(await menu.locator('option:checked').innerText(), '日本語');
    }
    checks.push('VI ruleset changes preserve the active language in both language selectors');
    checks.push('VI Japanese Printing uses native headings and rulesets, localized search and settings, and updates the title and selected ruleset on language change');
    const clsContext = await context.browser()!.newContext({ serviceWorkers: 'block' });
    try {
      await clsContext.addInitScript(() => {
        let cls = 0;
        const shifts: { value: number; sources: string[] }[] = [];
        (window as unknown as { __cls: () => { cls: number; shifts: typeof shifts } }).__cls = () => ({ cls, shifts });
        new PerformanceObserver(list => {
          for (const entry of list.getEntries() as (PerformanceEntry & {
            value: number; hadRecentInput: boolean; sources?: { node?: Element | null }[];
          })[]) {
            if (!entry.hadRecentInput) {
              cls += entry.value;
              shifts.push({
                value: entry.value,
                sources: (entry.sources ?? []).map(s => s.node ? `${s.node.tagName.toLowerCase()}.${[...s.node.classList].join('.')}` : 'unknown'),
              });
            }
          }
        }).observe({ type: 'layout-shift', buffered: true });
      });
      const clsTab = await clsContext.newPage();
      const clsCases = [
        [390, 844, '/'],
        [1440, 900, '/'],
        [390, 844, '/civilization/6/gathering-storm/en-US/units/unit-warrior/'],
        [320, 844, '/civilization/6/gathering-storm/de-DE/units/unit-warrior/'],
        [1032, 844, '/civilization/6/gathering-storm/en-US/units/unit-warrior/'],
        [1440, 900, '/civilization/6/gathering-storm/en-US/units/unit-warrior/'],
        [390, 844, '/civilization/6/gathering-storm/en-US/units/'],
      ] as const;
      for (const [width, height, path] of clsCases) {
        await clsTab.setViewportSize({ width, height });
        let releaseJs!: () => void;
        const holdJs = new Promise<void>(resolve => { releaseJs = resolve; });
        await clsTab.route('**/assets/virtual_solid-ssr-entry-client-*.js', async route => {
          await holdJs;
          await route.continue();
        }, { times: 1 });
        const hasCatalog = path.startsWith('/civilization/');
        let releaseCatalog!: () => void;
        const holdCatalog = new Promise<void>(resolve => { releaseCatalog = resolve; });
        let catalogDone: Promise<unknown> | undefined;
        if (hasCatalog) {
          catalogDone = clsTab.waitForResponse(response => response.url().endsWith('/catalog.json') && response.status() === 200);
          await clsTab.route('**/catalog.json', async route => {
            await holdCatalog;
            await route.continue();
          }, { times: 1 });
        }
        await clsTab.goto(origin + path, { waitUntil: 'domcontentloaded' });
        await clsTab.locator('[data-hydrated="false"]').waitFor();
        await clsTab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const measure = () => clsTab.evaluate(() => {
          const rect = (el: Element | null) => {
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return r.width || r.height ? { x: r.x, y: r.y, w: r.width, h: r.height } : null;
          };
          const textRect = (el: Element | null) => {
            if (!el) return null;
            const target = el.querySelector(':scope > span, :scope > button') ?? el;
            const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
            let node: Node | null;
            while ((node = walker.nextNode())) {
              if (!node.textContent?.trim()) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              const r = range.getBoundingClientRect();
              if (r.width || r.height) return { x: r.x, y: r.y, w: r.width, h: r.height };
            }
            return null;
          };
          const headerSelects = [...document.querySelectorAll('.header-selectors .header-select')];
          const langSelect = document.querySelector('.header-language .language-select');
          return {
            masthead: rect(document.querySelector('.masthead')),
            game: rect(headerSelects[0] ?? null),
            edition: rect(headerSelects[1] ?? null),
            language: rect(langSelect),
            languageLabel: rect(document.querySelector('.home-language :is(label, .language-label)')),
            chapterNav: rect(document.querySelector('.chapter-nav')),
            breadcrumbChapter: rect(document.querySelector('#breadcrumb-chapter')),
            breadcrumbChapterText: textRect(document.querySelector('#breadcrumb-chapter')),
            breadcrumbEntry: rect(document.querySelector('.breadcrumb-entry')),
            breadcrumbEntryText: textRect(document.querySelector('.breadcrumb-entry')),
            railList: rect(document.querySelector('.rail .article-list')),
            heading: rect(document.getElementById('article-title')),
            gameGrid: rect(document.querySelector('.game-grid')),
            chapterGrid: rect(document.querySelector('.chapter-grid')),
          };
        });
        const before = await measure();
        releaseJs();
        await clsTab.locator('[data-hydrated="true"]').waitFor();
        if (hasCatalog) {
          await clsTab.evaluate(() => {
            const win = window as unknown as { __chapterLink: Element | null; __chapterSection: Element | null };
            win.__chapterLink = document.querySelector('.chapter-nav a');
            win.__chapterSection = document.querySelector('.chapter-grid section');
          });
        }
        await clsTab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const afterHydrate = await measure();
        if (hasCatalog) {
          releaseCatalog();
          await catalogDone;
          await clsTab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        }
        const afterCatalog = await measure();
        const closeRects = (label: string, a: typeof before['masthead'], b: typeof before['masthead']) => {
          if (!a && !b) return;
          assert.ok(a && b, `${label} visibility changed at ${width}px on ${path}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`);
          for (const key of ['x', 'y', 'w', 'h'] as const) {
            if (key === 'h' && label.endsWith(':chapterGrid')) continue;
            assert.ok(Math.abs(a[key] - b[key]) <= 1, `${label}.${key} shifted at ${width}px on ${path}: ${a[key]} -> ${b[key]}`);
          }
        };
        for (const phase of [['hydrate', afterHydrate], ['catalog', afterCatalog]] as const) {
          for (const key of Object.keys(before) as (keyof typeof before)[]) {
            closeRects(`${phase[0]}:${key}`, before[key], phase[1][key]);
          }
        }
        if (hasCatalog) {
          const preserved = await clsTab.evaluate(() => {
            const win = window as unknown as { __chapterLink: Element | null; __chapterSection: Element | null };
            return {
              chapterLink: !win.__chapterLink || win.__chapterLink === document.querySelector('.chapter-nav a'),
              chapterSection: !win.__chapterSection || win.__chapterSection === document.querySelector('.chapter-grid section'),
            };
          });
          assert.equal(preserved.chapterLink, true, `Chapter nav link remounted on catalog load at ${width}px on ${path}`);
          assert.equal(preserved.chapterSection, true, `Chapter grid section remounted on catalog load at ${width}px on ${path}`);
        }
        const clsReport = await clsTab.evaluate(() => (window as unknown as { __cls: () => { cls: number; shifts: unknown[] } }).__cls());
        assert.ok(clsReport.cls <= 0.001, `Unexpected layout shift (${clsReport.cls}) at ${width}px on ${path}: ${JSON.stringify(clsReport.shifts)}`);
        assert.equal(await clsTab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      }
      if (library.site) {
        await clsTab.goto(origin + '/civilization/6/standard/en-US/concepts/intro/');
        await clsTab.locator('[data-hydrated="true"]').waitFor();
        assert.equal(await clsTab.locator('link[rel="canonical"]').getAttribute('href'), `${library.site}/civilization/6/gathering-storm/en-US/concepts/intro/`);
        assert.equal(await clsTab.locator('link[rel="alternate"][hreflang]').count(), 0);
        await clsTab.goto(origin + '/civilization/6/gathering-storm/en-US/units/unit-warrior/');
        await clsTab.locator('[data-hydrated="true"]').waitFor();
        assert.equal(await clsTab.locator('link[rel="alternate"][hreflang="x-default"]').getAttribute('href'), `${library.site}/civilization/6/gathering-storm/en-US/units/unit-warrior/`);
        assert.ok((await clsTab.locator('script#structured-data').textContent())?.includes('BreadcrumbList'));
      }
    } finally {
      await clsContext.close();
    }
    checks.push('Masthead keeps stable height across hydration at mobile Home and tablet article widths; SEO canonical, x-default, and JSON-LD update cleanly');
  }
  if (paths.target === 'all' || game === '5') {
    const viewport = tab.viewportSize()!;
    await checkPortraitNavigation(context.browser()!, origin);
    checks.push('V search uses thumbnails and navigation replaces the old SVG while the new full-size portrait is pending');
    await tab.goto(origin + '/civilization/5/brave-new-world/en-US/buildings/building-castle/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    const castle: Page = await tab.locator('#page-data').evaluate(node => JSON.parse(node.textContent!));
    await checkEntryIcon(tab.locator('.adjacent-entries a[rel="prev"]'), castle.adjacent?.previous?.portrait);
    await checkEntryIcon(tab.locator('.adjacent-entries a[rel="next"]'), castle.adjacent?.next?.portrait);
    const factIcons = tab.locator('.facts .fact-link > :is(svg, img)');
    assert.equal(await factIcons.count(), 2);
    assert.ok(await factIcons.evaluateAll(icons => icons.every(icon => {
      const { width, height } = icon.getBoundingClientRect();
      return Math.abs(width - 37.8) < .1 && Math.abs(height - 37.8) < .1;
    })), 'Civ V facts portraits share the entry icon size');
    const yieldIcon = tab.locator('.facts .inline-icon:not(.fact-link > *)').first();
    assert.equal((await yieldIcon.boundingBox())!.width, 28, 'Inline yield glyphs keep their text size');
    await tab.locator('#breadcrumb-chapter').click();
    assert.equal((await tab.locator('.chapter-picker .chapter-native-icon').first().boundingBox())!.width, 34);
    await tab.keyboard.press('Escape');
    checks.push('V rail, entry picker, facts, and adjacent links use a shared artwork scale, with chapter icons sized for their native frame');
    await tab.goto(origin + '/civilization/5/brave-new-world/en-US/units/unit-caravan/'); await tab.locator('[data-hydrated="true"]').waitFor();
    await checkChapterOrder(tab, '5');
    assert.ok((await tab.locator('.facts').innerText()).includes('75'));
    assert.equal(await tab.locator('.notice').count(), 0, 'The English Caravan article has no preview notice');
    assert.ok((await tab.request.get(new URL((await tab.locator('svg.portrait image').getAttribute('href'))!, origin).href)).ok());
    assert.ok((await tab.locator('svg.portrait').getAttribute('viewBox'))!.endsWith('256 256'));
    const robots = tab.locator('meta[name="robots"]');
    assert.equal(await robots.count(), library.noindex ? 1 : 0);
    if (library.noindex) assert.equal(await robots.getAttribute('content'), 'noindex');
    for (const profile of ['base', 'gods-and-kings', 'brave-new-world']) {
      const edition = `/civilization/5/${profile}/en-US/`;
      await tab.goto(origin + edition + 'home/home/');
      await tab.locator('[data-hydrated="true"]').waitFor();
      const introductions = await tab.locator('.article-list a').evaluateAll(links => links.map(link => link.getAttribute('href')));
      assert.ok(introductions.every(path => path!.endsWith('/intro/') || path!.endsWith('/home/home/')));
      const chapterIds = (links: (string | null)[]) => links.map(link => link?.split('/')[5]);
      assert.deepEqual(chapterIds(introductions), chapterIds(await tab.locator('.chapter-nav a').evaluateAll(links => links.map(link => link.getAttribute('href')))), 'V Home lists each chapter introduction in native chapter order');
      await tab.locator('#article-results a[aria-current="page"] .breadcrumb-icon').waitFor();
      const unitsIntro = tab.locator('#article-results a[href$="/units/intro/"]');
      await unitsIntro.locator('.breadcrumb-icon').waitFor();
      await unitsIntro.click();
      await tab.waitForURL(origin + edition + 'units/intro/');
      await tab.locator('.article-list a[aria-current][href$="/units/intro/"]').waitFor();
      assert.ok(await tab.locator('.article-body section').count() > 0, 'V introductions include native explanatory text');
      const homeQuote = tab.locator('.article-quote blockquote');
      assert.ok((await homeQuote.innerText()).includes('George Washington'));
      const homePortrait = tab.locator('.article-portrait .portrait');
      const quoteIsBelowPortrait = async () => {
        const slot = (await tab.locator('.article-portrait').boundingBox())!;
        const quote = (await homeQuote.boundingBox())!;
        assert.ok(quote.y >= slot.y + slot.height - 1, 'The V home quote appears below the portrait slot');
      };
      await quoteIsBelowPortrait();
      const portraitCell = () => homePortrait.evaluate(svg => [svg.getAttribute('viewBox'), svg.querySelector('image')?.getAttribute('href')]);
      const beforeChapterClick = await portraitCell();
      await tab.locator('.chapter-nav a[href$="/units/intro/"]').click();
      const beforeTrailClick = await portraitCell();
      assert.notDeepEqual(beforeTrailClick, beforeChapterClick, 'Reselecting the chapter icon refreshes its home portrait');
      await tab.locator('#breadcrumb-chapter').click();
      await tab.locator('.chapter-picker a[href$="/units/intro/"]').click();
      assert.notDeepEqual(await portraitCell(), beforeTrailClick, 'Reselecting the chapter in the trail refreshes its home portrait');
      await tab.setViewportSize({ width: 390, height: 844 });
      await quoteIsBelowPortrait();
      const quote = (await homeQuote.boundingBox())!;
      const body = (await tab.locator('.article-body').boundingBox())!;
      assert.ok(quote.y + quote.height <= body.y, 'The V introduction quote precedes the prose on phones');
      await tab.setViewportSize(viewport);
      await tab.goto(origin + edition + 'technologies/intro/');
      await tab.waitForURL(origin + edition + 'technologies/intro/');
      await tab.locator('.article-list a[aria-current][href$="/technologies/intro/"]').waitFor();
      await tab.goto(origin + `/civilization/5/${profile}/en-US/concepts/concept-cities/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      assert.equal(await tab.locator('.article-list .entry-group').count(), { base: 21, 'gods-and-kings': 23, 'brave-new-world': 25 }[profile]);
      const cities = tab.locator('.article-list .entry-group').first();
      assert.equal(await cities.locator('summary').innerText(), 'Cities');
      assert.equal(await cities.getAttribute('open') !== null, true);
      assert.ok(await cities.locator('a[href$="/concepts/concept-cities/"]').isVisible());
      await tab.goto(origin + `/civilization/5/${profile}/fr-FR/concepts/concept-cities/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const frenchHeading = await tab.locator('.article-list .entry-group summary').first().innerText();
      assert.ok(frenchHeading.length && frenchHeading !== 'Cities' && !frenchHeading.includes('TXT_KEY_'), 'V native headings are translated');
      await tab.goto(origin + `/civilization/5/${profile}/en-US/civilizations/leader-washington/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const text = await tab.locator('.article-history').innerText();
      assert.ok(text.includes('Washington'));
      assert.ok(text.length > 4000, 'Numbered leader history must be present');
      assert.doesNotMatch(text, /TXT_KEY_|\{@?\d/);
      const robots = tab.locator('meta[name="robots"]');
      assert.equal(await robots.count(), library.noindex ? 1 : 0);
      if (library.noindex) assert.equal(await robots.getAttribute('content'), 'noindex');
      await tab.goto(origin + `/civilization/5/${profile}/en-US/technologies/tech-engineering/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      assert.doesNotMatch(await tab.locator('article').innerText(), /TXT_KEY_|\{@?\d/);
      assert.doesNotMatch(await tab.locator('.article-quote blockquote').innerText(), /•|\[TAB\]/, 'Paragraph breaks must not turn into bullets');
      assert.ok((await tab.request.get(new URL((await tab.locator('svg.portrait image').getAttribute('href'))!, origin).href)).ok());
    }
    await tab.goto(origin + '/civilization/5/brave-new-world/fr-FR/units/unit-caravan/');
    await tab.locator('[data-hydrated="true"]').waitFor();
    assert.equal(await tab.locator('h1').innerText(), 'Caravane');
    for (const language of [
      { id: 'fr_FR', slug: 'fr-FR', name: 'French', warrior: 'Guerrier', history: 'Histoire' },
      { id: 'de_DE', slug: 'de-DE', name: 'German', warrior: 'Krieger', history: 'Geschichte' },
      { id: 'it_IT', slug: 'it-IT', name: 'Italian', warrior: 'Guerriero', history: 'Storia' },
      { id: 'es_ES', slug: 'es-ES', name: 'Spanish', warrior: 'Guerrero', history: 'Historia' },
      { id: 'ja_JP', slug: 'ja-JP', name: 'Japanese', warrior: '戦士', history: '生涯' },
      { id: 'ko_KR', slug: 'ko-KR', name: 'Korean', warrior: '전사', history: '역사' },
      { id: 'pl_PL', slug: 'pl-PL', name: 'Polish', warrior: 'Wojownicy', history: 'Historia' },
      { id: 'ru_RU', slug: 'ru-RU', name: 'Russian', warrior: 'Воины', history: 'История' },
      { id: 'zh_Hant_HK', slug: 'zh-Hant-HK', name: 'Traditional Chinese', warrior: '戰士', history: '歷史' },
    ]) {
      const complete = ['base', 'gods-and-kings', 'brave-new-world'].every(profile => JSON.parse(readFileSync(`data/civ5/profiles/${profile}/audit.json`, 'utf8')).locales[language.id].missingKeys.length === 0);
      assert.ok(complete, language.name);
      for (const profile of ['base', 'gods-and-kings', 'brave-new-world']) {
        await tab.goto(origin + `/civilization/5/${profile}/${language.slug}/units/unit-warrior/`);
        await tab.locator('[data-hydrated="true"]').waitFor();
        assert.equal(await tab.locator('h1').innerText(), language.warrior);
        assert.doesNotMatch((await tab.locator('.notice').allTextContents()).join(' '), /English fallback|unavailable/);
        await tab.goto(origin + `/civilization/5/${profile}/${language.slug}/civilizations/leader-washington/`);
        await tab.locator('[data-hydrated="true"]').waitFor();
        assert.ok((await tab.locator('.article-history').innerText()).includes(language.history));
        assert.doesNotMatch((await tab.locator('.notice').allTextContents()).join(' '), /English fallback|unavailable/);
      }
      await tab.screenshot({ path: resolve(paths.reports, `civ5-${language.name.toLowerCase()}-washington.png`) });
      checks.push(`V ${language.name}: localized Warrior and numbered Washington prose across all three profiles without English fallback`);
    }
    for (const profile of ['base', 'gods-and-kings', 'brave-new-world']) {
      await tab.goto(origin + `/civilization/5/${profile}/en-US/technologies/tech-calendar/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const plantation = tab.locator('.facts a[href$="/improvements/improvement-plantation/"]');
      assert.equal(await plantation.innerText(), 'Construct a Plantation');
      assert.doesNotMatch(await tab.locator('article').innerText(), /\[LINK[=:]|\[\\LINK\]/i);
      await plantation.click(); await tab.waitForURL(/improvements\/improvement-plantation\/$/);
      assert.equal(await tab.locator('h1').innerText(), 'Plantation');
      await tab.goto(origin + `/civilization/5/${profile}/en-US/resources/resource-gems/`);
      await tab.locator('[data-hydrated="true"]').waitFor();
      const facts = tab.locator('.facts');
      await facts.getByRole('heading', { name: 'Yields:', exact: true }).waitFor();
      assert.ok((await facts.innerText()).includes('+3'));
      const terrainLinks = facts.locator('a[href*="/terrain/"]');
      assert.equal(await terrainLinks.count(), 6);
      assert.deepEqual((await terrainLinks.allTextContents()).map(text => text.trim()).sort(), ['Jungle', 'Grassland', 'Plains', 'Desert', 'Tundra', 'Hill'].sort());
      await facts.getByRole('link', { name: 'Mine', exact: true }).waitFor();
      assert.ok(await facts.locator('svg.inline-icon image').count() >= 8, 'Native yield glyph and seven linked portraits');
      assert.doesNotMatch(await facts.innerText(), /Reference values|RESOURCECLASS_/);
    }
    await tab.screenshot({ path: resolve(paths.reports, 'civ5-gems-native-panels.png'), fullPage: true });
    await tab.locator('.facts').getByRole('link', { name: 'Mine', exact: true }).click();
    await tab.waitForURL(/improvements\/improvement-mine\/$/);
    assert.equal(await tab.locator('h1').innerText(), 'Mine');
    assert.ok((await tab.locator('.facts').innerText()).includes('Gems'));
    checks.push('V Calendar worker action labels omit native LINK markup and navigate to Plantation in every profile');
    checks.push('V Gems native yield, six terrain/feature portraits, Mine link and reciprocal improvement resources in every profile');
    checks.push('V native numbered histories in all three profiles, localized BNW unit, technology artwork and persistent noindex');
  }
  if (paths.target !== 'all') {
    const excluded = game === '5' ? '6' : '5';
    assert.equal((await tab.request.get(origin + `/civilization/${excluded}/standard/en-US/`)).status(), 404);
    checks.push('Excluded game URL returns 404');
  }
  const plain = await context.newPage(); await plain.route('**/*.js', request => request.abort());
  assert.equal((await plain.goto(origin + warrior))!.status(), 200); assert.equal(await plain.locator('h1').innerText(), 'Warrior');
  assert.equal((await plain.goto(origin + '/not-a-page/'))!.status(), 404); await plain.close();
  checks.push('Article HTML works before JavaScript; unknown URLs return 404');
  const megabytes = new Intl.NumberFormat('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  async function install(path: string) {
    await tab.goto(origin + path); await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active);
    const registration = await tab.evaluate(async () => {
      const { scope, active } = await navigator.serviceWorker.ready;
      return { scope, script: active?.scriptURL };
    });
    assert.deepEqual(registration, { scope: origin + '/', script: origin + '/sw.js' });
    assert.equal(await tab.locator('.downloads').isVisible(), false);
    const manifestRequests: string[] = [];
    const recordManifest = (request: { url(): string }) => { if (request.url().endsWith('/pack.json')) manifestRequests.push(request.url()); };
    tab.on('request', recordManifest);
    await tab.getByRole('button', { name: 'Settings', exact: true }).click();
    assert.equal(await tab.getByRole('button', { name: 'Check download size', exact: true }).count(), 0);
    const summary = library.downloads[path.split('/').slice(2, 5).join('/')];
    assert.ok((await tab.locator('.downloads').innerText()).includes(`${summary.files.toLocaleString('en-US')} files · ${megabytes.format(summary.bytes / 1024 / 1024)} MiB`));
    assert.deepEqual(manifestRequests, [], 'Opening Settings must not fetch download manifests');
    tab.off('request', recordManifest);
    await tab.getByRole('button', { name: path.includes('/civilization/7/') ? 'Save all three Ages' : 'Save this edition', exact: true }).waitFor();
    if (path.includes('/civilization/7/')) {
      assert.ok((await tab.locator('.download-edition').innerText()).includes('Antiquity · Exploration · Modern'));
      const manifests = await Promise.all(['antiquity', 'exploration', 'modern'].map(async age => (await tab.request.get(`${origin}/content/${library.version}/7/${age}/en-US/pack.json`)).json()));
      const bytes = manifests.reduce((sum, pack) => sum + pack.bytes, 0);
      assert.ok((await tab.locator('.downloads').innerText()).includes(`${megabytes.format(bytes / 1024 / 1024)} MiB`));
    }
    await tab.getByRole('button', { name: path.includes('/civilization/7/') ? 'Save all three Ages' : 'Save this edition', exact: true }).click();
    await tab.waitForFunction(() => !document.querySelector('.downloads progress'), null, { timeout: 120000 });
    assert.ok((await tab.evaluate(browserInstalledPacks)).some(record => record.id === path.split('/').slice(2, 5).join('/')));
    if (path.includes('/civilization/7/')) {
      assert.equal(await tab.locator('.downloads li').count(), 3);
      assert.ok((await tab.locator('.downloads').getByRole('status').innerText()).includes('All three Ages saved'));
    }
    await tab.keyboard.press('Escape');
    assert.equal(await tab.locator('.downloads').isVisible(), false);
  }
  await install(warrior);
  await install(second);
  checks.push('Settings displays build-time download counts and sizes without fetching manifests');
  assert.equal(await tab.locator('.downloads li').count(), game === '7' ? paths.target === 'all' ? 4 : 3 : 2);
  const cachesSummary = await tab.evaluate(descriptors => Promise.all(descriptors.map(async entry => {
    const urls = (await (await caches.open(entry.cache)).keys()).map(key => new URL(key.url).pathname);
    return { id: entry.id, files: urls.length, html: urls.filter(url => url.endsWith('.html') || url.startsWith('/civilization/')).length };
  })), await tab.evaluate(browserInstalledPacks));
  assert.ok(cachesSummary.every(pack => pack.html === 0));
  await tab.goto(origin + '/?lang=en-US');
  await tab.waitForURL(origin + '/?lang=en-US');
  await tab.locator('#home-language').selectOption('fr-FR');
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.goto(origin + second);
  await tab.locator('[data-hydrated="true"]').waitFor();
  await context.close();
  // Chrome's offline emulation can still leave service worker fetches connected.
  gateway.setDisconnected(true);
  context = await launch(); await context.setOffline(true);
  tab = await context.newPage(); observe(tab);
  await tab.goto(origin + pwaStartHref);
  await tab.waitForURL(origin + second);
  await tab.locator('.article-body').waitFor();
  assert.equal(await tab.evaluate(() => localStorage.getItem('civilopedia:language')), 'fr-FR');
  const unavailableArticle = new URL(lastURL).pathname;
  await tab.evaluate(path => localStorage.setItem('civilopedia:last-page', path), unavailableArticle);
  await tab.goto(origin + pwaStartHref);
  await tab.waitForURL(origin + '/fr-FR/');
  await tab.locator('[aria-busy="false"] .game-card').first().waitFor();
  await tab.locator('.offline-launch a').first().waitFor();
  assert.equal(await tab.locator('main [role="alert"]').count(), 0);
  assert.equal(await tab.evaluate(() => localStorage.getItem('civilopedia:last-page')), unavailableArticle);
  await tab.goto(origin + warrior);
  await tab.locator('.article-body').waitFor();
  const languageBeforeFailure = await tab.locator('.brand-seal').getAttribute('href');
  await tab.locator('#language').selectOption('de-DE');
  await tab.locator('main [role="alert"]').waitFor();
  assert.equal(tab.url(), origin + warrior);
  assert.equal(await tab.locator('#language').inputValue(), 'en-US');
  assert.equal(await tab.locator('.brand-seal').getAttribute('href'), languageBeforeFailure);
  assert.equal(await tab.evaluate(() => localStorage.getItem('civilopedia:language')), 'fr-FR');
  await tab.goto(origin + '/fr-FR/');
  await tab.locator('[aria-busy="false"] .game-card').first().waitFor();
  checks.push('Offline launches resume saved content, retain unavailable resume targets, and keep the language after a failed switch');
  const notices = tab.getByRole('link', { name: 'Third-party notices' });
  const noticeResponse = tab.waitForResponse(response => response.url() === origin + thirdPartyNotices);
  await notices.click();
  assert.equal((await noticeResponse).fromServiceWorker(), true);
  assert.equal(await (await noticeResponse).text(), readFileSync(paths.client + thirdPartyNotices, 'utf8'));
  checks.push('The footer opens the complete third-party notices after an offline browser restart');
  await tab.goto(origin + `/civilization/${game}/${profiles[0]}/en-US/wonders/${greatLibraryId(game)}/`);
  const wikipedia = tab.locator('.footer-links').getByRole('link', { name: 'Wikipedia · Library of Alexandria', exact: true });
  assert.equal(await wikipedia.getAttribute('href'), 'https://en.wikipedia.org/wiki/Library_of_Alexandria');
  checks.push('Saved articles include Wikipedia footer links after an offline browser restart');
  await tab.goto(origin + warrior); await tab.locator('h1').filter({ hasText: /^Warrior$/ }).waitFor();
  const warriorWikipedia = tab.locator('.footer-links').getByRole('link', { name: 'Wikipedia · Warrior', exact: true });
  assert.equal(await warriorWikipedia.getAttribute('href'), 'https://en.wikipedia.org/wiki/Warrior');
  const nextEntry = tab.locator('.adjacent-entries a[rel="next"]');
  const nextEntryPath = await nextEntry.getAttribute('href');
  assert.ok(nextEntryPath && nextEntryPath.startsWith(warrior.slice(0, warrior.lastIndexOf('/unit-warrior/')) + '/'));
  const offlineCatalog: Catalog = await tab.evaluate(async route => {
    const edition = route.split('/').slice(2, 5).join('/');
    const { library } = JSON.parse(document.getElementById('page-data')!.textContent!);
    return (await fetch(`/content/${library.version}/${edition}/catalog.json`)).json();
  }, warrior);
  const offlineUnits = offlineCatalog.sections.find(chapter => chapter.id === 'units')!.items;
  const portraitFor = (url: string) => offlineUnits.find(item => item.path === url.split('/').slice(5, 7).join('/'))?.portrait;
  await checkEntryIcon(nextEntry, portraitFor(nextEntryPath));
  await nextEntry.press('Enter');
  await tab.waitForURL(origin + nextEntryPath);
  await tab.waitForFunction(() => document.activeElement?.id === 'article-title');
  const previousEntry = tab.locator('.adjacent-entries a[rel="prev"]');
  await checkEntryIcon(previousEntry, portraitFor(warrior));
  await previousEntry.click();
  await tab.waitForURL(origin + warrior);
  await tab.getByRole('heading', { name: 'Warrior', exact: true, level: 1 }).waitFor();
  const [firstChapter, secondChapter] = offlineCatalog.sections.filter(chapter => chapter.items.length);
  const lastInFirst = firstChapter.items.at(-1)!;
  const firstInSecond = secondChapter.items[0];
  const editionPath = warrior.split('/').slice(0, 5).join('/');
  const lastInFirstURL = `${origin}${editionPath}/${lastInFirst.path}/`;
  const firstInSecondURL = `${origin}${editionPath}/${firstInSecond.path}/`;
  await tab.goto(lastInFirstURL);
  await checkEntryIcon(nextEntry, firstInSecond.portrait);
  assert.equal(await nextEntry.getAttribute('href'), new URL(firstInSecondURL).pathname);
  await nextEntry.click();
  await tab.waitForURL(firstInSecondURL);
  await checkEntryIcon(previousEntry, lastInFirst.portrait);
  assert.equal(await previousEntry.getAttribute('href'), new URL(lastInFirstURL).pathname);
  await previousEntry.click();
  await tab.waitForURL(lastInFirstURL);
  const grouped = offlineCatalog.sections.find(chapter => chapter.groupSize);
  assert.ok(grouped?.groupSize && grouped.groupSize < grouped.items.length);
  const boundary = grouped.groupSize;
  await tab.goto(`${origin}${editionPath}/${grouped.items[boundary - 1].path}/`);
  await nextEntry.click();
  await tab.waitForURL(`${origin}${editionPath}/${grouped.items[boundary].path}/`);
  await tab.locator('.article-body').waitFor();
  checks.push('Previous and Next entry links work across article groups and chapters after an offline browser restart');
  await tab.locator('#search').fill('Settler'); await tab.locator('.article-list a[href$="/units/unit-settler/"]').click(); await tab.waitForURL(/unit-settler\/$/);
  if (game === '7') {
    await tab.goto(origin + '/civilization/7/antiquity/en-US/buildings/building-ancient-bridge/');
    await tab.getByRole('heading', { level: 1, name: 'Ancient Bridge', exact: true }).waitFor();
    await tab.locator('#article-results a[aria-current="page"] .breadcrumb-icon image').evaluate(async element => {
      const image = new Image(); image.src = element.getAttribute('href')!; await image.decode();
    });
    await tab.locator('.article-portrait img').evaluate((image: HTMLImageElement) => image.decode());
    await tab.locator('.article-copy svg.inline-icon image').evaluateAll(async elements => {
      if (!elements.length) throw new Error('Missing offline VII inline artwork');
      for (const element of elements) {
        const image = new Image(); image.src = element.getAttribute('href')!; await image.decode();
      }
    });
    assert.equal(await tab.locator('article .glyph').count(), 0);
    checks.push('VII sidebar thumbnails, detail portraits and native inline artwork decode after offline browser restart');
    for (const age of ['antiquity', 'exploration', 'modern']) {
      await tab.goto(origin + firstEditionPath('7', age));
      await tab.locator('.article-body').waitFor();
      await tab.locator('#search').fill('Settler');
      await tab.locator('.article-list a[href$="/units/unit-settler/"]').click();
      await tab.waitForURL(/unit-settler\/$/);
      await tab.locator('.facts svg image, .chapter-icon image').evaluateAll(async elements => {
        for (const element of elements) {
          const image = new Image(); image.src = element.getAttribute('href')!; await image.decode();
        }
      });
    }
    checks.push('One VII download saves every Age; articles, search and artwork work in all three after offline restart');
  }
  await tab.goto(origin + second); await tab.getByRole('heading', { level: 1, name: secondTitle, exact: true }).waitFor();
  if (paths.target === 'all' || game === '5') {
    await tab.goto(origin + second.replace(/\/units\/[^/]+\/$/, '/resources/resource-gems/'));
    await tab.getByRole('heading', { level: 1, name: 'Gems', exact: true }).waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('+3'));
    assert.equal(await tab.locator('.facts a[href*="/terrain/"]').count(), 6);
    await tab.locator('.facts').getByRole('link', { name: 'Mine', exact: true }).click();
    await tab.getByRole('heading', { level: 1, name: 'Mine', exact: true }).waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('Gems'));
    await tab.goto(origin + second); await tab.getByRole('heading', { level: 1, name: secondTitle, exact: true }).waitFor();
    checks.push('V native resource/improvement panels and relationship navigation survive offline restart');
  }

  await tab.locator('.facts img, .facts svg image, .article-portrait img, .article-portrait svg image, .chapter-icon image, .seal').evaluateAll(async elements => {
    for (const element of elements) {
      const image = new Image(); image.src = element.getAttribute('src') ?? element.getAttribute('href')!;
      await image.decode();
      if (!image.naturalWidth) throw new Error('Offline artwork failed to decode');
    }
  });
  await tab.getByRole('button', { name: 'Settings', exact: true }).click();
  await tab.locator('.downloads li').filter({ hasText: removedPack }).getByRole('button', { name: 'Remove', exact: true }).click();
  await tab.locator('.downloads li').filter({ hasText: removedPack }).waitFor({ state: 'detached' });
  await tab.close(); tab = await context.newPage(); observe(tab);
  await tab.goto(origin + second);
  try { await tab.locator('[role="alert"]').waitFor(); }
  catch (error) {
    console.error(await tab.evaluate(() => ({ online: navigator.onLine, boot: JSON.parse(document.getElementById('page-data')!.textContent!).offline, title: document.querySelector('h1')?.textContent, text: document.body.innerText.slice(-1500) })), await tab.evaluate(browserInstalledPacks));
    throw error;
  }
  await tab.goto(origin + warrior); await tab.locator('h1').filter({ hasText: /^Warrior$/ }).waitFor();
  checks.push('Offline packs contain no article HTML; deep links, search and artwork survive browser restart; removal preserves another edition');
  gateway.setDisconnected(false);
  await context.setOffline(false);
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.keyboard.press('Tab'); await tab.keyboard.press('Enter');
  assert.equal(await tab.locator('#article-title').evaluate(element => element === document.activeElement), true);
  await tab.evaluate(() => history.replaceState(history.state, '', location.pathname));
  await tab.reload(); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.keyboard.press('Tab'); await tab.keyboard.press('Tab'); await tab.keyboard.press('Enter');
  await tab.waitForFunction(() => document.activeElement?.id === 'breadcrumb-chapter');
  assert.equal(await tab.locator('.breadcrumb-chapter').evaluate(button => button.matches(':focus-visible')), true);
  await tab.keyboard.press('Tab');
  assert.equal(await tab.locator('.breadcrumb-entry').evaluate(button => button === document.activeElement), true);
  await tab.reload(); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.locator('#article-title').evaluate((element: HTMLElement) => element.blur());
  await tab.evaluate(() => { history.replaceState(history.state, '', location.pathname); window.scrollTo(0, 0); });
  await tab.screenshot({ path: `${paths.reports}/desktop.png`, fullPage: true });
  await tab.setViewportSize({ width: 1110, height: 1000 }); assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await tab.setViewportSize({ width: 390, height: 844 }); assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await tab.locator('.masthead').count(), 1);
  await tab.evaluate(() => window.scrollTo(0, 0));
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await tab.locator('.rail').count(), 0, 'The desktop rail is unmounted on mobile');
  assert.equal(await tab.locator('#mobile-navigation').isVisible(), false);
  assert.equal(await tab.locator('#mobile-search').count(), 0, 'Closed mobile search does not duplicate navigation markup');
  const searchPanel = tab.locator('#mobile-navigation');
  const mobileResults = tab.locator('#mobile-article-results');
  const pagePosition = () => tab.evaluate(() => ({ scroll: scrollY, entries: history.length }));
  const expectArticleLanding = () => tab.waitForFunction(() => {
    const main = document.querySelector('main')!;
    const title = document.getElementById('article-title')!;
    const breadcrumb = document.querySelector('.breadcrumb')!.getBoundingClientRect();
    const maxScroll = document.documentElement.scrollHeight - innerHeight;
    const expectedScroll = Math.min(maxScroll, main.getBoundingClientRect().top + scrollY);
    return document.activeElement === title && Math.abs(scrollY - expectedScroll) <= 1
      && breadcrumb.top >= -1 && title.getBoundingClientRect().bottom <= innerHeight;
  });
  await tab.evaluate(() => window.scrollTo(0, 24));
  const beforeEntry = await pagePosition();
  await tab.locator('.breadcrumb-entry').click();
  await tab.keyboard.press('Escape');
  await searchPanel.waitFor({ state: 'hidden' });
  assert.deepEqual(await pagePosition(), beforeEntry, 'Escape preserves page scroll and history');
  assert.equal(await tab.locator('.breadcrumb-entry').evaluate(button => button === document.activeElement), true);
  await tab.locator('.breadcrumb-entry').click();
  await mobileResults.locator('a[aria-current="page"]').click();
  await searchPanel.waitFor({ state: 'hidden' });
  assert.deepEqual(await pagePosition(), beforeEntry, 'Reselecting the current Entry preserves page scroll and history');
  assert.equal(await tab.locator('.breadcrumb-entry').evaluate(button => button === document.activeElement), true);
  await tab.locator('.breadcrumb-entry').click();
  await mobileResults.locator('a:not([aria-current]):visible').first().click();
  await searchPanel.waitFor({ state: 'hidden' });
  await expectArticleLanding();
  await tab.goBack();
  await tab.waitForURL(origin + warrior);
  await tab.waitForFunction(position => scrollY === position, beforeEntry.scroll);
  await tab.locator('.breadcrumb-search').click();
  await tab.waitForFunction(() => document.activeElement?.id === 'mobile-search');
  assert.equal(await tab.locator('#mobile-article-results').isVisible(), true);
  assert.ok(await tab.locator('#mobile-article-results a:visible').count() > 0);
  const expandedHeight = (await searchPanel.boundingBox())!.height;
  const scrollPosition = await tab.evaluate(() => scrollY);
  await tab.evaluate(() => window.scrollTo(0, scrollY > 0 ? 0 : 80));
  await tab.waitForFunction(previous => scrollY !== previous, scrollPosition);
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal((await searchPanel.boundingBox())!.height, expandedHeight, 'Page scrolling preserves the expanded search height');
  await tab.evaluate(previous => window.scrollTo(0, previous), scrollPosition);
  await tab.locator('#mobile-search').fill('a');
  await tab.waitForFunction(() => {
    const results = document.getElementById('mobile-article-results')!;
    return results.classList.contains('searching') && results.scrollHeight > results.clientHeight;
  });
  const resultScroll = await mobileResults.evaluate(results => {
    results.scrollTop = 100;
    return results.scrollTop;
  });
  assert.ok(resultScroll > 0, 'Overflowing mobile results scroll inside their panel');
  assert.equal((await searchPanel.boundingBox())!.height, expandedHeight, 'Results scrolling preserves the expanded search height');
  await tab.locator('#mobile-search').press('Escape');
  await tab.locator('.breadcrumb-search').click();
  await mobileResults.waitFor();
  assert.equal(await mobileResults.evaluate(results => results.scrollTop), resultScroll, 'Reopening search restores the results scroll position');
  const visibleResult = await mobileResults.locator('a:not([aria-current])').evaluateAll(links => links.findIndex(link => {
    const row = link.getBoundingClientRect(), list = link.closest('nav')!.getBoundingClientRect();
    return row.top >= list.top && row.bottom <= list.bottom;
  }));
  assert.ok(visibleResult >= 0);
  const resultLink = mobileResults.locator('a:not([aria-current])').nth(visibleResult);
  const searchDestination = origin + (await resultLink.getAttribute('href'));
  const beforeSearchSelection = await pagePosition();
  await Promise.all([tab.waitForURL(searchDestination), resultLink.click()]);
  await searchPanel.waitFor({ state: 'hidden' });
  await expectArticleLanding();
  await tab.evaluate(() => window.scrollTo(0, 0));
  const searchReadingPosition = await pagePosition();
  await tab.goBack();
  await tab.waitForURL(origin + warrior);
  await tab.waitForFunction(position => scrollY === position, beforeSearchSelection.scroll);
  await tab.goForward();
  await tab.waitForURL(searchDestination);
  await tab.waitForFunction(position => scrollY === position, searchReadingPosition.scroll);
  await tab.goBack();
  await tab.waitForURL(origin + warrior);
  await tab.waitForFunction(position => scrollY === position, beforeSearchSelection.scroll);
  assert.equal(await searchPanel.isVisible(), false, 'Back keeps mobile search closed');
  await tab.locator('.breadcrumb-search').click();
  await mobileResults.waitFor();
  assert.equal(await tab.locator('#mobile-search').inputValue(), 'a', 'Reopening after selection restores the query');
  assert.equal(await mobileResults.evaluate(results => results.scrollTop), resultScroll, 'Reopening after selection restores the results scroll position');
  await tab.locator('#mobile-search').fill('Warrior');
  const beforeCurrentSearch = await pagePosition();
  await mobileResults.locator(`a[href="${warrior}"][aria-current="page"]`).press('Enter');
  await searchPanel.waitFor({ state: 'hidden' });
  assert.deepEqual(await pagePosition(), beforeCurrentSearch, 'Reselecting the current Search result preserves page scroll and history');
  assert.equal(await tab.locator('.breadcrumb-search').evaluate(button => button === document.activeElement), true);
  await tab.locator('.breadcrumb-search').click();
  await tab.locator('#mobile-search').fill('');
  await tab.screenshot({ path: `${paths.reports}/mobile-browse.png` });
  const beforeClose = await pagePosition();
  await tab.locator('.browse-close').click();
  assert.equal(await tab.locator('#mobile-navigation').isVisible(), false);
  assert.deepEqual(await pagePosition(), beforeClose, 'Closing Search preserves page scroll and history');
  assert.equal(await tab.locator('.breadcrumb-search').evaluate(element => element === document.activeElement), true);
  // Breadcrumb pickers and the shared search index also work offline.
  gateway.setDisconnected(true);
  await context.setOffline(true);
  await tab.locator('.breadcrumb-chapter').click();
  const offlineChapters = tab.locator('[aria-labelledby=browse-tab-chapter]');
  await offlineChapters.locator('a').first().waitFor();
  assert.ok(await offlineChapters.locator('a').count() > 1);
  const offlineChapter = game === '5'
    ? offlineChapters.locator('a[href$="/home/home/"]')
    : offlineChapters.locator('a:not([aria-current])').first();
  const offlineDestination = origin + await offlineChapter.getAttribute('href');
  await offlineChapter.click();
  await tab.waitForURL(offlineDestination);
  if (game === '5') {
    await tab.locator('button.breadcrumb-chapter').waitFor();
    await tab.locator('.breadcrumb-entry, .breadcrumb-search').waitFor({ state: 'detached' });
  } else {
    await tab.locator('.breadcrumb-entry').waitFor();
  }
  await tab.goBack();
  await tab.waitForURL(origin + warrior);
  await tab.locator('.breadcrumb-entry').click();
  const offlineEntries = tab.locator('[aria-labelledby=browse-tab-entry] #mobile-article-results');
  const selectedEntry = offlineEntries.locator('a[aria-current="page"]');
  await checkEntryIcon(selectedEntry, portraitFor(warrior));
  assert.equal(await selectedEntry.getAttribute('href'), warrior);
  assert.equal(await selectedEntry.evaluate(link => {
    const row = link.getBoundingClientRect();
    const title = link.querySelector('span')!.getBoundingClientRect();
    return Math.abs((title.top - row.top) - (row.bottom - title.bottom)) < 1;
  }), true, 'The selected entry title is vertically centered in its highlight');
  assert.ok(await offlineEntries.locator('a:visible').count() > 1);
  await tab.keyboard.press('Escape');
  await tab.locator('.breadcrumb-search').click();
  await tab.locator('#mobile-search').fill('Settler');
  const settlerResult = tab.locator('#mobile-article-results a[href$="/units/unit-settler/"]');
  await checkEntryIcon(settlerResult, offlineUnits.find(item => item.path === 'units/unit-settler')!.portrait);
  await tab.locator('#mobile-search').press('ArrowDown');
  await tab.waitForFunction(() => {
    const first = [...document.querySelectorAll('#mobile-article-results a')].find(link => link.checkVisibility());
    return first === document.activeElement;
  });
  await tab.keyboard.press('Escape');
  assert.equal(await tab.locator('#mobile-navigation').isVisible(), false);
  assert.equal(await tab.locator('.breadcrumb-search').evaluate(element => element === document.activeElement), true);
  await tab.locator('.breadcrumb-search').click();
  assert.equal(await tab.locator('#mobile-search').inputValue(), 'Settler');
  await tab.locator('#mobile-search').press('ArrowDown');
  await tab.keyboard.press('Enter');
  await tab.waitForURL(/unit-settler\/$/);
  await searchPanel.waitFor({ state: 'hidden' });
  await expectArticleLanding();
  await tab.locator('.breadcrumb-search').click();
  assert.equal(await tab.locator('#mobile-search').inputValue(), 'Settler', 'Article navigation preserves the search query');
  await tab.locator('#mobile-search').fill('');
  await tab.waitForFunction(() => !document.querySelector('#mobile-article-results')?.classList.contains('searching'));
  assert.ok(await tab.locator('#mobile-article-results a[aria-current="page"]').count() > 0);
  gateway.setDisconnected(false);
  await context.setOffline(false);
  await tab.locator('#mobile-search').fill('Warrior');
  await tab.locator('.browse-close').click();
  await tab.locator('#edition').selectOption(profiles[1]);
  await tab.waitForURL(new RegExp(`/civilization/${game}/${profiles[1]}/en-US/`));
  assert.equal(await tab.locator('#mobile-navigation').isVisible(), false);
  await tab.locator('.breadcrumb-search').click();
  assert.equal(await tab.locator('#mobile-search').inputValue(), '', 'Edition changes reset the query');
  await tab.keyboard.press('Escape');
  if (paths.target === 'all' || game === '5') {
    const from = '/civilization/5/brave-new-world/en-US/';
    const to = '/civilization/5/base/en-US/';
    for (const article of ['units/unit-warrior/', 'units/unit-caravan/']) {
      await tab.goto(origin + from + article);
      await tab.locator('.breadcrumb-entry:enabled').waitFor();
      const editionSelect = tab.locator('#edition');
      await editionSelect.focus();
      await tab.evaluate(() => window.scrollTo(0, 24));
      assert.equal((await pagePosition()).scroll, 24);
      await editionSelect.selectOption('base');
      await tab.waitForURL(origin + to + 'units/unit-warrior/');
      await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal((await pagePosition()).scroll, 24, 'Switching editions preserves the page scroll');
      assert.equal(await editionSelect.evaluate(select => select === document.activeElement && select.getBoundingClientRect().bottom > 0), true,
        'Switching editions keeps the header selector visible and focused');
    }
  }
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.locator('.breadcrumb-search').click();
  await tab.locator('#mobile-search').fill('Warrior');
  await tab.setViewportSize({ width: 1440, height: 1000 });
  await tab.waitForFunction(() => document.activeElement?.id === 'search');
  assert.equal(await tab.locator('.rail').isVisible(), true);
  assert.equal(await tab.locator('#article-results').isVisible(), true);
  assert.equal(await tab.locator('.breadcrumb-search').isVisible(), false);
  assert.equal(await tab.locator('#search').inputValue(), 'Warrior');
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.waitForFunction(() => document.activeElement?.id === 'mobile-search');
  assert.equal(await tab.locator('#mobile-search').inputValue(), 'Warrior');
  await tab.locator('#mobile-search').fill('');
  await tab.locator('.browse-close').click();
  await tab.evaluate(() => window.scrollTo(0, 0));
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  checks.push('Mobile Entry and Search land at the article or keep scroll for the current entry, history restores scroll, and edition switching keeps the header in view');
  await tab.screenshot({ path: `${paths.reports}/mobile.png`, fullPage: true });
  for (const width of [320, 390, 580, 850]) {
    await tab.setViewportSize({ width, height: 844 });
    assert.equal(await tab.locator('#language').isVisible(), false, 'Mobile language selection lives in Settings');
    assert.equal(await tab.locator('.brand').isVisible(), false, 'Game and edition replace the mobile title');
    const chrome = await tab.evaluate(() => {
      const nav = document.querySelector('.chapter-nav')!;
      const button = document.querySelector('.settings-link')!.getBoundingClientRect();
      const gear = document.querySelector('.settings-link svg')!.getBoundingClientRect();
      const crest = document.querySelector('.brand-seal')!.getBoundingClientRect();
      const selectors = [...document.querySelectorAll<HTMLElement>('.header-selectors select')];
      return { fits: document.documentElement.scrollWidth <= innerWidth, navPadding: getComputedStyle(nav).paddingInline,
        button: [button.width, button.height], gear: gear.width,
        selectorsFit: selectors.every(select => {
          const box = select.getBoundingClientRect();
          const selected = select.querySelector(':scope > button');
          return box.left >= crest.right && box.right <= button.left && box.top >= button.top &&
            box.height >= 44 && getComputedStyle(select).borderWidth === '0px' &&
            (!selected || selected.scrollWidth <= selected.clientWidth);
        }),
        links: [...nav.querySelectorAll('a')].map(link => link.getBoundingClientRect().height) };
    });
    assert.equal(chrome.fits, true);
    assert.equal(chrome.selectorsFit, true, 'Borderless switching controls show their full values between the crest and Settings');
    assert.equal(chrome.navPadding, '0px');
    assert.deepEqual(chrome.button, [44, 44]);
    assert.equal(chrome.gear, 18);
    assert.ok(chrome.links.every(height => height === 44));
  }
  await tab.setViewportSize({ width: 320, height: 568 });
  await tab.locator('.settings-link').click();
  const settings = tab.getByRole('dialog');
  assert.ok(await settings.getByRole('heading', { name: 'Offline downloads', level: 3, exact: true }).isVisible());
  assert.ok(await settings.getByRole('combobox', { name: 'Language', exact: true }).isVisible());
  assert.equal(await settings.getByRole('heading', { name: 'Language', level: 3, exact: true }).evaluate(heading => {
    const language = getComputedStyle(heading);
    const downloads = getComputedStyle(document.getElementById('downloads-title')!);
    return language.font === downloads.font && language.color === downloads.color;
  }), true, 'Language and offline downloads use the same section heading style');
  assert.equal(await tab.locator('#settings-language').evaluate(select => {
    const icon = getComputedStyle(select, '::picker-icon').maskImage;
    return icon.startsWith('url(') && icon === getComputedStyle(document.querySelector('#edition')!, '::picker-icon').maskImage;
  }), true, 'Settings language uses the edition chevron');
  await tab.locator('#settings-language').selectOption(translatedLocale);
  await tab.waitForURL(new RegExp(translatedLocale));
  assert.equal(await tab.locator('#language').inputValue(), translatedLocale);
  assert.equal(await tab.locator('#edition > button').innerText(), await tab.locator('#edition option:checked').innerText());
  assert.equal(await tab.locator('.settings-dialog').isVisible(), true);
  await tab.locator('#settings-language').selectOption('en-US');
  await tab.waitForURL(/en-US/);
  await tab.setViewportSize({ width: 568, height: 320 });
  const dialogFits = await tab.locator('.settings-dialog').evaluate(dialog => {
    const box = dialog.getBoundingClientRect();
    const heading = dialog.querySelector('.settings-heading')!.getBoundingClientRect();
    const footer = dialog.querySelector('.settings-footer')!.getBoundingClientRect();
    return box.x >= 0 && box.y >= 0 && box.right <= innerWidth && box.bottom <= innerHeight
      && dialog.scrollWidth <= dialog.clientWidth && heading.bottom <= footer.top && footer.bottom <= box.bottom;
  });
  assert.equal(dialogFits, true, 'Settings actions remain reachable in short landscape viewports');
  await tab.keyboard.press('Escape');
  assert.equal(await tab.locator('.settings-link').evaluate(element => element === document.activeElement), true);
  await tab.setViewportSize({ width: 1440, height: 1000 });
  assert.equal(await tab.locator('#language').isVisible(), true);
  assert.equal(await tab.locator('#language').evaluate(select => {
    const icon = getComputedStyle(select, '::picker-icon').maskImage;
    return icon.startsWith('url(') && icon === getComputedStyle(document.querySelector('#edition')!, '::picker-icon').maskImage;
  }), true, 'Header language uses the edition chevron');
  assert.equal(await tab.locator('.brand').isVisible(), true);
  checks.push('Compact 44px mobile chapter targets without side padding, mobile Settings language switching, short landscape dialog and desktop language control');
  checks.push('Keyboard skip link and responsive layout');
  assert.deepEqual(errors, []);
  const report = { origin: previewOrigin, target: paths.target, version: library.version, browser: context.browser()!.version(), checks, transitionReleases, offlineEditions: cachesSummary, errors };
  writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
} finally {
  gateway.close();
  await context.close();
}
