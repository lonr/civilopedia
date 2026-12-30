import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StartServerRenderSetup } from '@solidjs/vite-plugin';
import { httpStatus } from '@solidjs/web';
import { paths } from '../tools/build/target.ts';
import { adjacentEntries, articlePath, libraryLocales, pageLocale, parseHomeLocale, parseRoute, profileFor, siteMessagesPath, type Library, type Catalog, type Article, type Page, type UiStrings } from './app/model';
import { articleFile, chapterFiles } from './app/chapter-files';
import { chapterOverview } from './app/chapter-overview';
const library: Library = JSON.parse(readFileSync(resolve(paths.public, 'library.json'), 'utf8'));
const homeLocales = libraryLocales(library);
const cache = new Map<string, any>();
const read = (path: string) => { if (!cache.has(path)) cache.set(path, JSON.parse(readFileSync(resolve(paths.public, path), 'utf8'))); return cache.get(path); };
const siteMessages: Record<string, UiStrings> = read(siteMessagesPath(library.version).slice(1));
function sliceSectionItems<T extends { path: string }>(items: T[], activePath: string, limit = 32): T[] {
  if (!activePath || items.length <= limit) return items;
  const index = items.findIndex(item => item.path === activePath);
  if (index < 0 || index < limit) return items.slice(0, limit);
  const pinned = 2;
  const windowSize = limit - pinned;
  const start = Math.max(pinned, Math.min(index - Math.floor(windowSize / 2), items.length - windowSize));
  return [...items.slice(0, pinned), ...items.slice(start, start + windowSize)];
}
const setup: StartServerRenderSetup = event => {
  const url = new URL(event.request.url);
  const route = parseRoute(url.pathname);
  const page: Page = { route, library: library as Library, catalog: null, article: null, status: 200 };
  const homeLocale = parseHomeLocale(url.pathname, homeLocales);
  if (homeLocale) {
    if (url.pathname === '/') {
      const locale = url.searchParams.get('lang');
      if (locale && homeLocales.has(locale)) page.homeLocale = locale;
    } else {
      page.homeLocale = homeLocale;
    }
  } else if (url.pathname === '/offline/') page.offline = true;
  else {
    if (!route?.section || !profileFor(page.library, route)) page.status = 404;
    else {
      const prefix = `content/${library.version}/${route.game}/${route.profile}/${route.locale}`;
      const full: Catalog = read(prefix + '/catalog.json');
      const section = full.sections.find(section => section.id === route.section);
      const activePath = route.id ? articlePath(route) : '';
      const readArticles = (file: string): Record<string, Article> => read(prefix + '/' + file);
      if (!section) page.status = 404;
      else if (route.id) {
        const file = articleFile(section, activePath);
        page.article = file ? readArticles(file)[activePath] ?? null : null;
        if (!page.article) page.status = 404;
      } else page.overview = chapterOverview(section, Object.assign({}, ...chapterFiles(section).map(readArticles)));
      if (page.article) page.adjacent = adjacentEntries(full, route);
      // Only the full catalog has the item positions used to resolve article groups.
      page.catalog = { ...full, full: false, sections: full.sections.map(({ groupSize, items, ...entry }) => ({
        ...entry, items: entry.id === route.section ? sliceSectionItems(items, activePath) : items.slice(0, 1),
      })) };
    }
  }
  const locale = pageLocale(page);
  if (!page.catalog?.messages && locale !== 'en-US' && Object.hasOwn(siteMessages, locale)) page.messages = siteMessages[locale];
  event.locals.page = page;
  if (page.status !== 200) httpStatus(page.status);
};
export default setup;
