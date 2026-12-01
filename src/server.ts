import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StartServerRenderSetup } from '@solidjs/vite-plugin';
import { httpStatus } from '@solidjs/web';
import { paths } from '../tools/build/target.ts';
import { adjacentEntries, libraryLocales, pageLocale, parseRoute, profileFor, siteMessagesPath, type Library, type Catalog, type Article, type Page, type UiStrings } from './app/model';
const library: Library = JSON.parse(readFileSync(resolve(paths.public, 'library.json'), 'utf8'));
const homeLocales = libraryLocales(library);
const cache = new Map<string, any>();
const read = (path: string) => { if (!cache.has(path)) cache.set(path, JSON.parse(readFileSync(resolve(paths.public, path), 'utf8'))); return cache.get(path); };
const siteMessages: Record<string, UiStrings> = read(siteMessagesPath(library.version).slice(1));
const setup: StartServerRenderSetup = event => {
  const url = new URL(event.request.url);
  const route = parseRoute(url.pathname);
  const page: Page = { route, library: library as Library, catalog: null, article: null, status: 200 };
  if (url.pathname === '/') {
    const locale = url.searchParams.get('lang');
    if (locale && homeLocales.has(locale)) page.homeLocale = locale;
  } else if (url.pathname === '/offline/') page.offline = true;
  else {
    if (!route?.section || !profileFor(page.library, route)) page.status = 404;
    else {
      const prefix = `content/${library.version}/${route.game}/${route.profile}/${route.locale}`;
      const full: Catalog = read(prefix + '/catalog.json');
      if (route.section && !full.sections.some(section => section.id === route.section)) page.status = 404;
      else if (route.id) { page.article = (read(prefix + '/' + route.section + '.json') as Record<string, Article>)[route.section + '/' + route.id] ?? null; if (!page.article) page.status = 404; }
      if (page.article) page.adjacent = adjacentEntries(full, route);
      page.catalog = { ...full, full: false, sections: full.sections.map(section => ({ ...section, items: section.id === route.section ? section.items.slice(0, route.id ? 32 : undefined) : section.items.slice(0, 1) })) };
    }
  }
  const locale = pageLocale(page);
  if (!page.catalog?.messages && locale !== 'en-US' && Object.hasOwn(siteMessages, locale)) page.messages = siteMessages[locale];
  event.locals.page = page;
  if (page.status !== 200) httpStatus(page.status);
};
export default setup;
