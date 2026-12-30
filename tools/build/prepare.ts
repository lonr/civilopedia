import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { gzipSync } from 'node:zlib';
import { loadDatasets, media as nativeMedia } from '../data/load.ts';
import { preparePortraits } from '../data/portrait-sheets.ts';
import { downloadRoutes } from '../../src/offline/packs.ts';
import { homeHref, href, libraryLocales, packId, pwaShortcutHref, pwaStartHref, siteMessagesPath, type Article, type Library, type Route, type Asset, type Pack } from '../../src/app/model.ts';
import { gameName, profileName } from '../../src/app/localization.ts';
import { chapterFiles, chapterGroupSize } from '../../src/app/chapter-files.ts';
import { siteLocales, siteLocaleSources } from '../data/site-locales.ts';
import { paths, removeDirectory } from './target.ts';
import { canonicalPathFor } from '../../src/app/page-metadata.ts';
import { libraryPath } from '../../src/app/page-data.ts';
import { gameVersion, readReleaseIcons, releaseVersion, renderHeaders } from './release.ts';
const start = performance.now();
// Watch-mode preparation is published only after the complete dataset validates.
const staging = process.argv.includes('--staging');
const root = resolve(staging ? `${paths.generated}/.next` : paths.public);
const datasets = await loadDatasets(paths.target);
const media = await preparePortraits(datasets, nativeMedia);
const icons = readReleaseIcons();
const site = process.env.SITE_URL ? new URL(process.env.SITE_URL) : null;
if (site && (site.pathname !== '/' || site.search || site.hash || site.username || site.password || !['http:', 'https:'].includes(site.protocol))) throw new Error('SITE_URL must be an HTTP(S) origin');
const noindex = process.env.SITE_NOINDEX !== '0';
if (!noindex && !site) throw new Error('An indexable build requires SITE_URL');
const version = releaseVersion([...datasets.flatMap(dataset => dataset.sources), ...siteLocaleSources, 'data/shared/wikipedia.json'], media.values(), icons, {
  target: paths.target, site: site?.origin ?? null, noindex,
});
const manifestLanguage = 'en-US';
const manifestDefault = siteLocales.get(manifestLanguage)!;
const library: Library = { downloads: {}, version, site: site?.origin ?? null, noindex, games: ['7', '6', '5'].flatMap(id => {
  const games = datasets.filter(dataset => dataset.game === id);
  // Expansions are newest first; VII Ages retain their progression order.
  if (id !== '7') games.reverse();
  if (!games.length) return [];
  const number = { '5': 'V', '6': 'VI', '7': 'VII' }[games[0].game];
  const name = manifestDefault.names.game.replace('{number}', number);
  const names = Object.fromEntries([...siteLocales].flatMap(([locale, source]) => {
    const label = source.names.game.replace('{number}', number);
    return label === name ? [] : [[locale, label]];
  }));
  return [{ id: games[0].game, name, names, profiles: games.map(({ profile, catalogs }) => {
    const paths = catalogs.map(catalog => catalog.sections.find(section => section.items.length)?.items[0].path ?? '');
    // Share the usual path and record only locale-specific differences in catalog order.
    const firstArticle = paths[0];
    return { ...profile, firstArticle, locales: profile.locales.map((locale, i) =>
      paths[i] === firstArticle ? locale : { ...locale, firstArticle: paths[i] }) };
  }) }];
}) };
removeDirectory(root); mkdirSync(root, { recursive: true });
function writeJson(path: string, text: string): Asset {
  const bytes = Buffer.from(text); const file = resolve(root, '.' + path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes);
  return { url: path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
const json = (path: string, value: unknown) => writeJson(path, JSON.stringify(value));
json(siteMessagesPath(version), Object.fromEntries([...siteLocales].map(([locale, source]) => [locale, source.messages])));
const homeRoutes = ['/', ...[...libraryLocales(library).keys()].filter(id => id !== 'en-US').map(homeHref)];
const routes = [...homeRoutes, '/offline/'];
const indexable = [...homeRoutes];
const packs: Pack[] = [];
for (const dataset of datasets) {
  for (const [index, catalog] of dataset.catalogs.entries()) {
    const route: Route = { game: dataset.game, profile: dataset.profile.id, locale: catalog.locale, section: '', id: '' };
    const prefix = `/content/${version}/${route.game}/${route.profile}/${route.locale}`;
    const addRoute = (target: Route, article: Article | null) => {
      const path = href(target);
      routes.push(path);
      if (dataset.profile.status !== 'pilot' && canonicalPathFor({ route: target, library, catalog, article, status: 200 }) === path)
        indexable.push(path);
    };
    const assets: Asset[] = [];
    const images = new Set<string>();
    for (const section of catalog.sections) if (section.icon) images.add(section.icon.src);
    for (const section of catalog.sections) {
      for (const item of section.items) if (item.portrait) images.add(item.portrait.src);
      addRoute({ ...route, section: section.id }, null);
      const entries = section.items.map(item => [item.path, dataset.articles[index].get(item.path)!] as const);
      const chapter = JSON.stringify(Object.fromEntries(entries));
      const stride = chapterGroupSize(entries.length, gzipSync(chapter, { level: 6 }).length);
      if (stride) section.groupSize = stride;
      for (const [group, file] of chapterFiles(section).entries()) {
        const text = stride ? JSON.stringify(Object.fromEntries(entries.slice(group * stride, (group + 1) * stride))) : chapter;
        assets.push(writeJson(prefix + '/' + file, text));
      }
      for (const [path, article] of entries) addRoute({ ...route, section: section.id, id: path.split('/')[1] }, article);
      for (const match of chapter.matchAll(/"src":"([^"\s]+)"/g)) images.add(match[1]);
    }
    assets.unshift(json(prefix + '/catalog.json', catalog));
    for (const url of images) { const file = media.get(url); if (!file) throw new Error('Unknown artwork: ' + url); assets.push({ url, bytes: file.bytes, sha256: file.sha256 }); }
    const game = library.games.find(game => game.id === route.game)!;
    const title = `${profileName(dataset.profile, route.locale)} · ${route.locale} · ${gameName(game, route.locale)}`;
    const pack: Pack = { id: packId(route), version, title, assets, bytes: assets.reduce((n, asset) => n + asset.bytes, 0) };
    json(prefix + '/pack.json', pack); packs.push(pack);
  }
}
// Summarize the same edition groups that Save installs (all three VII Ages).
const packsById = new Map(packs.map(pack => [pack.id, pack]));
for (const dataset of datasets) for (const locale of dataset.profile.locales) {
  const route: Route = { game: dataset.game, profile: dataset.profile.id, locale: locale.id, section: '', id: '' };
  const selected = downloadRoutes(library, route).map(target => packsById.get(packId(target))!);
  library.downloads[packId(route)] = {
    files: selected.reduce((sum, pack) => sum + pack.assets.length, 0),
    bytes: selected.reduce((sum, pack) => sum + pack.bytes, 0),
  };
}
const shared = releaseVersion(siteLocaleSources, [], icons, { target: paths.target, site: library.site, noindex });
library.gameVersions = Object.fromEntries(library.games.map(game => [game.id, gameVersion(shared, game, packs)]));
const pageLibraries = library.games.map(game => libraryPath(library, game.id));
for (const path of pageLibraries) json(path, library);
json('/library.json', library);
if (new Set(routes).size !== routes.length) throw new Error('Duplicate generated routes');
for (const file of media.values()) {
  const output = resolve(root, '.' + file.url);
  mkdirSync(dirname(output), { recursive: true });
  if ('source' in file) copyFileSync(file.source, output);
  else writeFileSync(output, file.data);
}
mkdirSync(resolve(root, 'icons'), { recursive: true });
for (const icon of icons) writeFileSync(resolve(root, '.' + icon.url), icon.bytes);
copyFileSync('public/social-preview.png', resolve(root, 'social-preview.png'));
function manifestTranslations(translate: (source: typeof manifestDefault, locale: string) => string) {
  return Object.fromEntries([...siteLocales].map(([locale, source]) => [locale, translate(source, locale)]));
}
const appNames = manifestTranslations(source => source.names.app);
const shortcuts = library.games.map(game => {
  // Static shortcut URLs cannot know the user's language; the app resolves it at launch.
  const url = pwaShortcutHref(game.id);
  return {
    name: manifestDefault.names.openGame.replace('{game}', game.name),
    name_localized: manifestTranslations((source, locale) => source.names.openGame.replace('{game}', gameName(game, locale))),
    short_name: game.name,
    short_name_localized: manifestTranslations((_, locale) => gameName(game, locale)),
    url,
  };
});
json('/manifest.webmanifest', {
  id: '/', lang: manifestLanguage, start_url: pwaStartHref, scope: '/', display: 'standalone',
  launch_handler: { client_mode: ['focus-existing', 'auto'] },
  name: manifestDefault.names.app, name_localized: appNames,
  short_name: manifestDefault.names.app, short_name_localized: appNames,
  description: manifestDefault.messages.metaDescription,
  description_localized: manifestTranslations(source => source.messages.metaDescription),
  background_color: '#061A2D', theme_color: '#061A2D',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: '/icons/icon-maskable-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts,
});
writeFileSync(resolve(root, '_headers'), renderHeaders(noindex));
if (!staging && process.env.CIVILOPEDIA_DEV !== '1') {
  writeFileSync(`${paths.generated}/indexable.json`, JSON.stringify(indexable));
  writeFileSync(`${paths.generated}/routes.json`, JSON.stringify(routes));
  writeFileSync(`${paths.generated}/public-files.json`, JSON.stringify([
    '/library.json', ...pageLibraries, siteMessagesPath(version), '/manifest.webmanifest', '/_headers', '/social-preview.png',
    ...icons.map(icon => icon.url), ...media.keys(),
  ]));
  writeFileSync(`${paths.generated}/packs.json`, JSON.stringify(packs));
}
console.log(`Prepared ${routes.length} routes, ${packs.length} offline editions and ${media.size} images in ${((performance.now() - start) / 1000).toFixed(1)}s.`);
