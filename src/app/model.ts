import type english from '../../data/shared/locales/en-US.json';

export type Game = '5' | '6' | '7';
export const wikipediaVariants: Partial<Record<string, 'zh-cn' | 'zh-hk'>> = {
  'zh-Hans-CN': 'zh-cn',
  'zh-Hant-HK': 'zh-hk',
};
export type Route = { game: Game; profile: string; locale: string; section: string; id: string };
export type Image = { src: string; cell?: number; x?: number; y?: number; width?: number; height?: number };
export type Fact = { kind: 'text' | 'header' | 'separator' | 'icons'; text: string; value?: string; target?: string; images?: Image[]; links?: { text: string; detail?: string; target?: string; image?: Image }[] };
export type ArticleCanonical = true | string | { profile: string; path?: string };
export type Article = {
  path: string; identity: string; title: string; section: string; canonical?: ArticleCanonical; alternateLocales?: string[];
  chapters: { title: string; subtitle?: string; paragraphs: string[]; history?: true }[];
  facts: { title: string; rows: Fact[] }[]; quotes: { text: string; author?: string }[];
  portrait?: Image; portraitChoices?: Image[]; icons: Record<string, Image>; notices: string[];
  wikipedia?: { title: string; displayTitle?: string; href: string; language: string; fallback?: true };
};
export type Item = { path: string; identity: string; name: string; group: string; displayName?: string; variants: Partial<Record<string, true | string>>; portrait?: Image };
export type AdjacentEntry = Pick<Item, 'path' | 'name' | 'group' | 'displayName' | 'portrait'>;
export type AdjacentEntries = { previous?: AdjacentEntry; next?: AdjacentEntry };
export type UiStrings = typeof english.messages;
export type Catalog = {
  game: Game; profile: string; locale: string; full: boolean;
  messages?: UiStrings;
  sections: { id: string; name: string; canonical?: true | string; alternateLocales?: string[]; icon?: Image; count: number; groupSize?: number; items: Item[] }[];
};
export type NativeUi = { brand?: string; ruleset?: string };
export type Profile = { id: string; name: string; articles: number; firstArticle?: string; locales: { id: string; name: string; profileName?: string; shortProfileName?: string; firstArticle?: string; ui?: NativeUi }[]; status: 'verified' | 'pilot' };
export type DownloadSummary = { files: number; bytes: number };
export type Library = { gameVersions?: Partial<Record<Game, string>>; downloads: Record<string, DownloadSummary>; version: string; site: string | null; noindex: boolean; games: { id: Game; name: string; names?: Record<string, string>; profiles: Profile[] }[] };
/** Readable chapter landing data: the native introduction and a short lead for each entry. */
export type ChapterOverview = {
  intro?: { path: string; title: string; paragraphs: string[]; icons: Record<string, Image> };
  summaries: Record<string, { text: string; icons?: Record<string, Image> }>;
};
export type Page = { route: Route | null; homeLocale?: string; library: Library; catalog: Catalog | null; article: Article | null; adjacent?: AdjacentEntries; overview?: ChapterOverview; status: number; offline?: boolean; messages?: UiStrings };
export type Asset = { url: string; bytes: number; sha256: string };
export type Pack = { id: string; title: string; version: string; assets: Asset[]; bytes: number };
export const slug = (value: string) => value.toLowerCase().replaceAll('_', '-');
export function href(route: Route) {
  return '/civilization/' + [route.game, route.profile, route.locale, route.section, route.id].filter(Boolean).map(encodeURIComponent).join('/') + '/';
}
export function articleHref(route: Route, path: string) {
  const [section, id = ''] = path.split('/');
  return href({ ...route, section, id });
}
export function editionStartHref(route: Route, profile?: Profile) {
  const path = profile?.locales.find(locale => locale.id === route.locale)?.firstArticle ?? profile?.firstArticle;
  return path ? articleHref(route, path) : href({ ...route, section: '', id: '' });
}
export function parseRoute(path: string): Route | null {
  const segments = path.split('/').filter(Boolean);
  if (segments.length < 4 || segments.length > 6 || segments[0] !== 'civilization' || !['5', '6', '7'].includes(segments[1])) return null;
  if (segments.slice(2).some(value => !/^[a-zA-Z0-9-]+$/.test(value))) return null;
  return { game: segments[1] as Game, profile: segments[2], locale: segments[3], section: segments[4] ?? '', id: segments[5] ?? '' };
}
export function profileFor(library: Library, route: Route) {
  return library.games.find(game => game.id === route.game)?.profiles.find(profile => profile.id === route.profile && profile.locales.some(locale => locale.id === route.locale));
}
export function libraryLocales(library: Library) {
  const locales = new Map<string, { id: string; name: string }>();
  for (const game of library.games) for (const profile of game.profiles) for (const { id, name } of profile.locales) {
    if (!locales.has(id)) locales.set(id, { id, name });
  }
  return locales;
}
export const homeHref = (locale: string) => locale === 'en-US' ? '/' : '/' + encodeURIComponent(locale) + '/';
export function parseHomeLocale(pathname: string, locales: ReadonlyMap<string, unknown> | ReadonlySet<string>): string | undefined {
  if (pathname === '/') return 'en-US';
  const match = /^\/([a-zA-Z0-9-]+)\/$/.exec(pathname);
  if (!match || match[1] === 'en-US' || !locales.has(match[1])) return undefined;
  return match[1];
}
export const thirdPartyNotices = '/third-party-notices.txt';
export const pwaStartHref = '/?source=pwa';
// Manifest shortcuts are static, so they launch through Home and resolve the language and edition on the client.
export const pwaShortcutHref = (game: Game) => `${pwaStartHref}&game=${game}`;
export function parsePwaLaunch(url: URL): { game?: Game } | undefined {
  const params = url.searchParams;
  if (url.pathname !== '/' || params.get('source') !== 'pwa') return;
  const game = params.get('game');
  if (!game) return params.size === 1 ? {} : undefined;
  return params.size === 2 && ['5', '6', '7'].includes(game) ? { game: game as Game } : undefined;
}
export const pageLocale = (page: Page) => page.route?.locale ?? page.homeLocale ?? 'en-US';
export const contentBase = (library: Pick<Library, 'version'>, route: Route) => `/content/${library.version}/${route.game}/${route.profile}/${route.locale}`;
export const siteMessagesPath = (version: string) => `/content/${version}/site-messages.json`;
export const articlePath = (route: Route) => [route.section, route.id].filter(Boolean).join('/');
export function adjacentEntries(catalog: Catalog, route: Route): AdjacentEntries | undefined {
  if (!route.id) return;
  const { sections } = catalog;
  const sectionIndex = sections.findIndex(section => section.id === route.section);
  if (sectionIndex < 0) return;
  const items = sections[sectionIndex].items;
  const index = items.findIndex(item => item.path === articlePath(route));
  if (index < 0) return;
  const previous = items[index - 1] ?? sections.slice(0, sectionIndex).findLast(section => section.items.length)?.items.at(-1);
  const next = items[index + 1] ?? sections.slice(sectionIndex + 1).find(section => section.items.length)?.items[0];
  if (!previous && !next) return;
  // The destination may be outside the catalog slice sent with a static page.
  const entry = ({ path, name, group, displayName, portrait }: Item): AdjacentEntry => ({ path, name, group, displayName, portrait });
  return { previous: previous && entry(previous), next: next && entry(next) };
}
export const packId = (route: Route) => [route.game, route.profile, route.locale].join('/');
export function catalogVariantPath(item: Pick<Item, 'path' | 'variants'>, profile: string): string | undefined {
  if (!Object.hasOwn(item.variants, profile)) return;
  const variant = item.variants[profile];
  // Older offline catalogs store same-path variants as explicit strings.
  return variant === true ? item.path : typeof variant === 'string' ? variant : undefined;
}
export function variantPath(articles: Map<string, Article>, item: Pick<Item, 'path' | 'identity'>): string | undefined {
  const exact = articles.get(item.path);
  if (exact?.identity === item.identity) return exact.path;
  const matches = [...articles.values()].filter(article => article.identity === item.identity);
  return matches.length === 1 ? matches[0].path : undefined;
}
export function initialPage(): Page { return JSON.parse(document.getElementById('page-data')!.textContent!); }
export function plain(text: string) {
  return text.replace(/\[(?:NEWLINE|n|br)\]/gi, ' ').replace(/\[(?:ICON_[^\]]+|icon:[^\]]+|\/?(?:b|i|u|color|link|tip)(?::[^\]]*)?|COLOR[^\]]*|ENDCOLOR)\]/gi, '').replace(/\s+/g, ' ').trim();
}
