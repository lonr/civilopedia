import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { parseRoute, profileFor, href, catalogVariantPath, packId, pageLocale, parseHomeLocale, siteMessagesPath, thirdPartyNotices, type Article, type Page, type Pack, type Library, type Catalog, type UiStrings } from '../../src/app/model.ts';
import { pageMetadata } from '../../src/app/page-metadata.ts';
import { chapterFiles } from '../../src/app/chapter-files.ts';
import { downloadRoutes } from '../../src/offline/packs.ts';
import { libraryPath, restorePage } from '../../src/app/page-data.ts';
import { paths, workerId, renderedRoutes } from '../build/target.ts';
import { assertInlineIcons } from '../data/inline-icons.ts';
const [artifact = paths.client, ...extra] = process.argv.slice(2);
assert.equal(extra.length, 0, 'Expected at most one client artifact directory');
const root = resolve(artifact);
const library: Library = JSON.parse(readFileSync(`${paths.public}/library.json`, 'utf8'));
const siteMessages: Record<string, UiStrings> = JSON.parse(readFileSync(resolve(root, '.' + siteMessagesPath(library.version)), 'utf8'));
const inventory: string[] = JSON.parse(readFileSync(`${paths.generated}/routes.json`, 'utf8'));
const routes = renderedRoutes(inventory);
assert.ok(library.games.length > 0);
if (workerId) {
  assert.equal(artifact, paths.client);
  assert.deepEqual(library.games.map(game => game.id).sort(), ['5', '6', '7']);
  assert.equal(library.site, 'https://civilopedia.app');
  assert.equal(library.noindex, false);
  assert.ok(routes.length && (workerId === 'core' || routes.some(path => parseRoute(path))), 'Empty Worker');
}
if (library.gameVersions) {
  for (const game of library.games)
    assert.deepEqual(JSON.parse(readFileSync(root + libraryPath(library, game.id), 'utf8')), library, 'Incorrect page library');
}
const headers = readFileSync(resolve(root, '_headers'), 'utf8');
const globalHeaders = headers.split(/^\/(?!\*)/m)[0];
assert.equal(/^  X-Robots-Tag: noindex$/m.test(globalHeaders), library.noindex);

assert.ok(paths.target === 'all' || library.games.length === 1 && library.games[0].id === paths.target, 'Wrong build target');
assert.deepEqual(JSON.parse(readFileSync(resolve(root, 'library.json'), 'utf8')), library);
const expected = new Set(inventory);
const deployedFiles = new Set<string>();
function walk(path: string) {
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const file = resolve(path, entry.name);
    if (entry.isDirectory()) {
      walk(file);
    } else {
      assert.ok(entry.isFile(), `Unexpected non-regular deployed file: ${file}`);
      deployedFiles.add(file);
    }
  }
}
walk(root);
const files = [...deployedFiles];
const expectedPacks: Pack[] = JSON.parse(readFileSync(`${paths.generated}/packs.json`, 'utf8'));
assert.deepEqual(expectedPacks.map(pack => pack.id).sort(), library.games.flatMap(game => game.profiles.flatMap(profile => profile.locales.map(locale => [game.id, profile.id, locale.id].join('/')))).sort());
const permitted = new Set(routes.map(route => resolve(root, '.' + route, 'index.html')));
for (const inventory of ['public-files', 'compiler-files', 'shell-files']) {
  const names: string[] = JSON.parse(readFileSync(`${paths.generated}/${inventory}.json`, 'utf8'));
  for (const name of names) permitted.add(resolve(root, './' + name));
}
const packs = expectedPacks.map(expectedPack => {
  const manifest = resolve(root, `content/${library.version}/${expectedPack.id}/pack.json`);
  const pack: Pack = JSON.parse(readFileSync(manifest, 'utf8'));
  assert.deepEqual(pack, expectedPack, `Incorrect deployed manifest: ${manifest}`);
  permitted.add(manifest);
  for (const asset of pack.assets) permitted.add(resolve(root, '.' + asset.url));
  return pack;
});
for (const file of files) assert.ok(permitted.delete(file), `Unexpected deployed file: ${file}`);
assert.equal(permitted.size, 0, `Missing deployed file: ${permitted.values().next().value}`);
assert.equal(readFileSync(root + thirdPartyNotices, 'utf8'), readFileSync(paths.generated + thirdPartyNotices, 'utf8'),
  'Deployed third-party notices differ from the client bundle notices');
const worker = readFileSync(resolve(root, 'sw.js'), 'utf8');
assert.ok(worker.includes(`const RELEASE = '${library.version}';`), 'Service worker release mismatch');
const shellAssets: string[] = JSON.parse(worker.match(/^const SHELL_ASSETS = (.*);$/m)?.[1] ?? '[]');
assert.ok(shellAssets.includes(thirdPartyNotices), 'Third-party notices missing from the offline shell');
if (paths.target !== 'all') {
  for (const route of routes) assert.ok(!parseRoute(route) || parseRoute(route)!.game === paths.target);
  for (const file of files) {
    const relative = file.slice(root.length);
    const game = relative.match(/^\/(?:civilization|media)\/([567])\//)?.[1] ?? relative.match(/^\/content\/[^/]+\/([567])\//)?.[1];
    if (game) assert.equal(game, paths.target, relative);
  }
}
const html = files.filter(file => file.endsWith('.html')); assert.equal(html.length, routes.length + 1);
const siteLocaleIds = new Set(Object.keys(siteMessages));
let largestHTMLBytes = 0, htmlBytes = 0;
const selfCanonicalPaths = new Set<string>();
const canonicalTargets = new Map<string, string>();
const alternateTargets = new Map<string, Set<string>>();
for (const path of routes) {
  const text = readFileSync(resolve(root, '.' + path, 'index.html'), 'utf8');
  largestHTMLBytes = Math.max(largestHTMLBytes, Buffer.byteLength(text)); htmlBytes += Buffer.byteLength(text);
  const serialized = text.match(/<script[^>]*id="page-data"[^>]*>([\s\S]*?)<\/script>/)?.[1]; assert.ok(serialized, path);
  const data = JSON.parse(serialized);
  const page: Page = data.route ? restorePage(data, library) : data;
  if (page.route) {
    assert.ok(!data.library && !text.includes(library.version), 'Embedded global release in ' + path);
    assert.ok(text.includes('as="fetch" href="' + data.libraryPath + '"'), 'Missing library preload in ' + path);
  }
  if (page.article) assertInlineIcons(page.article, path);
  assert.doesNotMatch(text, /<span\b[^>]*\bdata-missing-icon=/, `Rendered missing icon: ${path}`);
  assert.equal(page.library.version, library.version, path); assert.equal(page.status, 200);
  assert.deepEqual(page.route, parseRoute(path));
  if (!page.route && path !== '/' && path !== '/offline/') {
    assert.equal(page.homeLocale, parseHomeLocale(path, siteLocaleIds), path);
  }
  assert.equal((text.match(/<h1\b/g) ?? []).length, 1);
  assert.doesNotMatch(text.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? '', /<!--/);
  assert.equal(text.match(/<html\b[^>]*lang="([^"]+)"/)?.[1], pageLocale(page));
  if (page.route?.id) { assert.equal(page.article?.path, page.route.section + '/' + page.route.id); assert.ok(page.article?.title); }
  else if (page.route?.section) assert.ok(page.overview?.summaries, `Missing chapter overview: ${path}`);
  const noindex = library.noindex || page.offline === true || (page.route && profileFor(library, page.route)?.status === 'pilot') || false;
  assert.equal(/<meta\b[^>]*name="robots"[^>]*content="noindex"/.test(text), noindex, path);
  if (page.article && page.route) for (const box of page.article.facts) for (const row of box.rows) {
    for (const target of [row.target, ...(row.links ?? []).map(link => link.target)].filter((path): path is string => !!path)) {
      const [section, id] = target.split('/'); assert.ok(expected.has(href({ ...page.route, section, id })), `Broken native fact link: ${path} -> ${target}`);
    }
  }
  const meta = pageMetadata(page);
  if (library.site && !library.noindex && path !== '/offline/') {
    assert.ok(meta.canonical && text.includes(`rel="canonical" href="${meta.canonical}"`), `Missing canonical: ${path}`);
    const canonicalPathname = new URL(meta.canonical).pathname;
    assert.ok(expected.has(canonicalPathname), `Broken canonical target: ${path} -> ${meta.canonical}`);
    if (canonicalPathname === path) selfCanonicalPaths.add(path);
    else canonicalTargets.set(path, canonicalPathname);
    if (meta.alternates.length) {
      alternateTargets.set(path, new Set(meta.alternates.map(alt => new URL(alt.url).pathname)));
    }
    assert.ok(text.includes('type="application/ld+json"'), `Missing JSON-LD: ${path}`);
  }
  for (const match of text.matchAll(/(?:src|href)="(\/(?:media|assets|icons)\/[^"?#]+)"/g)) {
    assert.ok(deployedFiles.has(resolve(root, '.' + match[1])), `Missing deployed HTML asset: ${path} -> ${match[1]}`);
  }
}
if (library.site && !library.noindex) {
  for (const [source, target] of canonicalTargets) {
    assert.ok(selfCanonicalPaths.has(target), `Non-canonical canonical target (chain): ${source} -> ${target}`);
  }
  for (const [source, targets] of alternateTargets) {
    assert.ok(selfCanonicalPaths.has(source), `Non-canonical page emits hreflang: ${source}`);
    for (const target of targets) {
      assert.ok(selfCanonicalPaths.has(target), `Hreflang targets non-canonical page: ${source} -> ${target}`);
      assert.ok(alternateTargets.get(target)?.has(source), `Non-reciprocal hreflang: ${source} -> ${target}`);
    }
  }
}
const checked = new Map<string, { bytes: number; sha256: string }>();
const thumbnails = new Map<string, string>();
for (const pack of packs) {
  assert.equal(pack.version, library.version); let bytes = 0;
  const assetUrls = new Set<string>();
  for (const asset of pack.assets) {
    assert.ok(!assetUrls.has(asset.url), `Duplicate asset URL in offline pack: ${pack.id} (${asset.url})`);
    assetUrls.add(asset.url);
    assert.match(asset.url, /^\/(?:content|media)\//); assert.ok(!asset.url.endsWith('.html'));
    if (!checked.has(asset.url)) { const data = readFileSync(resolve(root, '.' + asset.url)); checked.set(asset.url, { bytes: data.length, sha256: createHash('sha256').update(data).digest('hex') }); }
    assert.deepEqual(checked.get(asset.url), { bytes: asset.bytes, sha256: asset.sha256 }); bytes += asset.bytes;
  }
  assert.equal(bytes, pack.bytes);
  const [game, profile, locale] = pack.id.split('/');
  const content = new Set([...assetUrls].filter(url => url.startsWith('/content/')));
  function readContent(file: string) {
    const url = `/content/${library.version}/${pack.id}/${file}`;
    assert.ok(content.delete(url), `Missing or reused content in offline pack: ${url}`);
    return JSON.parse(readFileSync(resolve(root, '.' + url), 'utf8'));
  }
  const catalog: Catalog = readContent('catalog.json');
  const inventory = library.games.find(row => row.id === game)!.profiles.find(row => row.id === profile)!;
  const native = inventory.locales.find(option => option.id === locale)?.ui;
  const messages = siteMessages[locale];
  assert.ok(messages, `Missing website translations: ${locale}`);
  assert.deepEqual(catalog.messages, { ...messages, brand: native?.brand || messages.brand, ruleset: native?.ruleset || messages.ruleset });
  assert.equal(catalog.sections.reduce((n, section) => n + section.items.length, 0), inventory.articles);
  for (const section of catalog.sections) {
    assert.ok(section.icon, `Missing native chapter icon: ${pack.id}/${section.id}`);
    assert.ok(assetUrls.has(section.icon.src), `Chapter artwork missing from offline pack: ${pack.id}/${section.id}`);
    assert.equal(section.count, section.items.length, `Wrong chapter count: ${pack.id}/${section.id}`);
    const size = section.groupSize ?? section.items.length;
    assert.ok(Number.isSafeInteger(size) && size > 0 && size <= section.items.length, `Invalid group size: ${pack.id}/${section.id}`);
    const articles: Record<string, Article> = {};
    for (const [index, file] of chapterFiles(section).entries()) {
      const group: Record<string, Article> = readContent(file);
      const paths = section.items.slice(index * size, (index + 1) * size).map(item => item.path);
      assert.deepEqual(Object.keys(group), paths, `Wrong chapter group contents: ${pack.id}/${file}`);
      Object.assign(articles, group);
    }
    const useThumbnails = game !== '7' || ['buildings', 'wonders', 'improvements'].includes(section.id);
    for (const item of section.items) {
      const [chapter, id] = item.path.split('/');
      assert.equal(articles[item.path]?.path, item.path, `Wrong article: ${pack.id}/${item.path}`);
      assert.ok(expected.has(href({ game: catalog.game, profile, locale, section: chapter, id })));
      const detail = articles[item.path].portrait, thumbnail = item.portrait;
      const label = pack.id + '/' + item.path;
      if (!useThumbnails || !detail) assert.deepEqual(thumbnail, detail, 'Wrong catalog portrait: ' + label);
      else {
        assert.ok(thumbnail?.cell && thumbnail.width && thumbnail.height, 'Missing thumbnail: ' + label);
        const { cell, x, y, width, height } = thumbnail;
        assert.equal(cell, game === '5' ? 80 : 64, label);
        assert.ok(x !== undefined && y !== undefined && x >= 0 && y >= 0 && x % cell === 0 && y % cell === 0
          && x + cell <= width && y + cell <= height, 'Invalid thumbnail crop: ' + label);
        assert.notEqual(thumbnail.src, detail.src, 'Full-size sheet used for thumbnail: ' + label);
        const key = JSON.stringify(detail);
        if (!thumbnails.has(key)) thumbnails.set(key, JSON.stringify(thumbnail));
        assert.equal(thumbnails.get(key), JSON.stringify(thumbnail), 'Inconsistent thumbnail across editions: ' + label);
      }
      for (const image of [thumbnail, detail]) if (image) {
        assert.ok(assetUrls.has(image.src), 'Portrait missing from offline pack: ' + label);
      }
      for (const image of articles[item.path].portraitChoices ?? []) {
        assert.ok(assetUrls.has(image.src), `Home portrait missing from offline pack: ${pack.id}/${item.path}`);
      }
      for (const variant of Object.keys(item.variants)) {
        const path = catalogVariantPath(item, variant);
        assert.ok(path, `Invalid catalog variant: ${pack.id}/${item.path} -> ${variant}`);
        const [section, id, extra] = path.split('/');
        assert.ok(section && id && extra === undefined && expected.has(href({ game: catalog.game, profile: variant, locale, section, id })),
          `Missing catalog variant destination: ${pack.id}/${item.path} -> ${variant}/${path}`);
      }
    }
  }
  assert.equal(content.size, 0, `Unexpected offline content: ${content.values().next().value}`);
}
assert.deepEqual(Object.keys(library.downloads).sort(), packs.map(pack => pack.id).sort());
for (const pack of packs) {
  const route = parseRoute('/civilization/' + pack.id + '/')!;
  const selected = downloadRoutes(library, route).map(target => packs.find(pack => pack.id === packId(target))!);
  assert.deepEqual(library.downloads[pack.id], {
    files: selected.reduce((sum, pack) => sum + pack.assets.length, 0),
    bytes: selected.reduce((sum, pack) => sum + pack.bytes, 0),
  }, `Incorrect build-time download summary: ${pack.id}`);
}
assert.ok(files.every(file => !/\.(?:tsx?|map|sqlite|db)$/.test(file)), 'Build-only content is deployed');
assert.ok(!files.some(file => file.includes('/server/')));
let totalBytes = 0, largestFileBytes = 0, javascriptBytes = 0, javascriptGzipBytes = 0;
for (const file of files) {
  const { size } = statSync(file);
  totalBytes += size;
  largestFileBytes = Math.max(largestFileBytes, size);
  if (file.endsWith('.js') && !file.endsWith('/sw.js')) {
    javascriptBytes += size;
    javascriptGzipBytes += gzipSync(readFileSync(file)).length;
  }
}
const inventories = Object.fromEntries(library.games.flatMap(game => game.profiles.map(profile => [`${game.id}/${profile.id}`, profile.articles])));
const report = {
  target: paths.target, workerId, version: library.version, inventories, htmlPages: html.length, files: files.length,
  contentJSON: files.filter(file => file.includes('/content/') && file.endsWith('.json')).length,
  mediaFiles: files.filter(file => file.includes('/media/')).length,
  offlinePacks: packs.length, htmlBytes, totalBytes, largestHTMLBytes, largestFileBytes,
  javascriptBytes, javascriptGzipBytes,
};
mkdirSync(paths.reports, { recursive: true }); writeFileSync(`${paths.reports}/build-report.json`, JSON.stringify(report, null, 2) + '\n'); console.log(JSON.stringify(report, null, 2));
