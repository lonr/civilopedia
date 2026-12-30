import type { Game, Library, Page } from './model.ts';

export function libraryPath(library: Library, game: Game) {
  const key = library.gameVersions?.[game];
  if (!key || !/^[a-f0-9]{16}$/.test(key)) throw new Error('Missing game version');
  return '/page-libraries/' + game + '/' + key + '.json';
}

type Snapshot = Omit<Page, 'library'> & { libraryPath: string };
export function snapshot(page: Page): Page | Snapshot {
  // The offline shell must always be able to start without a network request.
  if (!page.route || page.status !== 200 || page.offline) return page;
  const { library, ...rest } = page;
  return { ...rest, libraryPath: libraryPath(library, page.route.game) };
}

export function restorePage(data: Snapshot, library: Library): Page {
  const { libraryPath: path, ...rest } = data;
  if (!rest.route || path !== libraryPath(library, rest.route.game) || !/^[a-f0-9]{16}$/.test(library.version))
    throw new Error('Page and library versions do not match');
  return { ...rest, library };
}

export const serialize = (page: Page | Snapshot) =>
  JSON.stringify(page).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
