import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { paths } from './build-target.ts';
import { href, type Catalog, type Library } from '../src/app/model.ts';
const origin = process.env.PROTOTYPE_ORIGIN ?? 'http://127.0.0.1:4420';
const directory = resolve(paths.reports, 'browser-profile'); rmSync(directory, { recursive: true, force: true }); mkdirSync(directory, { recursive: true });
const launch = () => chromium.launchPersistentContext(directory, { executablePath: process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, viewport: { width: 1440, height: 1000 } });
let context = await launch();
const errors: string[] = [], checks: string[] = [];
function observe(tab: import('playwright-core').Page) { tab.on('pageerror', error => { errors.push(error.message); console.error(error.message); }); tab.on('console', message => { if (/hydration|mismatch/i.test(message.text()) || message.type() === 'error' && !message.text().startsWith('Failed to load resource')) errors.push(message.text()); }); tab.setDefaultTimeout(15000); }
const game = paths.target === 'all' ? '7' : paths.target;
const profiles = { '5': ['brave-new-world', 'base'], '6': ['gathering-storm', 'standard'], '7': ['antiquity', 'exploration'] }[game];
const warrior = `/civilization/${game}/${profiles[0]}/en-US/units/unit-warrior/`;
const library: Library = JSON.parse(readFileSync(`${paths.client}/library.json`, 'utf8'));
const catalog: Catalog = JSON.parse(readFileSync(`${paths.client}/content/${library.version}/${game}/${profiles[1]}/en-US/catalog.json`, 'utf8'));
const units = catalog.sections.find(section => section.id === 'units')!.items;
const secondItem = units.find(item => item.path === 'units/unit-warrior') ?? units[0];
const [section, id] = secondItem.path.split('/');
const second = paths.target === 'all' ? '/civilization/5/brave-new-world/en-US/units/unit-caravan/' : href({ game, profile: profiles[1], locale: 'en-US', section, id });
const secondTitle = paths.target === 'all' ? 'Caravan' : secondItem.name;
const secondPack = { '5': 'Base', '6': 'Standard', '7': 'Exploration' }[game];
const removedPack = paths.target === 'all' ? 'Brave New World' : secondPack;
try {
  let tab = await context.newPage(); observe(tab);
  await tab.goto(origin); await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.evaluate(() => JSON.parse(document.getElementById('page-data')!.textContent!).library.version), library.version, 'Preview must serve the selected candidate');
  assert.equal(await tab.locator('.game-card').count(), paths.target === 'all' ? 3 : 1);
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  assert.equal(await tab.locator('h1').innerText(), 'Warrior');
  assert.equal(await tab.locator('#chapter').inputValue(), 'units');
  await tab.locator('.brand').evaluate(element => element.setAttribute('data-persistent', 'yes'));
  await tab.locator('#search').fill('no-matching-name-98374'); await tab.locator('.empty').waitFor();
  await tab.locator('#search').fill('Settler'); await tab.locator('.article-list a[href$="/units/unit-settler/"]').click();
  await tab.waitForURL(/unit-settler\/$/); assert.equal(await tab.locator('.brand').getAttribute('data-persistent'), 'yes');
  await tab.goBack(); await tab.waitForURL(/unit-warrior\/$/); await tab.goForward(); await tab.waitForURL(/unit-settler\/$/);
  const translatedLocale = game === '5' ? 'fr-FR' : 'zh-Hans-CN';
  await tab.locator('.language-menu summary').click(); await tab.locator(`.language-menu a[hreflang="${translatedLocale}"]`).click();
  await tab.waitForURL(new RegExp(translatedLocale)); assert.equal(await tab.locator('html').getAttribute('lang'), translatedLocale); if (game !== '5') assert.ok(!(await tab.title()).startsWith('Settler'));
  checks.push('Target game libraries; hydrated persistent shell, search, history and language switching');
  if (paths.target === 'all' || game === '6') {
    await tab.goto(origin + '/civilization/6/gathering-storm/en-US/units/unit-settler/'); await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('.facts').getByText('Production Cost', { exact: true }).waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('Movement'));
    await tab.locator('.editions a').filter({ hasText: /^Standard$/ }).click(); await tab.waitForURL(/6\/standard\/en-US\/units\/unit-settler\/$/);
    await tab.locator('#chapter').selectOption('units');
    assert.ok((await tab.locator('.article-list small').allTextContents()).every(value => value === 'Units'));
    checks.push('VI native ordered facts and ruleset variants; chapter filtering');
    await tab.goto(origin + '/civilization/6/standard/en-US/technologies/tech-pottery/'); await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.locator('.facts a[href$="/buildings/building-granary/"]').waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('Granary'));
    checks.push('VI icon-only unlock rows retain visible names and destination links');
  }
  if (paths.target === 'all' || game === '5') {
    await tab.goto(origin + '/civilization/5/brave-new-world/en-US/units/unit-caravan/'); await tab.locator('[data-hydrated="true"]').waitFor();
    assert.ok((await tab.locator('.facts').innerText()).includes('75'));
    await tab.locator('.notice').first().waitFor(); assert.equal(await tab.locator('.facts img').evaluate((image: HTMLImageElement) => image.naturalWidth), 256);
    checks.push('V Brave New World text, static facts and verified portrait; explicit data coverage notice');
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
  async function install(path: string) {
    const installedCount = await tab.locator('.downloads li').count();
    await tab.goto(origin + path); await tab.locator('[data-hydrated="true"]').waitFor();
    await tab.waitForFunction(async () => !!(await navigator.serviceWorker.ready).active);
    const size = tab.getByRole('button', { name: 'Check download size', exact: true }); await size.waitFor(); await size.click();
    await tab.getByRole('button', { name: 'Save this edition', exact: true }).click();
    await tab.waitForFunction(async (id) => (await (await caches.open('civilopedia-editions-v1')).keys()).some(key => new URL(key.url).pathname.endsWith(id)), path.split('/').slice(2, 5).join('/'), { timeout: 120000 });
    await tab.locator('.downloads li').nth(installedCount).waitFor({ timeout: 120000 });
  }
  await install(warrior);
  await install(second);
  assert.equal(await tab.locator('.downloads li').count(), 2);
  const cachesSummary = await tab.evaluate(async () => {
    const registry = await caches.open('civilopedia-editions-v1'), descriptors = await Promise.all((await registry.keys()).map(async key => (await registry.match(key))!.json()));
    const editions = await Promise.all(descriptors.map(async entry => { const urls = (await (await caches.open(entry.cache)).keys()).map(key => new URL(key.url).pathname); return { id: entry.id, files: urls.length, html: urls.filter(url => url.endsWith('.html') || url.startsWith('/civilization/')).length }; }));
    return editions;
  });
  assert.ok(cachesSummary.every(pack => pack.html === 0));
  await context.close(); context = await launch(); await context.setOffline(true);
  tab = await context.newPage(); observe(tab);
  await tab.goto(origin + warrior); await tab.locator('h1').filter({ hasText: /^Warrior$/ }).waitFor();
  await tab.locator('#search').fill('Settler'); await tab.locator('.article-list a[href$="/units/unit-settler/"]').click(); await tab.waitForURL(/unit-settler\/$/);
  await tab.goto(origin + second); await tab.getByRole('heading', { level: 1, name: secondTitle, exact: true }).waitFor();
  const offlineImages = tab.locator('.facts img, .portrait img');
  if (await offlineImages.count()) assert.ok(await offlineImages.first().evaluate((image: HTMLImageElement) => image.naturalWidth > 0));
  await tab.locator('.downloads li').filter({ hasText: removedPack }).getByRole('button', { name: 'Remove', exact: true }).click();
  await tab.locator('.downloads li').filter({ hasText: removedPack }).waitFor({ state: 'detached' });
  await tab.close(); tab = await context.newPage(); observe(tab);
  await tab.goto(origin + second);
  try { await tab.locator('[role="alert"]').waitFor(); }
  catch (error) {
    console.error(await tab.evaluate(async () => ({ online: navigator.onLine, boot: JSON.parse(document.getElementById('page-data')!.textContent!).offline, title: document.querySelector('h1')?.textContent, text: document.body.innerText.slice(-1500), installed: await Promise.all((await (await caches.open('civilopedia-editions-v1')).keys()).map(async key => (await (await caches.open('civilopedia-editions-v1')).match(key))!.json())) })));
    throw error;
  }
  await tab.goto(origin + warrior); await tab.locator('h1').filter({ hasText: /^Warrior$/ }).waitFor();
  checks.push('Offline packs contain no article HTML; deep links, search and artwork survive browser restart; removal preserves another edition');
  await context.setOffline(false);
  await tab.goto(origin + warrior); await tab.locator('[data-hydrated="true"]').waitFor();
  await tab.keyboard.press('Tab'); await tab.keyboard.press('Enter');
  assert.equal(await tab.locator('#article-title').evaluate(element => element === document.activeElement), true);
  await tab.locator('#article-title').evaluate((element: HTMLElement) => element.blur());
  await tab.evaluate(() => { history.replaceState(history.state, '', location.pathname); window.scrollTo(0, 0); });
  await tab.screenshot({ path: `${paths.reports}/desktop.png`, fullPage: true });
  await tab.setViewportSize({ width: 390, height: 844 }); assert.equal(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.equal(await tab.locator('.masthead').count(), 1);
  await tab.evaluate(() => window.scrollTo(0, 0));
  await tab.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await tab.screenshot({ path: `${paths.reports}/mobile.png`, fullPage: true });
  checks.push('Keyboard skip link and responsive layout');
  assert.deepEqual(errors, []);
  const report = { target: paths.target, version: library.version, browser: context.browser()!.version(), checks, offlineEditions: cachesSummary, errors };
  writeFileSync(`${paths.reports}/browser-report.json`, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
} finally { await context.close(); }
