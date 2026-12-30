import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import sharp, { type OutputInfo } from 'sharp';
import requiredLocales from '../../src/lib/required-locales.json' with { type: 'json' };
import { paths } from '../build/target.ts';
import { civ5PageRoute } from '../data/civ5/adapter.ts';
import type { Image, Page } from '../../src/app/model.ts';
import { restorePage } from '../../src/app/page-data.ts';
import { canonicalPathFor } from '../../src/app/page-metadata.ts';
import type { Artwork } from '../../src/lib/game-data.ts';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const routes: string[] = read(`${paths.generated}/routes.json`);
const civ5Routes = routes.filter(path => path.startsWith('/civilization/5/'));
const library: Page['library'] = read(`${paths.client}/library.json`);
assert.ok(library.games.find(game => game.id === '5')?.profiles.every(profile => profile.status === 'verified'));
const canonicalUrls: string[] = [];
const portraits = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, (read(`data/civ5/profiles/${id}/artwork.json`) as Artwork).portraits]));
const coverage = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/audit.json`)]));
const profiles = Object.fromEntries(['base', 'gods-and-kings', 'brave-new-world'].map(id => [id, read(`data/civ5/profiles/${id}/content.json`)]));
const sources = Object.fromEntries(Object.entries(profiles).map(([id, inventory]) => [
  id, new Map<string, any>(inventory.pages.map((entry: any) => [civ5PageRoute(entry).path, entry])),
]));
const strings = (value: unknown): string[] => typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(strings) : value && typeof value === 'object' ? Object.values(value).flatMap(strings) : [];
type Sprite = Required<Image>;
const crops = new Map<string, { original: Sprite; built: Sprite; path: string }>();
const checkedImages = new Set<string>();
function checkSprite(image: Image, path: string): asserts image is Sprite {
  const { x, y, cell, width, height } = image;
  assert.ok([x, y, cell, width, height].every(Number.isSafeInteger) && cell! > 0 &&
    x! >= 0 && y! >= 0 && x! + cell! <= width! && y! + cell! <= height!, `Invalid sprite geometry: ${path}`);
}
function imageBytes(src: string) {
  const bytes = readFileSync(src.startsWith('images/') ? resolve('data/civ5', src) : resolve(paths.client, '.' + src));
  assert.equal(basename(src), createHash('sha256').update(bytes).digest('hex') + '.webp', `Wrong image checksum: ${src}`);
  return bytes;
}
function checkPortrait(original: Image, built: Image, path: string) {
  assert.match(built.src, /^\/media\/5\/[a-f0-9]{64}\.webp$/, path);
  if (!original.cell) {
    assert.deepEqual(built, { ...original, src: '/media/5/' + basename(original.src) }, path);
    if (!checkedImages.has(built.src)) {
      imageBytes(built.src);
      checkedImages.add(built.src);
    }
    return;
  }
  checkSprite(original, path);
  checkSprite(built, path);
  assert.equal(built.cell, original.cell, `Portrait resolution: ${path}`);
  const key = JSON.stringify([original, built]);
  if (!crops.has(key)) crops.set(key, { original, built, path });
}

async function verifyCrops() {
  // Decode each sheet once across editions and locales. Visit the large native
  // sheets in sequence and release each buffer as soon as its last crop is read.
  const remaining = new Map<string, number>();
  for (const { original, built } of crops.values()) {
    for (const { src } of [original, built]) remaining.set(src, (remaining.get(src) ?? 0) + 1);
  }
  const decoded = new Map<string, { data: Buffer; info: OutputInfo }>();
  async function pixels({ src, width, height }: Sprite) {
    const image = decoded.get(src) ?? await sharp(imageBytes(src)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([image.info.width, image.info.height, image.info.channels], [width, height, 4], src);
    const uses = remaining.get(src)! - 1;
    remaining.set(src, uses);
    if (uses) decoded.set(src, image);
    else decoded.delete(src);
    return image.data;
  }
  let worstError = 0;
  for (const { original, built, path } of [...crops.values()].sort((a, b) => a.original.src.localeCompare(b.original.src))) {
    const source = await pixels(original), output = await pixels(built);
    let squaredError = 0, weight = 0;
    for (let row = 0; row < original.cell; row++) {
      let i = 4 * ((original.y + row) * original.width + original.x);
      let j = 4 * ((built.y + row) * built.width + built.x);
      for (let col = 0; col < original.cell; col++, i += 4, j += 4) {
        const alpha = source[i + 3];
        if (alpha !== output[j + 3]) assert.fail(`Portrait alpha changed at ${col},${row}: ${path}`);
        if (!alpha) continue;
        // WebP recompression can alter RGB values. Weight the visible error by opacity.
        for (let c = 0; c < 3; c++) squaredError += alpha * (source[i + c] - output[j + c]) ** 2;
        weight += 3 * alpha;
      }
    }
    const error = Math.sqrt(squaredError / weight);
    assert.ok(error <= 12, `Portrait RGB error ${error}: ${path}`);
    worstError = Math.max(worstError, error);
  }
  return worstError;
}
let articles = 0, chapters = 0, artwork = 0, homePages = 0, fallbackPages = 0, nativePanels = 0;
for (const path of civ5Routes) {
  const html = readFileSync(resolve(paths.client, '.' + path, 'index.html'), 'utf8');
  const page: Page = restorePage(JSON.parse(html.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)![1]), library);
  assert.equal(/<meta\b[^>]*name="robots"[^>]*content="noindex"/.test(html), library.noindex, path);
  if (!library.noindex && canonicalPathFor(page) === path) canonicalUrls.push(library.site + path);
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
    homePages++;
  }
  if (source.portraitCandidates) {
    // The V adapter retains the first occurrence of each native crop in order.
    const expected = new Map<string, Image>();
    for (const key of source.portraitCandidates) {
      const image = profileArt[key];
      assert.ok(image, `Missing candidate ${key}: ${path}`);
      expected.set(JSON.stringify(image), image);
    }
    const choices = article.portraitChoices;
    assert.ok(choices && choices.length > 1, path);
    assert.equal(choices.length, expected.size, path);
    assert.deepEqual(article.portrait, choices[0], path);
    [...expected.values()].forEach((image, index) => checkPortrait(image, choices[index], `${path} choice ${index}`));
  } else assert.equal(article.portraitChoices, undefined, path);
  const request = profileArt[source.portraitCandidates?.[0] ?? source.key];
  if (request) {
    assert.ok(article.portrait, path);
    checkPortrait(request, article.portrait, path);
    const { src, x, y, cell, width, height } = article.portrait;
    if (cell !== undefined) {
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
if (!library.noindex) {
  const index = readFileSync(`${paths.client}/sitemap.xml`, 'utf8');
  const urls = [...index.matchAll(/<loc>([^<]+)<\/loc>/g)].flatMap(([, url]) =>
    [...readFileSync(resolve(paths.client, '.' + new URL(url).pathname), 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, location]) => location));
  assert.deepEqual(urls.filter(url => url.startsWith(`${library.site}/civilization/5/`)).sort(), canonicalUrls.sort());
}
const maxPortraitRgbRmse = await verifyCrops();
const report = { articles, chapters, homePages, nativePanels, artwork, portraitCrops: crops.size, maxPortraitRgbRmse, fallbackPages, unresolvedTokens: 0, noindex: library.noindex };
writeFileSync(`${paths.reports}/civ5-pages.json`, JSON.stringify(report, null, 2) + '\n');
console.log(report);
