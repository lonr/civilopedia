import { createSignal, createMemo, createUniqueId, onSettled, untrack, For, Show } from 'solid-js';
import { getRequestEvent } from '@solidjs/web';
import { href, articleHref, editionStartHref, homeHref, parsePwaLaunch, thirdPartyNotices, libraryLocales, pageLocale, parseHomeLocale, parseRoute, profileFor, initialPage, contentBase, articlePath, adjacentEntries, catalogVariantPath, packId, plain, siteMessagesPath, wikipediaVariants, type Route, type Page, type Catalog, type Article, type Fact, type Game, type Library, type Profile, type Pack, type Image, type UiStrings } from './app/model';
import { adjacentEntryName, articleDisplayTitle, formatCount, gameName, pageHeading, pageMessages, profileName } from './app/localization';
import { browserLocale } from './app/language-preference';
import { updatePageMetadata } from './app/page-metadata';
import RichText, { GameImage, RichTextBlocks } from './app/RichText';
import { articleIconLabel, type IconLabel } from './app/article-icon-label';
import ArticleNavigator from './app/ArticleNavigator';
import Rail from './app/Rail';
import { createArticleNavigation } from './app/article-navigation';
import Breadcrumb from './app/Breadcrumb';
import { EntryLabel } from './app/EntryGroup';
import { chapterKey, createChapterState } from './app/chapter-state';
import { articleFile, chapterFiles } from './app/chapter-files';
import { watchChapterIntent } from './app/chapter-prefetch';
import ChapterOverview from './app/ChapterOverview';
import { chapterOverview } from './app/chapter-overview';
import { installedPacks, installPacks, downloadRoutes, viiAges, removePack, reconcilePacks, type InstalledPack } from './offline/packs';
import { setupOffline } from './offline/setup';
import './app/style.css';

function groupByHeading<T extends { title: string }>(items: T[]) {
  const groups: { heading: string; items: T[] }[] = [];
  for (const item of items) {
    const heading = plain(item.title);
    const previous = groups.at(-1);
    if (heading && previous?.heading === heading) previous.items.push(item);
    else groups.push({ heading, items: [item] });
  }
  return groups;
}

// Match a stat by its label, even if a new article changes its value.
// Other rows retain their layout and update the text and artwork in place.
function factKey(row: Fact) {
  return row.kind + '/' + (row.value !== undefined ? row.text : row.target ?? '');
}

function ArticleQuotes(props: Pick<Article, 'quotes' | 'icons'>) {
  return <For each={props.quotes}>{quote => (
    <figure class="article-quote">
      <blockquote><RichText text={quote.text} icons={props.icons} /></blockquote>
      <Show when={quote.author}><figcaption>{quote.author}</figcaption></Show>
    </figure>
  )}</For>;
}

function ArticleChapters(props: { chapters: Article['chapters']; title: string; game: Game; icons: Article['icons']; labelIcon?: IconLabel }) {
  const groups = createMemo(() => groupByHeading(props.chapters));
  return <For each={groups()}>{group => {
    const heading = () => group.heading && group.heading !== props.title;
    return <section>
      <Show when={heading()}><h2>{group.heading}</h2></Show>
      <For each={group.items}>{chapter => <>
        <Show when={chapter.subtitle}>{subtitle => <Show when={heading()} fallback={<h2><RichText text={subtitle()} icons={props.icons} /></h2>}>
          <h3><RichText text={subtitle()} icons={props.icons} /></h3>
        </Show>}</Show>
        <For each={chapter.paragraphs}>{paragraph => <RichTextBlocks text={paragraph} game={props.game} icons={props.icons} labelIcon={props.labelIcon} />}</For>
      </>}</For>
    </section>;
  }}</For>;
}

function ChapterLink(props: { url: string; icon?: Image; label: string; current: boolean }) {
  const tooltipId = createUniqueId();
  const icon = () => {
    if (!props.icon) throw new Error(`Missing native chapter icon: ${props.url}`);
    return props.icon;
  };
  let link!: HTMLAnchorElement;
  function positionTooltip(event: ToggleEvent & { currentTarget: HTMLDivElement }) {
    if (event.newState !== 'open') return;
    if (matchMedia('(hover: none)').matches) {
      event.preventDefault();
      return;
    }
    const tooltip = event.currentTarget;
    dismissChapterTooltips(tooltip);
    const anchor = link.getBoundingClientRect();
    const center = anchor.left + anchor.width / 2;
    tooltip.style.left = `${center}px`;
    tooltip.style.top = `${anchor.bottom + 8}px`;
    // Measure after the popover opens, then keep long labels inside the viewport.
    requestAnimationFrame(() => {
      if (!tooltip.matches(':is(:popover-open, .\\:popover-open)')) return;
      const bounds = tooltip.getBoundingClientRect();
      tooltip.style.left = `${Math.max(12 + bounds.width / 2, Math.min(center, innerWidth - 12 - bounds.width / 2))}px`;
      if (anchor.bottom + 8 + bounds.height > innerHeight - 12) {
        tooltip.style.top = `${Math.max(12, anchor.top - 8 - bounds.height)}px`;
      }
    });
  }
  return <><a ref={link} href={props.url} data-chapter-switch="" aria-label={props.label} {...{ interestfor: tooltipId }} aria-current={props.current ? 'page' : undefined}><GameImage image={icon()} class="chapter-icon chapter-native-icon" /></a><div id={tooltipId} class="chapter-tooltip" popover="hint" role="tooltip" onBeforeToggle={positionTooltip}>{props.label}</div></>;
}

function dismissChapterTooltips(except?: HTMLElement) {
  document.querySelectorAll<HTMLElement>('.chapter-tooltip').forEach(tooltip => {
    if (tooltip !== except && tooltip.matches(':is(:popover-open, .\\:popover-open)')) tooltip.hidePopover();
  });
}

type ContentErrorKey = 'editionFetchFailed' | 'offlineEditionMissing' | 'editionMissing' | 'articleMissing' | 'chapterMissing' | 'releaseChanged';
class ContentError extends Error {
  constructor(readonly key: ContentErrorKey, readonly status?: number) { super(key); }
}
async function fetchJSON<T>(url: string, signal?: AbortSignal, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal }).catch(() => {
    signal?.throwIfAborted();
    throw new ContentError('editionFetchFailed');
  });
  if (!response.ok) throw new ContentError('editionFetchFailed', response.status);
  return response.json();
}
const requests = new Map<string, Promise<unknown>>();
function json<T>(url: string, init?: RequestInit): Promise<T> {
  if (!requests.has(url)) requests.set(url, fetchJSON(url, undefined, init).catch(error => { requests.delete(url); throw error; }));
  return requests.get(url) as Promise<T>;
}
type ChooseArticle = (catalog: Catalog, route: Route) => Route;
const lastPageKey = 'civilopedia:last-page';
const legacyLastArticleKey = 'civilopedia:last-article';
const lastVisitedArticleKey = 'civilopedia:last-visited-article';
const languagePreferenceKey = 'civilopedia:language';
type LastVisitedArticle = { path: string; title: string };
type Articles = Record<string, Article>;
async function readArticle(initial: Page, base: string, section: Catalog['sections'][number], path: string, init: RequestInit = { priority: 'high' }) {
  const file = articleFile(section, path);
  if (!file) throw new ContentError('articleMissing');
  // The HTML includes exactly one article. Never seed its whole group with that one entry.
  if (initial.article?.path === path && initial.route && contentBase(initial.library, initial.route) === base) return initial.article;
  const article = (await json<Articles>(base + '/' + file, init))[path];
  if (!article) throw new ContentError('articleMissing');
  return article;
}
async function readEdition(initial: Page, version: string, route: Route, chooseArticle?: ChooseArticle) {
  const base = contentBase({ version }, route);
  const catalog = await json<Catalog>(base + '/catalog.json');
  if (chooseArticle) route = chooseArticle(catalog, route);
  const section = catalog.sections.find(section => section.id === route.section);
  if (!section) throw new ContentError('chapterMissing');
  if (route.id) {
    const article = await readArticle(initial, base, section, articlePath(route));
    return { route, catalog, article, adjacent: adjacentEntries(catalog, route) };
  }
  // Only explicit chapter overviews need summaries from every group.
  const groups = await Promise.all(chapterFiles(section).map(file => json<Articles>(base + '/' + file)));
  return { route, catalog, article: null, overview: chapterOverview(section, Object.assign({}, ...groups)) };
}
let retiredRelease: string | undefined;
let releaseCheck: Promise<string | undefined> | undefined;
function onlineRelease() {
  // A distinct request URL bypasses the stable library cached by older workers.
  return releaseCheck ??= fetch('/library.json?check=release', { cache: 'no-store' }).then(async response => {
    if (!response.ok) return;
    const { version } = await response.json();
    if (typeof version === 'string' && /^[a-f0-9]{16}$/.test(version)) return version;
  }).catch(() => undefined).finally(() => { releaseCheck = undefined; });
}
async function withEdition<T>(library: Library, route: Route, offlineShell: boolean, read: (version: string) => Promise<T>) {
  const installed = async () => (await installedPacks().catch(() => [])).find(pack => pack.id === packId(route));
  if (!navigator.onLine || offlineShell || retiredRelease === library.version) {
    const pack = await installed();
    if (pack) return read(pack.version);
    if (retiredRelease === library.version) {
      if (await onlineRelease() !== library.version) throw new ContentError('releaseChanged');
      retiredRelease = undefined;
    }
  }
  try {
    return await read(library.version);
  } catch (failure) {
    if (failure instanceof ContentError && failure.key === 'editionFetchFailed') {
      const pack = await installed();
      if (pack && pack.version !== library.version) return read(pack.version);
      if (failure.status === 404 || failure.status === 410) {
        const version = await onlineRelease();
        if (version && version !== library.version) {
          retiredRelease = library.version;
          throw new ContentError('releaseChanged');
        }
      }
      if (!navigator.onLine && (failure.status === undefined || failure.status === 503)) {
        throw new ContentError('offlineEditionMissing');
      }
    }
    throw failure;
  }
}
type HistoryEntry = { civilopediaEntry?: string; scroll?: number };
type ScrollIntent = number | 'article' | 'chapter' | 'edition' | 'preserve';
type NavigationOptions = { resume?: boolean; language?: string; rememberHome?: boolean };
type FailureKey = 'loadFailed' | 'setupFailed' | 'downloadFailed' | 'removalFailed' | 'storageFailed';
type UiError = { key: FailureKey | ContentErrorKey | 'downloadCancelled'; detail?: string };

function uiError(cause: unknown, key: FailureKey): UiError {
  if (cause instanceof ContentError) return { key: cause.key };
  return { key, detail: cause instanceof Error && key === 'loadFailed' ? cause.message : String(cause) };
}
export default function App() {
  const initial = import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage();
  const [page, setPage] = createSignal(initial);
  const [portraitIndex, setPortraitIndex] = createSignal(0);
  const [pickersReady, setPickersReady] = createSignal(false);
  const [error, setError] = createSignal<UiError>(), [busy, setBusy] = createSignal(false), [hydrated, setHydrated] = createSignal(false);
  const [mobile, setMobile] = createSignal(false);
  const [showLoading, setShowLoading] = createSignal(false);
  const [saved, setSaved] = createSignal<InstalledPack[]>([]), [download, setDownload] = createSignal(false), [progress, setProgress] = createSignal(0);
  const [offlineSetup, setOfflineSetup] = createSignal<'unavailable' | 'preparing' | 'waiting' | 'ready'>('unavailable');
  const [online, setOnline] = createSignal(true);
  const [downloadStatus, setDownloadStatus] = createSignal<'ready' | 'agesSaved'>();
  const [setupError, setSetupError] = createSignal<UiError>(), [downloadError, setDownloadError] = createSignal<UiError>();
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  const [offlineLaunchFallback, setOfflineLaunchFallback] = createSignal(false);
  let settingsDialog: HTMLDialogElement | undefined;
  let ticket = 0, controller: AbortController | null = null, setupController: AbortController | null = null;
  let mobileNavigationRequest: number | undefined;
  let retryNavigation: (() => void) | undefined;
  let entry: string, renderedEntry: string | undefined;
  let entryCount = 0;
  const entryPrefix = Math.random().toString(36).slice(2);
  const scrollPositions = new Map<string, number>();
  const visitedEditions = new Map<string, string>();
  const visitedProfiles = new Map<Game, string>();
  const editionVisitKey = (route: Route) => `civilopedia:last-visited:${packId(route)}`;
  const profileVisitKey = (game: Game) => `civilopedia:last-profile:${game}`;
  const chapterState = createChapterState();
  const newHistoryEntry = () => entryPrefix + '-' + ++entryCount;
  function currentHistoryEntry(state: HistoryEntry | null) {
    if (state?.civilopediaEntry) return state.civilopediaEntry;
    const id = newHistoryEntry();
    history.replaceState({ ...state, civilopediaEntry: id }, '');
    return id;
  }
  function rememberScroll() {
    if (entry === renderedEntry) scrollPositions.set(entry, scrollY);
  }
  const library = () => page().library;
  const route = () => page().route;
  // Completing the catalog leaves the server-rendered article intact.
  const activeArticle = createMemo(() => page().article);
  const activeGame = createMemo(() => route()?.game);
  const portrait = () => {
    const article = activeArticle();
    return article?.portraitChoices?.[portraitIndex()] ?? article?.portrait;
  };
  const civ5Home = () => activeGame() === '5' && activeArticle()?.identity.startsWith('FrontPage/');
  function choosePortrait(article: Page['article'], previous = -1) {
    const count = article?.portraitChoices?.length ?? 0;
    if (count < 2) {
      setPortraitIndex(0);
      return;
    }
    const index = Math.floor(Math.random() * (previous === -1 ? count : count - 1));
    setPortraitIndex(previous !== -1 && index >= previous ? index + 1 : index);
  }
  const locale = () => pageLocale(page());
  const homeLocales = libraryLocales(initial.library);
  const homeOptions = [...homeLocales.values()];
  const [savedLocale, setSavedLocale] = createSignal<string>();
  const [systemLocale, setSystemLocale] = createSignal('en-US');
  const [lastVisited, setLastVisited] = createSignal<LastVisitedArticle>();
  const preferredLocale = () => savedLocale() ?? systemLocale();
  const homeLink = () => homeHref(route() && hydrated() ? preferredLocale() : locale());
  const localeFor = (edition: Profile, desired: string) =>
    edition.locales.some(option => option.id === desired) ? desired : 'en-US';
  function storedLocale() {
    try {
      const stored = localStorage.getItem(languagePreferenceKey);
      if (stored && homeLocales.has(stored)) return stored;
    } catch { /* Use the browser language when storage is blocked. */ }
  }
  function storedLastVisited(): LastVisitedArticle | undefined {
    try {
      const raw = localStorage.getItem(lastVisitedArticleKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.path === 'string' && typeof parsed?.title === 'string' && parsed.title.trim()) {
        const article = parseRoute(parsed.path);
        if (article?.id && profileFor(library(), article)) return { path: parsed.path, title: parsed.title.trim() };
      }
    } catch { /* Home remains available without storage. */ }
  }
  function rememberLanguage(language: string) {
    setSavedLocale(language);
    try { localStorage.setItem(languagePreferenceKey, language); } catch { /* Keep the in-memory choice. */ }
  }
  const articleChapters = createMemo(() => {
    const body: Article['chapters'] = [], history: Article['chapters'] = [];
    for (const chapter of activeArticle()?.chapters ?? []) {
      (chapter.history ? history : body).push(chapter);
    }
    return { body, history };
  });
  const factGroups = createMemo(() => {
    if (civ5Home()) return [];
    const facts = activeArticle()?.facts ?? [];
    if (activeGame() !== '6') return groupByHeading(facts);

    // The Facts panel already gives each label its own row, including in saved editions.
    return groupByHeading(facts.map(box => ({
      ...box,
      rows: box.rows.map(row => row.kind === 'text'
        ? { ...row, text: row.text.replace(/^\s*\[ICON_BULLET\]\s*/i, '') }
        : row),
    })));
  });
  const messages = createMemo(() => pageMessages(page()));
  const ui = <K extends keyof ReturnType<typeof pageMessages>,>(key: K) => messages()[key];
  const websiteSourceLicense = () => ui('websiteSourceLicense').split(/(\{source\}|CC BY-NC-SA 4\.0)/u);
  const loadingText = () => showLoading() ? ui('loading') : '';
  const profile = () => route() ? profileFor(library(), route()!) : undefined;
  const editionName = (edition: NonNullable<ReturnType<typeof profile>>) => profileName(edition, route()!.locale);
  const selectorEditionName = (edition: NonNullable<ReturnType<typeof profile>>) => profileName(edition, route()!.locale, 'short');
  const currentEditionName = () => profile() ? editionName(profile()!) : '';
  const currentGame = () => library().games.find(game => game.id === route()?.game);
  const displayGame = () => currentGame() ? gameName(currentGame()!, route()?.locale) : '';
  const currentLocaleName = () => {
    const id = locale();
    return (route() ? profile()?.locales.find(option => option.id === id)?.name : homeLocales.get(id)?.name) ?? id;
  };
  const catalog = createMemo(() => page().catalog);
  const chapterSection = createMemo(() => {
    const target = route();
    if (!target?.section || page().article || page().status !== 200) return;
    return page().catalog?.sections.find(section => section.id === target.section);
  });
  const chapterOverviewData = createMemo(() => page().overview);
  const [catalogLoading, setCatalogLoading] = createSignal(false);
  const navigation = createArticleNavigation({ route, catalog, catalogLoading }, chapterState);
  const current = navigation.current;
  // Catalog order comes from each game's extracted Civilopedia chapters.
  const primarySections = () => page().catalog?.sections ?? [];
  const title = () => pageHeading(page(), messages());
  const sizeLabel = (bytes: number) => `${new Intl.NumberFormat(locale(), {
    minimumFractionDigits: 1, maximumFractionDigits: 1,
  }).format(bytes / 1024 / 1024)} MiB`;
  const progressLabel = () => new Intl.NumberFormat(locale(), { style: 'percent' })
    .format(Math.floor(progress() * 100) / 100);
  const countLabel = (key: 'matchingArticles' | 'articleCount' | 'fileCount' | 'languageCount', count: number) => formatCount(ui(key), count, locale());
  const searchLabels = () => ({
    search: ui('search'), placeholder: ui('searchPlaceholder'), clear: ui('clearSearch'), empty: ui('empty'),
    articles: ui('articles'), browseEntries: ui('browseEntries'), loading: ui('loading'), matchingArticles: (count: number) => countLabel('matchingArticles', count),
  });
  function savedEdition(pack: InstalledPack) {
    const [game, profile, locale] = pack.id.split('/');
    const target = { game: game as Game, profile, locale, section: '', id: '' };
    const gameOption = library().games.find(option => option.id === game);
    const edition = profileFor(library(), target);
    return { target, label: gameOption && edition
      ? [profileName(edition, locale), edition.locales.find(option => option.id === locale)!.name, gameName(gameOption, locale)].join(' · ')
      : pack.title };
  }
  function errorText(error: UiError) {
    const message = ui(error.key);
    if (!error.detail || locale() !== 'en-US') return message;
    return error.key === 'loadFailed' ? error.detail : `${message.replace(/\.$/, '')}: ${error.detail}`;
  }
  function gameRoute(game: Game, language = preferredLocale(), previous?: Route): Route | undefined {
    const option = library().games.find(row => row.id === game);
    if (!option) return;
    let remembered = visitedProfiles.get(game);
    try { remembered = localStorage.getItem(profileVisitKey(game)) ?? remembered; } catch { /* Use the in-memory copy. */ }
    const lastProfile = remembered ?? (previous?.game === game ? previous.profile : undefined);
    const edition = option.profiles.find(profile => profile.id === lastProfile) ?? option.profiles[0];
    return { game, profile: edition.id, locale: localeFor(edition, language), section: '', id: '' };
  }
  function variantDestination(profileId: string) {
    const target = currentGame()?.profiles.find(edition => edition.id === profileId);
    const next = { ...route()!, profile: profileId, locale: target ? localeFor(target, locale()) : locale(), section: '', id: '' };
    const item = current();
    const match = item && next.locale === route()!.locale && catalogVariantPath(item, profileId);
    if (match) return { path: articleHref(next, match), resume: false };
    return { path: editionDestination(next, target), resume: true };
  }
  const editionVariants = createMemo(() => {
    const target = route(), item = current();
    if (!target || !item) return [];
    return (currentGame()?.profiles ?? []).filter(edition => edition.id !== target.profile && !!catalogVariantPath(item, edition.id));
  });
  const itemLink = (path: string) => articleHref(route()!, path);
  // Chapter overview routes are reserved for future trees and other chapter tools.
  const chapterLink = (section: Catalog['sections'][number]) => section.items[0] ? itemLink(section.items[0].path) : href({ ...route()!, section: section.id, id: '' });
  function chapterArticle(section: Catalog['sections'][number], target: Route): Route {
    const remembered = chapterState.read(chapterKey(target)).article;
    const item = section.items.find(row => row.path === remembered) ?? section.items[0];
    return { ...target, id: item?.path.split('/')[1] ?? '' };
  }
  function chapterSwitchLink(section: Catalog['sections'][number]) {
    const currentRoute = route()!;
    if (section.id === currentRoute.section) return href(currentRoute);
    if (!hydrated() || !catalog()?.full) return chapterLink(section);
    return href(chapterArticle(section, { ...currentRoute, section: section.id }));
  }
  async function prefetchChapter(target: Route) {
    const current = route(), full = catalog();
    if (busy() || !current || !full?.full || current.section === target.section || packId(current) !== packId(target)) return;
    const base = contentBase(library(), target);
    // An installed offline edition may have provided a different release's catalog.
    if (retiredRelease === library().version || await requests.get(base + '/catalog.json') !== full) return;
    const section = full.sections.find(section => section.id === target.section);
    if (!section) return;
    const path = articlePath(chapterArticle(section, target));
    await readArticle(initial, base, section, path, { priority: 'low' });
  }
  function rememberVisit(visited: Page, rememberHome = false) {
    const target = visited.route;
    if (visited.status !== 200 || visited.offline) return;
    if (!target) {
      if (rememberHome) {
        try { localStorage.setItem(lastPageKey, '/'); } catch { /* Home remains available without storage. */ }
      }
      return;
    }
    if (!target.section) return;
    if (visited.article) chapterState.save(chapterKey(target), { article: visited.article.path });
    const key = editionVisitKey(target), path = href(target);
    visitedEditions.set(key, path);
    visitedProfiles.set(target.game, target.profile);
    try {
      localStorage.setItem(key, path);
      localStorage.setItem(profileVisitKey(target.game), target.profile);
      if (visited.article) {
        localStorage.setItem(lastPageKey, path);
        const title = articleDisplayTitle(visited);
        if (title) {
          const record = { path, title };
          setLastVisited(record);
          localStorage.setItem(lastVisitedArticleKey, JSON.stringify(record));
        }
      }
    } catch {
      if (visited.article) {
        const title = articleDisplayTitle(visited);
        if (title) setLastVisited({ path, title });
      }
    }
  }
  function lastArticle(): Route | undefined {
    let path = '';
    try { path = localStorage.getItem(lastPageKey) ?? localStorage.getItem(legacyLastArticleKey) ?? ''; } catch { /* Home is available when storage is blocked. */ }
    const article = parseRoute(path);
    return article?.id && profileFor(library(), article) ? article : undefined;
  }
  function lastEditionRoute(target: Route) {
    const key = editionVisitKey(target);
    let path = visitedEditions.get(key);
    try { path = localStorage.getItem(key) ?? path; } catch { /* Use the in-memory copy. */ }
    const last = path && parseRoute(path);
    return last && last.section && packId(last) === packId(target) ? last : undefined;
  }
  function resumeEdition(catalog: Catalog, target: Route): Route {
    const last = lastEditionRoute(target);
    const chapter = last && catalog.sections.find(section => section.id === last.section);
    if (last && chapter && (!last.id || chapter.items.some(item => item.path === articlePath(last)))) return last;
    const first = catalog.sections.find(section => section.items.length)?.items[0];
    return first ? parseRoute(articleHref(target, first.path))! : target;
  }
  function editionDestination(target: Route, edition?: Profile) {
    const last = hydrated() && lastEditionRoute(target);
    return last ? href(last) : editionStartHref(target, edition);
  }
  function editionResumeTitle(target: Route): string | undefined {
    if (!hydrated()) return;
    const last = lastVisited();
    if (!last) return;
    const article = parseRoute(last.path);
    if (!article?.id || packId(article) !== packId(target)) return;
    const editionLast = lastEditionRoute(target);
    if (!editionLast || href(editionLast) !== last.path) return;
    return last.title;
  }
  function translatedArticle(catalog: Catalog, target: Route, identity?: string): Route {
    const section = catalog.sections.find(row => row.id === target.section);
    if (section && (!target.id || section.items.some(item => item.path === articlePath(target)))) return target;
    if (identity) {
      const match = catalog.sections.flatMap(row => row.items).find(item => item.identity === identity);
      if (match) return parseRoute(articleHref(target, match.path))!;
    }
    return section ? { ...target, id: '' } : resumeEdition(catalog, target);
  }
  async function siteMessages(locale: string) {
    const available = await json<Record<string, UiStrings>>(siteMessagesPath(library().version));
    return Object.hasOwn(available, locale) ? available[locale] : undefined;
  }
  function requestedHomeLocale(url: URL, fallback = preferredLocale()) {
    const requested = url.searchParams.get('lang');
    return requested && homeLocales.has(requested) ? requested : fallback;
  }
  function dismissMobileNavigation() {
    const request = mobileNavigationRequest;
    mobileNavigationRequest = undefined;
    if (request !== ticket) return;
    ++ticket;
    retryNavigation = undefined;
    setError(undefined);
    setBusy(false);
    setShowLoading(false);
  }
  async function navigate(url: URL, mode: 'push' | 'pop' | 'replace' | 'launch' = 'push', scroll: ScrollIntent = 0, browse?: HTMLDialogElement, options: NavigationOptions = {}) {
    dismissChapterTooltips();
    let next = parseRoute(url.pathname);
    const request = ++ticket;
    if (browse) mobileNavigationRequest = request;
    const matchedHome = parseHomeLocale(url.pathname, homeLocales);
    const isHome = matchedHome !== undefined;
    const sourceIdentity = page().article?.identity;
    const changingHomeLanguage = isHome && !!options.language && document.activeElement?.id === 'home-language';
    const fromSettings = settingsDialog?.open;
    const focusArticle = scroll !== 'edition' && !fromSettings && !changingHomeLanguage;
    retryNavigation = undefined;
    setBusy(true); setError(undefined); setShowLoading(false);
    const loadingTimer = setTimeout(() => {
      if (request === ticket) setShowLoading(true);
    }, 500);
    try {
      let content: Pick<Page, 'catalog' | 'article' | 'adjacent' | 'overview'> = { catalog: null, article: null };
      const homeLocale = isHome ? (url.pathname === '/' && url.searchParams.has('lang') ? requestedHomeLocale(url) : matchedHome) : undefined;
      if (!isHome) {
        if (!next || !profileFor(library(), next)) throw new ContentError('editionMissing');
        const targetRoute = next;
        const { route: loadedRoute, ...loaded } = await withEdition(library(), targetRoute, !!page().offline, version =>
          readEdition(initial, version, targetRoute, options.resume ? resumeEdition
            : options.language ? (catalog, target) => translatedArticle(catalog, target, sourceIdentity)
            : scroll === 'chapter' ? (catalog, target) => {
            const section = catalog.sections.find(section => section.id === target.section);
            return section ? chapterArticle(section, target) : target;
          } : undefined));
        next = loadedRoute;
        content = loaded;
        if (options.resume || options.language || scroll === 'chapter') url.pathname = href(next);
      }
      const fallbackMessages = homeLocale && homeLocale !== 'en-US' ? await siteMessages(homeLocale)
        : next && !content.catalog?.messages ? await siteMessages(next.locale).catch(() => undefined) : undefined;
      if (request !== ticket || (browse && !browse.open)) return;
      if (browse) {
        mobileNavigationRequest = undefined;
        browse.close('selected');
      }
      const previousScroll = scrollY;
      const same = next && route() && packId(next) === packId(route()!);
      if (!same) setDownloadStatus(undefined);
      if (mode === 'push') {
        rememberScroll();
        if (entry === renderedEntry) history.replaceState({ ...history.state, scroll: previousScroll }, '');
        entry = newHistoryEntry();
        history.pushState({ civilopediaEntry: entry, scroll: 0 }, '', url.pathname + url.search);
      } else if (mode === 'launch' || mode === 'replace' && url.href !== location.href) {
        history.replaceState(history.state, '', url);
      }
      renderedEntry = undefined;
      const nextPage: Page = { route: next, homeLocale, library: library(), ...content, status: 200, messages: fallbackMessages };
      chapterState.saveBrowseList();
      rememberVisit(nextPage, options.rememberHome);
      if (options.language) rememberLanguage(options.language);
      setOfflineLaunchFallback(false);
      choosePortrait(nextPage.article, same && nextPage.article?.path === page().article?.path ? portraitIndex() : -1);
      setPage(nextPage);
      updatePageMetadata(nextPage);
      const focused = document.activeElement;
      requestAnimationFrame(() => {
        if (request !== ticket) return;
        renderedEntry = entry;
        const heading = document.getElementById('article-title');
        // Preserve a new search, but still move focus from a closing picker to the article.
        const editing = document.activeElement instanceof HTMLInputElement && document.activeElement !== focused;
        if (focusArticle && !settingsDialog?.open && !editing) heading?.focus({ preventScroll: true });
        if (scroll === 'chapter') {
          window.scrollTo(0, 0);
          heading?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
          return;
        }
        if (scroll === 'preserve' || changingHomeLanguage) return;
        if (scroll === 'article') {
          // While the keyboard closes, scrollIntoView can pan only the visual viewport.
          const main = document.querySelector('main');
          if (main) window.scrollTo({ top: main.getBoundingClientRect().top + scrollY, left: scrollX, behavior: 'instant' });
          return;
        }
        window.scrollTo({ top: scroll === 'edition' ? previousScroll : scroll, left: 0, behavior: 'instant' });
      });
      return true;
    } catch (failure) {
      if (request === ticket && mode !== 'launch' && (!browse || browse.open)) {
        const problem = uiError(failure, 'loadFailed');
        if (problem.key === 'offlineEditionMissing') {
          if (browse) {
            mobileNavigationRequest = undefined;
            browse.close('unavailable');
            browse = undefined;
          }
          if (fromSettings) settingsDialog?.close();
        }
        retryNavigation = problem.key === 'releaseChanged'
          ? () => mode === 'push' ? location.assign(url.href) : location.replace(url.href)
          : () => void navigate(url, mode, scroll, browse, options);
        setError(problem);
        if (mode !== 'push') {
          renderedEntry = undefined;
          const failedRoute = next && profileFor(library(), next) ? next : null;
          const fallbackMessages = failedRoute ? await siteMessages(failedRoute.locale).catch(() => undefined) : undefined;
          if (request !== ticket) return;
          const failedPage: Page = { ...page(), route: failedRoute, homeLocale: undefined, catalog: null, article: null, adjacent: undefined, overview: undefined, status: 404, messages: fallbackMessages };
          chapterState.saveBrowseList();
          setPage(failedPage);
          updatePageMetadata(failedPage);
          requestAnimationFrame(() => {
            if (request !== ticket) return;
            if (focusArticle && !settingsDialog?.open) document.getElementById('article-title')?.focus({ preventScroll: true });
            window.scrollTo(0, 0);
          });
        }
      }
    } finally {
      clearTimeout(loadingTimer);
      if (request === ticket) { setBusy(false); setShowLoading(false); }
    }
  }
  const downloadSummary = () => route() ? library().downloads[packId(route()!)] : undefined;
  const allAgesSaved = () => route()?.game === '7' && viiAges.every(age => saved().some(pack => pack.id === `7/${age}/${route()!.locale}`));
  const shellReady = () => offlineSetup() === 'ready';
  const setupMessage = () => {
    if (!downloadSummary() || setupError()) return '';
    switch (offlineSetup()) {
      case 'unavailable': return ui('offlineSetupUnavailable');
      case 'preparing': return ui('offlineSetupPreparing');
      case 'waiting': return ui('offlineSetupNeedsConnection');
      case 'ready': return '';
    }
  };
  function offlineStorageAvailable() {
    try { return import.meta.env.PROD && !!navigator.serviceWorker && !!window.caches; }
    catch { return false; }
  }
  async function prepareOffline() {
    if (setupController || !offlineStorageAvailable()) return;
    const pending = setupController = new AbortController();
    setSetupError(undefined);
    setOfflineSetup('preparing');
    try {
      const ready = await setupOffline(library().version, pending.signal);
      if (!pending.signal.aborted) setOfflineSetup(ready ? 'ready' : 'waiting');
    } catch (failure) {
      if (!pending.signal.aborted) {
        setOfflineSetup('waiting');
        setSetupError(uiError(failure, 'setupFailed'));
      }
    } finally { setupController = null; }
  }
  async function saveEdition() {
    const target = route(), request = ticket;
    if (!target || !downloadSummary() || !shellReady() || download()) return;
    const pending = controller = new AbortController();
    setDownload(true); setProgress(0); setDownloadError(undefined); setDownloadStatus(undefined);
    try {
      const packs = await Promise.all(downloadRoutes(library(), target).map(next => fetchJSON<Pack>(contentBase(library(), next) + '/pack.json', pending.signal)));
      pending.signal.throwIfAborted();
      void navigator.storage?.persist?.().catch(() => {});
      await installPacks(packs, { signal: pending.signal, progress: (done, total) => setProgress(total ? done / total : 0) });
      setSaved(await installedPacks());
      if (request === ticket) setDownloadStatus(packs.length === 3 ? 'agesSaved' : 'ready');
    } catch (failure) {
      setDownloadError(pending.signal.aborted ? { key: 'downloadCancelled' } : uiError(failure, 'downloadFailed'));
      pending.abort();
    }
    finally { setDownload(false); controller = null; }
  }
  async function removeEdition(id: string) {
    setDownloadError(undefined);
    try {
      await removePack(id);
      setSaved(await installedPacks());
      setDownloadStatus(undefined);
    } catch (failure) {
      setDownloadError(uiError(failure, 'removalFailed'));
    }
  }
  onSettled(() => {
    const narrow = matchMedia('(width < 1200px)');
    const updateLayout = () => {
      if (narrow.matches) navigation.rememberDesktopScroll();
      setMobile(narrow.matches);
    };
    updateLayout();
    narrow.addEventListener('change', updateLayout);
    const detectSystemLocale = () => browserLocale(navigator.languages?.length ? navigator.languages : [navigator.language], homeLocales.keys());
    const updateSystemLocale = () => setSystemLocale(detectSystemLocale());
    const updateStoredPreferences = (event: StorageEvent) => {
      if (event.key === languagePreferenceKey || event.key === null) setSavedLocale(storedLocale());
      if (event.key === null) visitedEditions.clear();
      else if (event.key.startsWith('civilopedia:last-visited:')) {
        if (event.newValue === null) visitedEditions.delete(event.key);
        else visitedEditions.set(event.key, event.newValue);
      }
      if (event.key === lastVisitedArticleKey || event.key === null || event.key.startsWith('civilopedia:last-visited:')) {
        setLastVisited(storedLastVisited());
      }
    };
    const detectedLocale = detectSystemLocale();
    const stored = storedLocale();
    const startupLocale = stored ?? detectedLocale;
    setSystemLocale(detectedLocale);
    setSavedLocale(stored);
    setLastVisited(storedLastVisited());
    addEventListener('languagechange', updateSystemLocale);
    addEventListener('storage', updateStoredPreferences);
    setHydrated(true); setOnline(navigator.onLine);
    const initialUrl = new URL(location.href);
    const pwaLaunch = parsePwaLaunch(initialUrl);
    const previous = pwaLaunch ? lastArticle() : undefined;
    if (!pwaLaunch) rememberVisit(page());
    const enablePickers = () => {
      const chapterFocused = document.activeElement?.matches('a#breadcrumb-chapter');
      setPickersReady(true);
      if (chapterFocused) requestAnimationFrame(() => {
        if (document.activeElement === document.body) document.getElementById('breadcrumb-chapter')?.focus({ preventScroll: true });
      });
    };
    if ('popover' in HTMLElement.prototype) enablePickers();
    else void import('@oddbird/popover-polyfill').then(enablePickers);
    if (!('interestForElement' in HTMLButtonElement.prototype)) void import('interestfor');
    const dismissTooltips = () => dismissChapterTooltips();
    addEventListener('scroll', dismissTooltips, true); addEventListener('resize', dismissTooltips);
    const connection = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine && !shellReady()) void prepareOffline();
    };
    addEventListener('online', connection); addEventListener('offline', connection);
    addEventListener('pagehide', chapterState.saveBrowseList);
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || anchor.target || anchor.download) return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || url.hash) return;
      const target = parseRoute(url.pathname);
      if (!target && parseHomeLocale(url.pathname, homeLocales) === undefined) return;
      event.preventDefault();
      const browse = anchor.closest<HTMLDialogElement>('.mobile-navigation') ?? undefined;
      const currentChapter = anchor.hasAttribute('data-chapter-switch') && anchor.hasAttribute('aria-current');
      if (currentChapter && page().article?.portraitChoices) choosePortrait(page().article, portraitIndex());
      if (browse && anchor.hasAttribute('aria-current')) {
        dismissMobileNavigation();
        browse.close('selected');
        return;
      }
      const currentEntry = anchor.getAttribute('aria-current') === 'page' && activeArticle()
        && url.pathname === location.pathname && anchor.closest('#article-results, .entry-picker');
      if (currentChapter || currentEntry) {
        if (busy() && url.pathname === location.pathname) {
          // Reselecting the visible entry supersedes an uncommitted switch.
          ++ticket;
          retryNavigation = undefined;
          setBusy(false);
          setShowLoading(false);
        }
        dismissChapterTooltips();
        const picker = anchor.closest<HTMLElement>('.chapter-picker, .entry-picker');
        if (picker?.matches(':is(:popover-open, .\\:popover-open)')) picker.hidePopover();
        return;
      }
      if (anchor.hasAttribute('data-chapter-switch')) {
        void navigate(url, 'push', 'chapter', browse);
        return;
      }
      const scrollToArticle = browse || (target?.id && mobile());
      const scroll = anchor.closest('.entry-picker') ? 'preserve' : scrollToArticle ? 'article' : 0;
      void navigate(url, 'push', scroll, browse, {
        resume: anchor.hasAttribute('data-home-edition') || anchor.hasAttribute('data-resume-edition'),
        language: anchor.hasAttribute('data-home-language') ? parseHomeLocale(url.pathname, homeLocales) : undefined,
        rememberHome: !!route() && anchor.hasAttribute('data-library-home'),
      });
    };
    const pop = (event: PopStateEvent) => {
      document.querySelector<HTMLDialogElement>('.mobile-navigation[open]')?.close('history');
      rememberScroll();
      entry = currentHistoryEntry(event.state);
      void navigate(new URL(location.href), 'pop', scrollPositions.get(entry) ?? event.state?.scroll ?? 0);
    };
    const originalRestoration = history.scrollRestoration;
    const stopChapterPrefetch = watchChapterIntent(prefetchChapter);
    entry = renderedEntry = currentHistoryEntry(history.state);
    document.addEventListener('click', click); addEventListener('popstate', pop); history.scrollRestoration = 'manual';
    const clearPwaLaunch = () => { delete document.documentElement.dataset.pwaLaunch; };
    const finishPwaLaunch = () => { requestAnimationFrame(clearPwaLaunch); };
    const launchHome = async (language: string, unavailable = false) => {
      try {
        const launched = navigate(new URL(homeHref(language), location.origin), 'launch');
        const request = ticket;
        if (await launched && request === ticket && unavailable && !navigator.onLine) setOfflineLaunchFallback(true);
      } finally {
        finishPwaLaunch();
      }
    };
    if (pwaLaunch) {
      const target = pwaLaunch.game ? gameRoute(pwaLaunch.game, startupLocale, previous) : previous;
      if (target) {
        const launched = navigate(new URL(href(target), location.origin), 'launch', 0, undefined, { resume: !!pwaLaunch.game });
        const request = ticket;
        void launched.then(ok => {
          if (ok || request !== ticket) finishPwaLaunch();
          else void launchHome(preferredLocale(), true);
        }, finishPwaLaunch);
      } else void launchHome(startupLocale);
    } else {
      clearPwaLaunch();
      if (initialUrl.pathname === '/') {
        initialUrl.pathname = homeHref(requestedHomeLocale(initialUrl, startupLocale));
        // The root path alone is a language-neutral entry point.
        if (initialUrl.searchParams.has('lang') && initialUrl.searchParams.get('lang') !== 'en-US') initialUrl.searchParams.delete('lang');
        if (page().offline || initialUrl.href !== location.href || parseHomeLocale(initialUrl.pathname, homeLocales) !== locale()) {
          void navigate(initialUrl, 'replace', history.state?.scroll ?? 0);
        }
      } else if (page().offline) {
        void navigate(initialUrl, 'replace', history.state?.scroll ?? 0);
      } else if (route()) {
        const url = new URL(location.href);
        const target = route()!;
        setCatalogLoading(true);
        void withEdition(library(), target, false, version =>
          json<Catalog>(contentBase({ version }, target) + '/catalog.json', { priority: 'low' } as RequestInit)).then(catalog => {
          // A cancelled navigation changes the ticket but leaves this same
          // article on screen. Its initial catalog is still needed for search.
          if (page() === initial) setPage({ ...initial, catalog });
        }).catch(failure => {
          if (page() !== initial || busy() || error()) return;
          const problem = uiError(failure, 'loadFailed');
          retryNavigation = problem.key === 'releaseChanged'
            ? () => location.reload()
            : () => void navigate(url, 'replace', 'preserve');
          setError(problem);
        }).finally(() => setCatalogLoading(false));
      }
    }
    if (import.meta.env.DEV && 'serviceWorker' in navigator) {
      // Retire a worker left by previews that previously shared the dev origin.
      void navigator.serviceWorker.getRegistration('/').then(async registration => {
        if (registration?.scope !== location.origin + '/') return;
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (worker?.scriptURL !== location.origin + '/sw.js') return;
        await registration.unregister();
        if (navigator.serviceWorker.controller) location.reload();
      }).catch(failure => setSetupError(uiError(failure, 'setupFailed')));
    }
    let offlineIdle: number | undefined, offlineTimer: ReturnType<typeof setTimeout> | undefined, offlineLoad: (() => void) | undefined;
    const workers = offlineStorageAvailable() ? navigator.serviceWorker : undefined;
    const reportRelease = () => workers?.controller?.postMessage({ release: initial.library.version });
    if (workers) {
      workers.addEventListener('controllerchange', reportRelease);
      reportRelease();
      const startOffline = () => {
        if ('requestIdleCallback' in window) offlineIdle = requestIdleCallback(() => { offlineIdle = undefined; void prepareOffline(); }, { timeout: 1000 });
        else offlineTimer = setTimeout(() => { offlineTimer = undefined; void prepareOffline(); }, 150);
      };
      if (document.readyState === 'complete') startOffline();
      else {
        offlineLoad = () => { offlineLoad = undefined; startOffline(); };
        addEventListener('load', offlineLoad, { once: true });
      }
      void installedPacks().then(setSaved).catch(failure => setDownloadError(uiError(failure, 'storageFailed')));
      void reconcilePacks().catch(() => {});
    }
    return () => {
      ++ticket;
      if (offlineIdle !== undefined && 'cancelIdleCallback' in window) cancelIdleCallback(offlineIdle);
      if (offlineTimer !== undefined) clearTimeout(offlineTimer);
      if (offlineLoad) removeEventListener('load', offlineLoad);
      document.removeEventListener('click', click);
      stopChapterPrefetch();
      removeEventListener('popstate', pop);
      removeEventListener('online', connection); removeEventListener('offline', connection);
      removeEventListener('pagehide', chapterState.saveBrowseList);
      removeEventListener('languagechange', updateSystemLocale);
      removeEventListener('storage', updateStoredPreferences);
      clearPwaLaunch();
      workers?.removeEventListener('controllerchange', reportRelease);
      narrow.removeEventListener('change', updateLayout);
      removeEventListener('scroll', dismissTooltips, true); removeEventListener('resize', dismissTooltips);
      controller?.abort();
      setupController?.abort();
      history.scrollRestoration = originalRestoration;
    };
  });
  function navigateFromSelect(select: HTMLSelectElement, current: string, path: string, scroll: ScrollIntent = 0, options?: NavigationOptions) {
    select.value = current;
    void navigate(new URL(path, location.href), 'push', scroll, undefined, options);
  }
  function skipToChapter(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    const target = document.getElementById('breadcrumb-chapter');
    if (!target) return;
    event.preventDefault();
    target.focus();
  }
  const LanguageSelect = (props: { id: string; labelledBy?: string }) => <>
    <Show when={!props.labelledBy}>
      <label class="sr-only" for={props.id}>{ui('language')}</label>
    </Show>
    <select class="header-select language-select" id={props.id} name="language" aria-labelledby={props.labelledBy}
      onChange={event => {
        const selected = event.currentTarget.value;
        const current = route();
        const homeLanguage = props.id === 'home-language';
        const path = homeLanguage ? homeHref(selected) : href({ ...current!, locale: selected });
        const scroll = !homeLanguage && current?.id && mobile() ? 'article' : 0;
        navigateFromSelect(event.currentTarget, locale(), path, scroll, { language: selected });
      }}>
      <For each={props.id === 'home-language' ? homeOptions : profile()?.locales} keyed={option => option.id}>
        {option => <option value={option().id} lang={option().id} selected={option().id === locale()}>{option().name}</option>}
      </For>
    </select>
  </>;
  const showDialogNavigationError = () => error() && error()?.key !== 'offlineEditionMissing';
  const NavigationError = () => <p role="alert" class="error">{errorText(error()!)} <button
    disabled={error()?.key === 'releaseChanged' && !online()}
    onClick={() => retryNavigation?.()}>{ui(error()?.key === 'releaseChanged' ? 'refreshPage' : 'retry')}</button></p>;
  const ArticleHeading = () => <div class={['article-heading', { 'sr-only': !route() && page().status === 200 }]}>
    <Show when={route()}><p class="eyebrow">{displayGame()} · {route()!.locale}</p></Show>
    <h1 id="article-title" tabindex="-1">{plain(title())}</h1>
  </div>;
  const ArticleBreadcrumb = () => (
    <Breadcrumb ready={pickersReady()} mobile={mobile()} route={route()!} catalog={page().catalog} chapterLink={chapterSwitchLink}
      chapterState={chapterState} chapterLabel={page().article?.section ?? currentEditionName()} title={title()}
      labels={{ breadcrumb: ui('breadcrumb'), browse: ui('browse'), chapter: ui('chapter'), entry: ui('entry'), search: ui('search'), searchTab: ui('searchTab'), close: ui('close') }}
      onMobileDismiss={dismissMobileNavigation} rememberSearchScroll={navigation.rememberSearchScroll} mobileStatus={() => <>
        <p class="navigation-status" role="status">{loadingText()}</p>
        <Show when={showDialogNavigationError()}><NavigationError /></Show>
      </>}
      mobileArticles={(browseOnly, onSearch) => <ArticleNavigator navigating={busy()} interactive mobile browseOnly={browseOnly()} onSearch={onSearch}
        route={route()!} catalog={page().catalog} navigation={navigation} labels={searchLabels()} />} />
  );
  return <div class="app" data-game={route()?.game} data-section={route()?.section || undefined} data-release={hydrated() || !initial.route ? library().version : undefined} data-hydrated={hydrated() ? 'true' : 'false'}>
    <a class="skip" href="#article-title">{ui('skipArticle')}</a>
    <Show when={page().catalog?.sections.some(section => section.id === route()?.section)}><a class="skip skip-chapter" href="#breadcrumb-chapter" onClick={skipToChapter}>{ui('skipChapter')}</a></Show>
    <header class="masthead"><div class="brand-group"><a class="brand-seal" href={homeLink()} data-library-home="" aria-label={ui('home')}><img class="seal" src="/icons/icon-192.png" width="144" height="144" alt="" /></a><div class="brand-copy"><a class="brand" href={homeLink()} data-library-home="">{ui('brand')}</a><Show when={route()} fallback={<small class="brand-subtitle">{ui('homeSubtitle')}</small>}><Show when={hydrated()} fallback={<div class="header-selectors header-context"><span class="header-select header-select-static">{displayGame()}</span><Show when={profile()}><span class="header-select header-select-static">{selectorEditionName(profile()!)}</span></Show></div>}><div class="header-selectors">
      <label class="sr-only" for="game">{ui('game')}</label><select class="header-select" id="game" name="game" value={route()!.game} onChange={event => {
        const target = gameRoute(event.currentTarget.value as Game);
        if (target) navigateFromSelect(event.currentTarget, route()!.game, editionDestination(target, profileFor(library(), target)), 0, { resume: true });
      }}><For each={library().games}>{game => <option value={game.id}>{gameName(game, route()!.locale)}</option>}</For></select>
      <label class="sr-only" for="edition">{ui(route()!.game === '7' ? 'age' : route()!.game === '6' ? 'ruleset' : 'edition')}</label>
      <select class="header-select" id="edition" name="edition" value={route()!.profile} onChange={event => {
        const { path, resume } = variantDestination(event.currentTarget.value);
        navigateFromSelect(event.currentTarget, route()!.profile, path, 'edition', { resume });
      }}>
        {/* Language changes can update option text without changing the selected option. */}
        <button type="button">{profile() ? selectorEditionName(profile()!) : ''}</button>
        <For each={currentGame()?.profiles}>{edition => <option value={edition.id}>{selectorEditionName(edition)}</option>}</For>
      </select>
    </div></Show></Show></div></div><div class="header-actions"><Show when={route()} fallback={<div class="header-language home-language"><Show when={hydrated()} fallback={<><span class="language-label sr-only">{ui('language')}</span><span class="header-select language-select header-select-static" lang={locale()}>{currentLocaleName()}</span></>}><LanguageSelect id="home-language" /></Show></div>}>
      <Show when={profile()}><div class="header-language"><Show when={hydrated()} fallback={<span class="header-select language-select header-select-static" lang={locale()}>{currentLocaleName()}</span>}><LanguageSelect id="language" /></Show></div></Show>
    </Show><Show when={hydrated()} fallback={<span class="settings-slot" aria-hidden="true" />}><button type="button" class="settings-link" aria-label={ui('settings')} aria-haspopup="dialog" onClick={() => { settingsDialog?.showModal(); setSettingsOpen(true); if (offlineSetup() === 'unavailable') void prepareOffline(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m10 1-1 3-2 1-3-1-3 5 2 2v2l-2 2 3 5 3-1 2 1 1 3h5l1-3 2-1 3 1 3-5-2-2v-2l2-2-3-5-3 1-2-1-1-3zm2.5 6a5 5 0 1 1 0 10 5 5 0 0 1 0-10" /></svg></button></Show></div></header>
    <Show when={route() && page().catalog}><nav class="chapter-nav" aria-label={ui('chapters')}><For each={primarySections()} keyed={section => section.id}>{section => <ChapterLink url={chapterSwitchLink(section())} icon={section().icon} label={route()!.locale === 'en-US' && section().id === 'wonders' ? 'Wonders' : route()!.locale === 'en-US' && section().id === 'civilizations' ? 'Civilizations' : plain(section().name)} current={route()!.section === section().id} />}</For></nav></Show>
    <div class={route() && page().catalog ? 'workspace' : 'landing'}>
      <Show when={!mobile() && route() && (hydrated() || !!route()!.id) && page().catalog}><Rail><ArticleNavigator navigating={busy()} interactive={hydrated()} route={route()!} catalog={page().catalog!} navigation={navigation} labels={searchLabels()} /></Rail></Show>
      <main>
        <p class="navigation-status" role="status">{settingsOpen() ? '' : loadingText()}</p>
        <Show when={error() && !settingsOpen()}><NavigationError /></Show>
        <Show when={route() && !page().article}><ArticleBreadcrumb /></Show>
        <div aria-busy={busy() ? 'true' : 'false'}>
          <Show when={!page().article && !chapterSection()}><ArticleHeading /></Show>
          <Show when={page().status === 404}><p>{ui('unavailableDetail')}</p><a href={homeLink()}>{ui('library')}</a></Show>
          <Show when={!route()}>
            <Show when={offlineLaunchFallback()}>
              <section aria-label={ui('offline')} class="offline-launch">
                <p>{ui('offlineEditionMissing')}</p>
                <Show when={saved().length}>
                  <h2>{ui('saved')}</h2>
                  <ul><For each={saved()}>{pack => {
                    const edition = () => savedEdition(pack);
                    return <li><a lang={edition().target.locale} href={editionDestination(edition().target, profileFor(library(), edition().target))} data-resume-edition="">{edition().label}</a></li>;
                  }}</For></ul>
                </Show>
              </section>
            </Show>
            <div class="game-grid"><For each={library().games}>{game => <article class="game-card">
              <h2>{gameName(game, locale())}</h2>
              <ul class="game-editions" role="list"><For each={game.profiles}>{edition => {
                const language = () => localeFor(edition, locale());
                const target = () => ({ game: game.id, profile: edition.id, locale: language(), section: '', id: '' });
                const name = () => profileName(edition, language());
                const destination = () => editionDestination(target(), edition);
                const resumedTitle = () => editionResumeTitle(target());
                const continueParts = () => ui('continueReading').split('{title}');
                return <li class="edition-row"><a href={destination()} data-home-edition="" data-last-visited={resumedTitle() ? '' : undefined}>
                  <span lang={language()}>{name()}</span>
                  <Show when={resumedTitle()} fallback={<small class="edition-stats">{countLabel('articleCount', edition.articles)} · {countLabel('languageCount', edition.locales.length)}</small>}>
                    {title => <small class="edition-stats edition-resume">{continueParts()[0]}<span lang={language()}>{title()}</span>{continueParts()[1] ?? ''}</small>}
                  </Show>
                </a></li>;
              }}</For></ul>
            </article>}</For></div>
          </Show>
          <Show when={chapterSection()}>{section => <ChapterOverview section={section()} overview={chapterOverviewData()} game={route()!.game} title={plain(title())}
            eyebrow={[displayGame(), currentEditionName()].filter(Boolean).join(' · ')} count={countLabel('articleCount', section().count)} itemLink={itemLink} />}</Show>
          <Show when={activeArticle()}>{article => <article class={['article-layout', { 'article-intro': civ5Home() }]}>
            <ArticleBreadcrumb />
            <ArticleHeading />
            <Show when={articleChapters().body.length || article().notices.length || !article().chapters.length}>
              <div class="article-copy article-body">
                <For each={article().notices}>{notice => <p class="notice">{notice}</p>}</For>
                <ArticleChapters chapters={articleChapters().body} title={plain(title())} game={route()!.game} icons={article().icons} labelIcon={articleIconLabel(route()!, messages())} />
                <Show when={!article().chapters.length}><p>{ui('referenceOnly')}</p></Show>
              </div>
            </Show>
            <Show when={portrait() || factGroups().length || article().quotes.length}>
              <div class="article-sidebar">
                <Show when={portrait()}>{image => <figure class="article-portrait"><GameImage image={image()} label={civ5Home() ? undefined : plain(title())} class="portrait" priority /></figure>}</Show>
                <Show when={factGroups().length || article().quotes.length}>
                  <div class="article-reference">
                    <Show when={factGroups().length}>
                      <aside class="facts facts-panel" aria-label={ui('facts')}>
                        <For each={factGroups()} keyed={group => group.heading}>{group => (
                          <section>
                            <Show when={group().heading}><h2>{group().heading}</h2></Show>
                            <For each={group().items.flatMap(box => box.rows)} keyed={factKey}>{row => {
                              const kind = untrack(row).kind;
                              return kind === 'separator' ? <hr /> :
                                kind === 'header' ? <h3><RichText text={row().text} icons={article().icons} /></h3> :
                                <div class={kind === 'icons' ? 'fact-row icon-group' : 'fact-row'}>
                                  <For each={row().links} keyed={link => link.target ?? link.text}>{link => (
                                    <div class="fact-link">
                                      <Show when={link().image}><GameImage image={link().image!} /></Show>
                                      <div>
                                        <Show when={link().target} fallback={<RichText text={link().text} icons={article().icons} />}>
                                          <a href={itemLink(link().target!)}><RichText text={link().text} icons={article().icons} /></a>
                                        </Show>
                                        <Show when={link().detail}><small><RichText text={link().detail!} icons={article().icons} /></small></Show>
                                      </div>
                                    </div>
                                  )}</For>
                                  <For each={row().images} keyed={image => image.src}>{image => <GameImage image={image()} />}</For>
                                  <Show when={row().target && row().value === undefined} fallback={<span><RichText text={row().text} icons={article().icons} /></span>}>
                                    <a href={itemLink(row().target!)}><RichText text={row().text} icons={article().icons} /></a>
                                  </Show>
                                  <Show when={row().value !== undefined}>
                                    <Show when={row().target} fallback={<span class="fact-value"><RichText text={row().value!} icons={article().icons} /></span>}>
                                      <a class="fact-value" href={itemLink(row().target!)}><RichText text={row().value!} icons={article().icons} /></a>
                                    </Show>
                                  </Show>
                                </div>;
                            }}</For>
                          </section>
                        )}</For>
                      </aside>
                    </Show>
                    <ArticleQuotes quotes={article().quotes} icons={article().icons} />
                  </div>
                </Show>
              </div>
            </Show>
            <Show when={articleChapters().history.length}>
              <div class="article-copy article-history">
                <ArticleChapters chapters={articleChapters().history} title={plain(title())} game={route()!.game} icons={article().icons} />
              </div>
            </Show>
          </article>}</Show>
          <Show when={page().adjacent}>{adjacent => (
            <nav class="adjacent-entries" aria-label={ui('adjacentEntries')}>
              <Show when={adjacent().previous}>{entry => (
                <a rel="prev" href={itemLink(entry().path)}>
                  <span class="entry-direction"><span aria-hidden="true">← </span>{ui('previousEntry')}</span>
                  <EntryLabel name={adjacentEntryName(entry(), page().catalog)} portrait={entry().portrait} />
                </a>
              )}</Show>
              <Show when={adjacent().next}>{entry => (
                <a rel="next" href={itemLink(entry().path)}>
                  <span class="entry-direction">{ui('nextEntry')}<span aria-hidden="true"> →</span></span>
                  <EntryLabel name={adjacentEntryName(entry(), page().catalog)} portrait={entry().portrait} />
                </a>
              )}</Show>
            </nav>
          )}</Show>
        </div>
        <footer class="page-footer">
          <Show when={!route() && page().status === 200 && homeOptions.length > 1}>
            <nav class="footer-links" aria-label={ui('language')}><For each={homeOptions}>{option => <a href={homeHref(option.id)} lang={option.id} data-home-language="" aria-current={option.id === locale() ? 'page' : undefined}>{option.name}</a>}</For></nav>
          </Show>
          <Show when={route()?.id && page().status === 200}>
            <nav class="footer-links" aria-label={ui('browse')}><a href={href({ ...route()!, id: '' })}>{plain(page().article?.section ?? currentEditionName())}</a><For each={editionVariants()}>{edition => {
              const destination = () => variantDestination(edition.id);
              return <a href={destination().path} data-resume-edition={destination().resume ? '' : undefined}>{selectorEditionName(edition)}</a>;
            }}</For>
              <Show when={page().article?.wikipedia}>{entry => {
                const variant = () => entry().language === 'zh' ? wikipediaVariants[locale()] : undefined;
                const destination = () => {
                  const code = variant();
                  return code ? entry().href.replace('/wiki/', `/${code}/`) : entry().href;
                };
                return <a href={destination()} hreflang={variant() ? locale() : entry().language}>Wikipedia · <span lang={entry().displayTitle ? locale() : entry().language}>{entry().displayTitle ?? entry().title}{entry().fallback ? ' (English)' : ''}</span></a>;
              }}</Show>
            </nav>
          </Show>
          <p>{ui('footer')}</p>
          <p><For each={websiteSourceLicense()}>{part => {
            if (part === '{source}') return <a href="https://github.com/lonr/civilopedia">{ui('websiteSource')}</a>;
            if (part === 'CC BY-NC-SA 4.0') return <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">{part}</a>;
            return part;
          }}</For>{import.meta.env.PROD && <> · <a href={thirdPartyNotices} rel="nofollow" lang="en">Third-party notices</a></>}</p>
        </footer>
      </main>
    </div>
    <dialog class="settings-dialog" onClose={() => setSettingsOpen(false)} ref={element => { settingsDialog = element; }} aria-labelledby="settings-title">
      <header class="settings-heading">
        <h2 id="settings-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9.2 3 .7-1h4.2l.7 1 .4 1.8 1.6.9 1.8-.5 1.3.1 2.1 3.6-.6 1.2-1.4 1.3v1.8l1.4 1.3.6 1.2-2.1 3.6-1.3.1-1.8-.5-1.6.9-.4 1.8-.7 1H9.9l-.7-1-.4-1.8-1.6-.9-1.8.5-1.3-.1L2 15.7l.6-1.2L4 13.2v-1.8l-1.4-1.3L2 8.9l2.1-3.6 1.3-.1 1.8.5 1.6-.9Z" /><circle cx="12" cy="12.3" r="3" /></svg>{ui('settings')}</h2>
        <form method="dialog"><button class="settings-close" autofocus aria-label={ui('close')}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></form>
      </header>
      <div class="settings-body">
        <p class="navigation-status" role="status">{settingsOpen() ? loadingText() : ''}</p>
        <Show when={profile()}>
          <section class="settings-language" aria-labelledby="settings-language-title">
            <h3 id="settings-language-title">{ui('language')}</h3>
            <LanguageSelect id="settings-language" labelledBy="settings-language-title" />
          </section>
        </Show>
        <Show when={showDialogNavigationError() && settingsOpen()}><NavigationError /></Show>
        <Show when={downloadError() && settingsOpen()}><p role="alert" class="error">{errorText(downloadError()!)}</p></Show>
        <section class="downloads" aria-labelledby="downloads-title">
          <h3 id="downloads-title">{ui('offline')}</h3>
          <p class="download-description">{ui(route()?.game === '7' ? 'ageDownload' : 'editionDownload')}</p>
          <Show when={route()} fallback={<p class="download-empty">{ui('openEdition')}</p>}>
            <p class="download-edition">{displayGame()} · {route()!.game === '7' ? currentGame()?.profiles.map(editionName).join(' · ') : currentEditionName()} · {profile()?.locales.find(locale => locale.id === route()!.locale)?.name}</p>
            <Show when={downloadSummary()}>{summary => <div class="download-summary"><p>{countLabel('fileCount', summary().files)} · {sizeLabel(summary().bytes)}</p><button disabled={!shellReady() || download()} onClick={() => void saveEdition()}>{ui(route()?.game === '7' ? 'downloadGame' : 'download')}</button></div>}</Show>
          </Show>
          <Show when={setupError() && settingsOpen()}><p role="alert" class="error">{errorText(setupError()!)} <Show when={offlineSetup() !== 'unavailable'}><button disabled={!online()} onClick={() => void prepareOffline()}>{ui('retrySetup')}</button></Show></p></Show>
          <Show when={download()}><div class="download-progress"><progress max="1" value={progress()} aria-label={ui('offline')} /><button onClick={() => controller?.abort()}>{ui('cancel')}</button></div></Show>
          <p class="download-status" role="status">{download() ? `${ui('downloading')} ${progressLabel()}` : setupMessage() || (downloadStatus() || allAgesSaved() ? ui(downloadStatus() ?? 'agesSaved') : '')}</p>
          <div class="saved-downloads">
            <h4>{ui('saved')}</h4>
            <Show when={!saved().length}><p>{ui('noneSaved')}</p></Show>
            <ul><For each={saved()}>{pack => {
              const edition = () => savedEdition(pack);
              return <li><div><a lang={edition().target.locale} onClick={() => settingsDialog?.close()} href={editionStartHref(edition().target, profileFor(library(), edition().target))}>{edition().label}</a><span class="saved-size">{sizeLabel(pack.bytes)}</span></div><button disabled={download()} onClick={() => void removeEdition(pack.id)}>{ui('remove')}</button></li>;
            }}</For></ul>
          </div>
        </section>
      </div>
      <footer class="settings-footer"><p class="settings-status" role="status"><span class={online() ? 'connection-dot' : 'connection-dot is-offline'} aria-hidden="true" />{ui(online() ? 'online' : 'offlineReading')}</p><form method="dialog"><button class="settings-done">{ui('done')}</button></form></footer>
    </dialog>
  </div>;
}
