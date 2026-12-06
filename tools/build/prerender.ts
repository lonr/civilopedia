import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { parseRoute, profileFor, siteMessagesPath, thirdPartyNotices, type Library } from '../../src/app/model.ts';
import { paths } from './target.ts';
import { renderServiceWorker } from './release.ts';
const { handleRequest } = await import(pathToFileURL(resolve(paths.server, 'server.js')).href);
const inventory: string[] = JSON.parse(readFileSync(`${paths.generated}/routes.json`, 'utf8'));
const routes = process.env.PRERENDER_SAMPLE === '1' ? inventory.filter(path => path.split('/').filter(Boolean).length <= 5 || /unit-warrior|unit-settler|unit-alim|civilization-abbasid|unit-caravan|unit-archaeologist/.test(path)) : inventory;
const library: Library = JSON.parse(readFileSync(`${paths.public}/library.json`, 'utf8'));
const start = performance.now(); let cursor = 0;
const selfCanonical = new Set<string>();
await Promise.all(Array.from({ length: 4 }, async () => {
  while (cursor < routes.length) {
    const path = routes[cursor++];
    const response = await handleRequest(new Request('http://localhost' + path, { headers: { accept: 'text/html' } }));
    assert.equal(response.status, 200, path);
    const html = await response.text();
    assert.ok(html.includes('id="page-data"') && html.includes('id="article-title"'), `Missing content: ${path}`);
    if (library.site && !library.noindex && path !== '/offline/' && !html.includes('name="robots" content="noindex"') &&
      html.includes(`rel="canonical" href="${library.site}${path}"`)) {
      selfCanonical.add(path);
    }
    const target = resolve(paths.client, '.' + path, 'index.html'); mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, html);
    if (cursor % 10000 === 0) console.log(`Prerendered ${cursor}/${routes.length}`);
  }
}));
const notFound = await handleRequest(new Request('http://localhost/not-a-page/', { headers: { accept: 'text/html' } }));
assert.equal(notFound.status, 404); writeFileSync(`${paths.client}/404.html`, await notFound.text());
const compilerFiles: string[] = JSON.parse(readFileSync(`${paths.generated}/compiler-files.json`, 'utf8'));
const assets = compilerFiles.filter(file => file.startsWith('assets/') && /\.(?:js|css|webp)$/.test(file)).map(file => '/' + file);
const shellFiles = ['/404.html', '/sw.js', '/robots.txt'];
const shell = ['/offline/', '/library.json', siteMessagesPath(library.version), '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', thirdPartyNotices, ...assets];
writeFileSync(`${paths.client}/sw.js`, renderServiceWorker(library.version, Object.fromEntries(shell.map(url => {
  const path = paths.client + url + (url.endsWith('/') ? 'index.html' : '');
  return [url, 'sha256-' + createHash('sha256').update(readFileSync(path)).digest('base64')];
}))));
function gitLastmod(path: string) {
  try {
    const value = execFileSync('git', ['log', '-1', '--date=short-local', '--format=%cd', '--', path], {
      env: { ...process.env, TZ: 'UTC' }, encoding: 'utf8',
    }).trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  } catch { return ''; }
}
if (library.site && !library.noindex) {
  const lastmodByScope: Record<string, string> = {
    home: gitLastmod('data/shared/locales'),
    '5': gitLastmod('data/civ5'),
    '6': gitLastmod('data/civ6'),
    '7': gitLastmod('data/civ7'),
  };
  const sitemapPaths = routes.filter(path => {
    const route = parseRoute(path);
    return selfCanonical.has(path) && (!route || profileFor(library, route)?.status !== 'pilot');
  });
  const maps: string[] = [];
  for (let offset = 0; offset < sitemapPaths.length; offset += 45000) {
    const name = `/sitemap-${maps.length + 1}.xml`; maps.push(name); shellFiles.push(name);
    writeFileSync(paths.client + name, '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + sitemapPaths.slice(offset, offset + 45000).map(path => {
      const route = parseRoute(path);
      const lastmod = lastmodByScope[route?.game ?? 'home'];
      return `<url><loc>${library.site}${path}</loc>${lastmod ? `<lastmod>${lastmod}</lastmod>` : ''}</url>`;
    }).join('') + '</urlset>');
  }
  shellFiles.push('/sitemap.xml');
  writeFileSync(`${paths.client}/sitemap.xml`, '<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' + maps.map(path => `<sitemap><loc>${library.site}${path}</loc></sitemap>`).join('') + '</sitemapindex>');
  writeFileSync(`${paths.client}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${library.site}/sitemap.xml\n`);
} else writeFileSync(`${paths.client}/robots.txt`, 'User-agent: *\nDisallow: /\n');
writeFileSync(`${paths.generated}/shell-files.json`, JSON.stringify(shellFiles));
mkdirSync(paths.reports, { recursive: true });
const report = { target: paths.target, htmlRoutes: routes.length, durationSeconds: (performance.now() - start) / 1000, maxRSSMiB: process.resourceUsage().maxRSS / 1024, concurrency: 4 };
writeFileSync(`${paths.reports}/prerender-report.json`, JSON.stringify(report, null, 2) + '\n'); console.log(report);
