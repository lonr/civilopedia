import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import requiredLocales from '../../src/lib/required-locales.json' with { type: 'json' };
import { paths } from '../build/target.ts';
import { civ5PageRoute } from '../data/civ5/adapter.ts';
import type { Page } from '../../src/app/model.ts';
import type { Artwork } from '../../src/lib/game-data.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const routes: string[] = read(`${paths.generated}/routes.json`);
const civ5Routes = routes.filter(path => path.startsWith('/civilization/5/'));
const library: Page['library'] = read(`${paths.client}/library.json`);
assert.ok(library.games.find(game => game.id === '5')?.profiles.every(profile => profile.status === 'verified'));
if (!library.noindex) {
  const index = readFileSync(`${paths.client}/sitemap.xml`, 'utf8');
  const urls = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(([, url]) =>
    [...readFileSync(resolve(paths.client, '.' + new URL(url).pathname), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, location]) => location));
  assert.deepEqual(urls.filter(url => url.startsWith(`${library.site}/civilization/5/`)).sort(), civ5Routes.map(path => library.site + path).sort());
}
const portraits = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, (read(`data/civ5/profiles/${id}/artwork.json`) as Artwork).portraits]));
const coverage = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/audit.json`)]));
const profiles = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/content.json`)]));
const sources = Object.fromEntries(Object.entries(profiles).map(([id, inventory]) => [
  id, new Map<string, any>(inventory.pages.map((entry: any) => [civ5PageRoute(entry).path, entry])),
]));
const strings = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const checkedImages = new Map<string, string>();
let articles = 0, chapters = 0, artwork = 0, homePages = 0, fallbackPages = 0, nativePanels = 0;
for (const path of civ5Routes) {
  const html = readFileSync(resolve(paths.client, '.' + path, 'index.html'), 'utf8');
  const page: Page = JSON.parse(html.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)![1]);
  assert.equal(/<meta\b[^>]*name="robots"[^>]*content="noindex"/.test(html), library.noindex, path);
  if (!page.article) continue;
  const route = page.route!, article = page.article;
  const source = sources[route.profile].get(article.path);
  assert.ok(source, path);
  assert.equal(article.chapters.length, source.chapters.length, path);
  assert.equal(article.facts.length, source.nativeSidebar.length, path);
  nativePanels += article.facts.length;
  assert.ok(article.chapters.length > 0, path);
  assert.ok(article.title.trim(), path);
  assert.ok(article.chapters.every(chapter => chapter.paragraphs.every(text => text.trim())), `Empty resolved prose: ${path}`);
  assert.ok(!article.notices.some(text => text.includes('source text keys are unavailable')), path);
  for (const text of strings({ title: article.title, chapters: article.chapters, quotes: article.quotes, facts: article.facts })) assert.doesNotMatch(text, /TXT_KEY_|\{[^}]+\}|\[TAB\]|\[NEWLINE(?=\s)/, path);
  for (const text of strings({ title: article.title, chapters: article.chapters, quotes: article.quotes, facts: article.facts })) assert.doesNotMatch(text, /\[(?:LINK(?:[=:]|\])|[\\/]+LINK|END ?LINK)/i, `Unrendered link markup: ${path}`);
  const game = page.library.games.find(game => game.id === '5');
  assert.equal(game?.profiles.find(profile => profile.id === route.profile)?.status, 'verified', path);
  if (coverage[route.profile].locales[route.locale.replaceAll('-', '_')].missingKeys.length === 0) assert.ok(!article.notices.some(text => text.includes('English fallback')), `Unexpected fallback in complete locale: ${path}`);
  if (article.notices.some(text => text.includes('English fallback'))) fallbackPages++;
  const profileArt = portraits[route.profile];
  if (source.section === 'home') {
    assert.equal(article.quotes.length, 1, path);
    assert.ok(article.quotes[0].text.trim(), path);
    assert.ok(article.portrait, path);
    const portrait = html.indexOf('class="article-portrait"');
    const quote = html.indexOf('<blockquote>');
    // Mobile visual order is checked in the browser. The sidebar follows the prose in the DOM.
    const body = html.indexOf('class="article-copy article-body"');
    const sidebar = html.indexOf('class="article-sidebar"');
    assert.ok(body >= 0 && body < sidebar && sidebar < portrait && portrait < quote, path);
    if (source.portraitCandidates) {
      const expected = new Set(source.portraitCandidates.map((key: string) => {
        const { src, ...geometry } = profileArt[key];
        return JSON.stringify([src.split('/')[1].split('.')[0], geometry]);
      }));
      assert.ok(article.portraitChoices && article.portraitChoices.length > 1, path);
      assert.deepEqual(new Set(article.portraitChoices.map(({ src, ...geometry }) =>
        JSON.stringify([src.split('/').at(-1)!.split('.')[0], geometry]))), expected, path);
    }
    homePages++;
  }
  const request = profileArt[source.portraitCandidates?.[0] ?? source.key];
  if (request) {
    assert.ok(article.portrait, path);
    const { src, ...geometry } = article.portrait;
    const { src: expectedSrc, ...expectedGeometry } = request;
    assert.deepEqual(geometry, expectedGeometry, `Portrait geometry: ${path}`);
    const imagePath = resolve(paths.client, '.' + src);
    if (!checkedImages.has(imagePath)) checkedImages.set(imagePath, createHash('sha256').update(readFileSync(imagePath)).digest('hex'));
    assert.equal(checkedImages.get(imagePath), expectedSrc.split('/')[1].split('.')[0], path);
    if (expectedGeometry.cell !== undefined) {
      const { x, y, cell, width, height } = expectedGeometry;
      const rendered = html.match(/<figure\b[^>]*\bclass="article-portrait"[^>]*>\s*(<svg\b[^>]*>)\s*(<image\b[^>]*>)/);
      assert.ok(rendered, `Missing rendered portrait sprite: ${path}`);
      assert.equal(rendered[1].match(/\bviewBox="([^"]*)"/)?.[1], `${x} ${y} ${cell} ${cell}`, `Portrait SVG viewBox: ${path}`);
      assert.equal(rendered[2].match(/\bhref="([^"]*)"/)?.[1], src, `Portrait SVG image: ${path}`);
      assert.equal(rendered[2].match(/\bwidth="([^"]*)"/)?.[1], String(width), `Portrait SVG image width: ${path}`);
      assert.equal(rendered[2].match(/\bheight="([^"]*)"/)?.[1], String(height), `Portrait SVG image height: ${path}`);
    } else if (source.section === 'home') {
      const rendered = html.match(/<figure\b[^>]*\bclass="article-portrait"[^>]*>\s*<img\b[^>]*\bsrc="([^"]*)"/);
      assert.equal(rendered?.[1], src, `Fixed home portrait: ${path}`);
    }
    artwork++;
  }
  articles++; chapters += article.chapters.length;
}
assert.equal(articles, Object.values(profiles).reduce((count: number, inventory: any) => count + inventory.pageCount * requiredLocales['5'].length, 0));
assert.equal(fallbackPages, 0, 'Every supported Civ V locale must resolve without fallback');
const report = { articles, chapters, homePages, nativePanels, artwork, fallbackPages, unresolvedTokens: 0, noindex: library.noindex };
writeFileSync(`${paths.reports}/civ5-pages.json`, JSON.stringify(report, null, 2) + '\n');
console.log(report);
