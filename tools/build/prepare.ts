import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync, copyFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { loadDatasets, media } from '../data/load.ts';
import { downloadRoutes } from '../../src/offline/packs.ts';
import { editionStartHref, href, packId, pwaStartHref, siteMessagesPath, type Library, type Route, type Asset, type Pack } from '../../src/app/model.ts';
import { gameName, profileName } from '../../src/app/localization.ts';
import { siteLocales, siteLocaleSources } from '../data/site-locales.ts';
import { paths } from './target.ts';
const start = performance.now();
// Watch-mode preparation is published only after the complete dataset validates.
const staging = process.argv.includes('--staging');
const root = resolve(staging ? `${paths.generated}/.next` : paths.public);
const datasets = await loadDatasets(paths.target);
const digest = createHash('sha256');
for (const file of [...new Set(datasets.flatMap(dataset => dataset.sources)), ...siteLocaleSources, 'pnpm-lock.yaml', 'tools/data/site-locales.ts', 'tools/data/load.ts', 'tools/build/prepare.ts', 'tools/build/target.ts'].sort()) digest.update(file).update(readFileSync(file));
for (const file of readdirSync('src', { recursive: true }).map(String).sort()) if (/\.(tsx?|css|js|webp)$/.test(file)) digest.update(file).update(readFileSync('src/' + file));
digest.update(readFileSync('vite.config.ts')).update(readFileSync('tools/build/prerender.ts'));
for (const asset of [...media.values()].sort((a, b) => a.url.localeCompare(b.url))) digest.update(asset.url).update(asset.sha256);
const site = process.env.SITE_URL ? new URL(process.env.SITE_URL) : null;
if (site && (site.pathname !== '/' || site.search || site.hash || site.username || site.password || !['http:', 'https:'].includes(site.protocol))) throw new Error('SITE_URL must be an HTTP(S) origin');
const noindex = process.env.SITE_NOINDEX !== '0';
if (!noindex && !site) throw new Error('An indexable build requires SITE_URL');
digest.update(JSON.stringify({ target: paths.target, site: site?.origin ?? null, noindex }));
const version = digest.digest('hex').slice(0, 16);
const library: Library = { downloads: {}, version, site: site?.origin ?? null, noindex, games: ['7', '6', '5'].flatMap(id => {
  const games = datasets.filter(dataset => dataset.game === id);
  // Expansions are newest first; VII Ages retain their progression order.
  if (id !== '7') games.reverse();
  if (!games.length) return [];
  const number = { '5': 'V', '6': 'VI', '7': 'VII' }[games[0].game];
  const name = siteLocales.get('en-US')!.names.game.replace('{number}', number);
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
rmSync(root, { recursive: true, force: true }); mkdirSync(root, { recursive: true });
function json(path: string, value: unknown): Asset {
  const bytes = Buffer.from(JSON.stringify(value)); const file = resolve(root, '.' + path); mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, bytes);
  return { url: path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}
json(siteMessagesPath(version), Object.fromEntries([...siteLocales].map(([locale, source]) => [locale, source.messages])));
const routes = ['/', '/offline/'];
const packs: Pack[] = [];
for (const dataset of datasets) {
  for (const [index, catalog] of dataset.catalogs.entries()) {
    const route: Route = { game: dataset.game, profile: dataset.profile.id, locale: catalog.locale, section: '', id: '' };
    const prefix = `/content/${version}/${route.game}/${route.profile}/${route.locale}`;
    const assets: Asset[] = [json(prefix + '/catalog.json', catalog)];
    const images = new Set<string>();
    for (const section of catalog.sections) if (section.icon) images.add(section.icon.src);
    for (const section of catalog.sections) {
      routes.push(href({ ...route, section: section.id }));
      const articles = Object.fromEntries(section.items.map(item => [item.path, dataset.articles[index].get(item.path)!]));
      assets.push(json(prefix + '/' + section.id + '.json', articles));
      for (const article of Object.values(articles)) {
        routes.push(href({ ...route, section: section.id, id: article.path.split('/')[1] }));
        for (const match of JSON.stringify(article).matchAll(/"src":"([^"\s]+)"/g)) images.add(match[1]);
      }
    }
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
json('/library.json', library);
if (new Set(routes).size !== routes.length) throw new Error('Duplicate generated routes');
for (const file of media.values()) { const output = resolve(root, '.' + file.url); mkdirSync(dirname(output), { recursive: true }); copyFileSync(file.source, output); }
const icons = ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'icon-maskable-1024.png'];
for (const name of icons) { mkdirSync(resolve(root, 'icons'), { recursive: true }); copyFileSync('public/images/icons/' + name, resolve(root, 'icons', name)); }
const shortcuts = library.games.map(game => {
  const profile = game.profiles[0];
  const url = editionStartHref({ game: game.id, profile: profile.id, locale: 'en-US', section: '', id: '' }, profile);
  if (!routes.includes(url)) throw new Error('Missing game shortcut target: ' + url);
  return { name: 'Open ' + game.name, short_name: game.name, url };
});
json('/manifest.webmanifest', {
  id: '/', name: 'Civilopedia', short_name: 'Civilopedia', start_url: pwaStartHref, scope: '/', display: 'standalone',
  background_color: '#061A2D', theme_color: '#061A2D',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    { src: '/icons/icon-maskable-1024.png', sizes: '1024x1024', type: 'image/png', purpose: 'maskable' },
  ],
  shortcuts,
});
writeFileSync(resolve(root, '_headers'), `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n${noindex ? '  X-Robots-Tag: noindex\n' : ''}/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n/media/*\n  Cache-Control: public, max-age=31536000, immutable\n/content/*\n  Cache-Control: public, max-age=31536000, immutable\n/sw.js\n  Cache-Control: no-cache\n`);
if (!staging && process.env.CIVILOPEDIA_DEV !== '1') {
  writeFileSync(`${paths.generated}/routes.json`, JSON.stringify(routes));
  writeFileSync(`${paths.generated}/public-files.json`, JSON.stringify([
    '/library.json', siteMessagesPath(version), '/manifest.webmanifest', '/_headers',
    ...icons.map(name => '/icons/' + name), ...media.keys(),
  ]));
  writeFileSync(`${paths.generated}/packs.json`, JSON.stringify(packs));
}
console.log(`Prepared ${routes.length} routes, ${packs.length} offline editions and ${media.size} images in ${((performance.now() - start) / 1000).toFixed(1)}s.`);
