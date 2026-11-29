import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { paths } from '../build/target.ts';
import { civ5PageRoute } from '../data/civ5/adapter.ts';
import type { Page } from '../../src/app/model.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const routes: string[] = read(`${paths.generated}/routes.json`);
const portraits = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/artwork.json`).portraits]));
const coverage = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/audit.json`)]));
const profiles = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/content.json`)]));
const sources = Object.fromEntries(Object.entries(profiles).map(([id, inventory]) => [
  id, new Map<string, any>(inventory.pages.map((entry: any) => [civ5PageRoute(entry).path, entry])),
]));
const strings = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
const checkedImages = new Map<string, string>();
let articles = 0, chapters = 0, artwork = 0, fallbackPages = 0, nativePanels = 0;
for (const path of routes.filter(path => path.startsWith('/civilization/5/'))) {
  const html = readFileSync(resolve(paths.client, '.' + path, 'index.html'), 'utf8');
  const page: Page = JSON.parse(html.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)![1]);
  assert.match(html, /<meta\b[^>]*name="robots"[^>]*content="noindex"/);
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
  for (const text of strings({ title: article.title, chapters: article.chapters, quotes: article.quotes, facts: article.facts })) assert.doesNotMatch(text, /\[(?:LINK[=:]|[\\/]+LINK|ENDLINK)/i, `Unrendered link markup: ${path}`);
  const game = page.library.games.find(game => game.id === '5');
  assert.equal(game?.profiles.find(profile => profile.id === route.profile)?.status, 'pilot', path);
  if (coverage[route.profile].locales[route.locale.replaceAll('-', '_')].missingKeys.length === 0) assert.ok(!article.notices.some(text => text.includes('English fallback')), `Unexpected fallback in complete locale: ${path}`);
  if (article.notices.some(text => text.includes('English fallback'))) fallbackPages++;
  const request = portraits[route.profile][source.key];
  if (request) {
    assert.ok(article.portrait, path);
    const imagePath = resolve(paths.client, '.' + article.portrait.src);
    if (!checkedImages.has(imagePath)) checkedImages.set(imagePath, createHash('sha256').update(readFileSync(imagePath)).digest('hex'));
    assert.equal(checkedImages.get(imagePath), request.src.split('/')[1].split('.')[0], path);
    artwork++;
  }
  articles++; chapters += article.chapters.length;
}
assert.equal(articles, Object.values(profiles).reduce((count: number, inventory: any) => count + inventory.pageCount * 5, 0));
const report = { articles, chapters, nativePanels, artwork, fallbackPages, unresolvedTokens: 0, preview: true, noindex: true };
writeFileSync(`${paths.reports}/civ5-pages.json`, JSON.stringify(report, null, 2) + '\n');
console.log(report);
