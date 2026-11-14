import { createSignal, createMemo, createDeferred, createUniqueId, isPending, until, onSettled, For, Show } from 'solid-js';
import { getRequestEvent } from '@solidjs/web';
import { href, parseRoute, profileFor, initialPage, contentBase, articlePath, packId, plain, type Route, type Page, type Catalog, type Article, type Game, type Pack, type Image } from './app/model';
import RichText, { GameImage, RichTextBlocks } from './app/RichText';
import Rail from './app/Rail';
import EntryGroup from './app/EntryGroup';
import { indexCatalog, searchCatalog, yieldToInput } from './app/search';
import { installedPacks, installPacks, downloadRoutes, viiAges, removePack, type InstalledPack } from './offline/packs';
import './app/style.css';
import combatAtlas from '../public/images/game/FontIcons-6b01f6218eef.webp';
import chapterAtlas from '../public/images/game/CivilopediaChapter32-aa643f015ab1.webp';

const chapterCells: Record<string, number> = {
  home: 15, concepts: 11, ages: 3, civilizations: 6, leaders: 7, citystates: 6, 'city-states': 6,
  districts: 4, buildings: 12, wonders: 5, units: 14, unitpromotions: 8, promotions: 8,
  greatpeople: 13, people: 13, technologies: 10, civics: 9, policies: 9, culture: 9,
  governments: 2, government: 2, religions: 3, religion: 3, features: 16, terrain: 14,
  map: 14, resources: 0, improvements: 1,
};
function ChapterIcon(props: { section: string; image?: Image }) {
  const cell = () => chapterCells[props.section] ?? 11;
  return <Show when={props.image} fallback={<Show when={props.section === 'units'} fallback={<svg class="chapter-icon" viewBox={`${cell() % 8 * 32} ${Math.floor(cell() / 8) * 32} 32 32`} aria-hidden="true"><image href={chapterAtlas} width="256" height="256" /></svg>}><svg class="chapter-icon combat-icon" viewBox="88 0 22 22" aria-hidden="true"><image href={combatAtlas} width="242" height="550" /></svg></Show>}><GameImage image={props.image!} class="chapter-icon chapter-native-icon" /></Show>;
}

function ChapterLink(props: { url: string; section: string; icon?: Image; label: string; current: boolean }) {
  const tooltipId = createUniqueId();
  let link!: HTMLAnchorElement;
  function positionTooltip(event: ToggleEvent & { currentTarget: HTMLDivElement }) {
    if (event.newState !== 'open') return;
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
  return <><a ref={link} href={props.url} aria-label={props.label} {...{ interestfor: tooltipId }} aria-current={props.current ? 'page' : undefined}><ChapterIcon section={props.section} image={props.icon} /></a><div id={tooltipId} class="chapter-tooltip" popover="hint" role="tooltip" onBeforeToggle={positionTooltip}>{props.label}</div></>;
}

function dismissChapterTooltips(except?: HTMLElement) {
  document.querySelectorAll<HTMLElement>('.chapter-tooltip').forEach(tooltip => {
    if (tooltip !== except && tooltip.matches(':is(:popover-open, .\\:popover-open)')) tooltip.hidePopover();
  });
}

const requests = new Map<string, Promise<any>>();
async function json<T>(url: string): Promise<T> {
  if (!requests.has(url)) requests.set(url, fetch(url).then(response => {
    if (!response.ok) throw new Error('This edition is unavailable. Connect to the internet or install it for offline reading.');
    return response.json();
  }).catch(error => { requests.delete(url); throw error; }));
  return requests.get(url)!;
}
const english = { search: 'Search articles', chapter: 'Chapter', game: 'Game', language: 'Language', edition: 'Ruleset / Age', settings: 'Settings', close: 'Close', offline: 'Offline downloads', download: 'Save this edition', downloadGame: 'Save all three Ages', cancel: 'Cancel', remove: 'Remove', empty: 'No matching articles', browse: 'Browse chapters', ready: 'Saved for offline reading', unavailable: 'Article unavailable' };
const chinese: typeof english = { search: '搜索词条', chapter: '章节', game: '游戏', language: '语言', edition: '规则 / 时代', settings: '设置', close: '关闭', offline: '离线下载', download: '保存当前版本', downloadGame: '保存全部三个时代', cancel: '取消', remove: '移除', empty: '没有匹配词条', browse: '浏览章节', ready: '已保存，可离线阅读', unavailable: '词条不可用' };
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
export default function App() {
  const [page, setPage] = createSignal(import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage());
  const [query, setQuery] = createSignal(''), [chapter, setChapter] = createSignal(page().route?.section ?? '');
  const [searchQuery, setSearchQuery] = createSignal('');
  const [error, setError] = createSignal(''), [busy, setBusy] = createSignal(false), [hydrated, setHydrated] = createSignal(false);
  const [saved, setSaved] = createSignal<InstalledPack[]>([]), [download, setDownload] = createSignal(false), [progress, setProgress] = createSignal(0), [estimate, setEstimate] = createSignal<Pack[] | null>(null);
  const [shellReady, setShellReady] = createSignal(false), [online, setOnline] = createSignal(true);
  const [checkingDownload, setCheckingDownload] = createSignal(false);
  const [downloadStatus, setDownloadStatus] = createSignal('');
  const [settingsOpen, setSettingsOpen] = createSignal(false);
  let settingsDialog: HTMLDialogElement | undefined;
  let estimateTicket = 0;
  let ticket = 0, controller: AbortController | null = null;
  const library = () => page().library;
  const route = () => page().route;
  const ui = (key: keyof typeof english) => (route()?.locale.startsWith('zh-') ? chinese : english)[key];
  const profile = () => route() ? profileFor(library(), route()!) : undefined;
  const catalog = createMemo(() => page().catalog);
  const index = createMemo(() => indexCatalog(catalog()));
  const items = () => index().items;
  const current = () => items().find(item => item.path === (route() ? articlePath(route()!) : ''));
  const results = createDeferred(() => {
    const source = index(), term = searchQuery(), section = chapter();
    const compute = () => searchCatalog(source, term, section);
    // Initial SSR/hydration and clearing are synchronous. Subsequent searches
    // yield a browser task; createDeferred keeps previous results visible and
    // prevents an obsolete async answer from replacing a newer query.
    return import.meta.env.SSR || !term.trim() ? compute() : yieldToInput().then(compute);
  });
  const groups = createMemo(() => [...results().groups.keys()]);
  // Catalog order comes from each game's extracted Civilopedia chapters.
  const primarySections = () => page().catalog?.sections ?? [];
  const title = () => page().status === 404 ? ui('unavailable') : page().article?.title ?? (route()?.section ? page().catalog?.sections.find(section => section.id === route()!.section)?.name : profile()?.name) ?? 'Knowledge shapes civilization.';
  function defaultRoute(game: Game): Route {
    const target = library().games.find(row => row.id === game)!;
    const preferred = target.profiles.at(-1)!;
    return { game, profile: preferred.id, locale: preferred.locales.some(locale => locale.id === route()?.locale) ? route()!.locale : 'en-US', section: '', id: '' };
  }
  function variantLink(profileId: string): string {
    const next = { ...route()!, profile: profileId };
    const match = current()?.variants[profileId];
    const [section = '', id = ''] = match?.split('/') ?? [];
    return href({ ...next, section, id });
  }
  const itemLink = (path: string) => { const [section, id] = path.split('/'); return href({ ...route()!, section, id }); };
  async function searchKey(event: KeyboardEvent) {
    // IME confirmation and native editing/modifier shortcuts belong to the input.
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const input = document.getElementById('search') as HTMLInputElement | null;
    if (!input?.value.trim() || !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return;
    const target = event.target;
    if (target !== input && !(target instanceof HTMLAnchorElement)) return;
    if (event.key === 'Escape') { event.preventDefault(); input.focus({ preventScroll: true }); return; }
    // Result links retain their native Enter behavior and browser link actions.
    if (event.key === 'Enter' && target !== input) return;
    event.preventDefault();
    const value = input.value;
    await until(results);
    // Do not move focus or open an old result after further typing/navigation.
    if (!input.isConnected || input.value !== value || document.activeElement !== target) return;
    const links = [...document.querySelectorAll<HTMLAnchorElement>('#article-results a')].filter(link => link.checkVisibility());
    if (!links.length) return;
    if (event.key === 'Enter') { links[0].click(); return; }
    const position = links.indexOf(target as HTMLAnchorElement);
    if (event.key === 'ArrowUp' && position === 0) { input.focus({ preventScroll: true }); return; }
    const next = position < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
      : Math.min(links.length - 1, position + (event.key === 'ArrowDown' ? 1 : -1));
    links[next].focus({ preventScroll: true });
    links[next].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  async function navigate(url: URL, mode: 'push' | 'pop' | 'replace' = 'push', scroll = 0) {
    dismissChapterTooltips();
    const next = parseRoute(url.pathname), request = ++ticket;
    setBusy(true); setError('');
    try {
      let catalog: Catalog | null = null, article: Article | null = null;
      if (url.pathname !== '/') {
        if (!next || !profileFor(library(), next)) throw new Error('This edition or language is not available.');
        if (!navigator.onLine && !(await installedPacks()).some(pack => pack.id === packId(next) && pack.version === library().version)) throw new Error('This edition is not installed for offline reading.');
        catalog = await json<Catalog>(contentBase(library(), next) + '/catalog.json');
        if (next.section && !catalog.sections.some(section => section.id === next.section)) throw new Error('This chapter does not exist.');
        if (next.id) {
          const data = await json<Record<string, Article>>(contentBase(library(), next) + '/' + next.section + '.json');
          article = data[articlePath(next)]; if (!article) throw new Error('This article does not exist.');
        }
      }
      if (request !== ticket) return;
      const same = next && route() && packId(next) === packId(route()!);
      if (!same) { setQuery(''); setSearchQuery(''); setChapter(next?.section ?? ''); setEstimate(null); setDownloadStatus(''); }
      else setChapter(next?.section ?? '');
      if (mode === 'push') { history.replaceState({ scroll: scrollY }, ''); history.pushState({ scroll: 0 }, '', url.pathname); }
      if (mode === 'replace') history.replaceState({ scroll: 0 }, '', url.pathname);
      setPage({ route: next, library: library(), catalog, article, status: 200 });
      document.title = `${plain(article?.title ?? (next ? profileFor(library(), next)!.name : 'Civilopedia'))} · Civilopedia`;
      document.documentElement.lang = next?.locale ?? 'en-US';
      // SSG metadata must follow CSR transitions, including returning home.
      if (library().site) {
        let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
        if (!canonical) { canonical = document.createElement('link'); canonical.rel = 'canonical'; document.head.append(canonical); }
        canonical.href = new URL(url.pathname, library().site!).href;
      }
      document.querySelectorAll('link[rel="alternate"][hreflang]').forEach(link => link.remove());
      if (next && library().site) for (const locale of profileFor(library(), next)!.locales) {
        const link = document.createElement('link'); link.rel = 'alternate'; link.hreflang = locale.id; link.href = new URL(href({ ...next, locale: locale.id }), library().site!).href; document.head.append(link);
      }
      let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
      if (library().noindex || next && profileFor(library(), next)?.status === 'pilot') {
        if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; document.head.append(robots); } robots.content = 'noindex';
      } else robots?.remove();
      document.querySelector('meta[name="description"]')?.setAttribute('content', article ? plain(article.chapters[0]?.paragraphs[0] ?? article.title).slice(0, 170) : 'Explore Civilization V, VI and VII.');
      requestAnimationFrame(() => { document.getElementById('article-title')?.focus({ preventScroll: true }); window.scrollTo(0, scroll); });
    } catch (failure) {
      if (request === ticket) {
        setError(failure instanceof Error ? failure.message : 'Content could not be loaded.');
        if (page().offline || !navigator.onLine && mode === 'replace') setPage({ ...page(), route: next, catalog: null, article: null, status: 404 });
        else if (mode === 'pop') history.replaceState({ scroll: 0 }, '', route() ? href(route()!) : '/');
      }
    } finally { if (request === ticket) setBusy(false); }
  }
  const downloadBytes = () => estimate()?.reduce((sum, pack) => sum + pack.bytes, 0) ?? 0;
  const downloadFiles = () => estimate()?.reduce((sum, pack) => sum + pack.assets.length, 0) ?? 0;
  const allAgesSaved = () => route()?.game === '7' && viiAges.every(age => saved().some(pack => pack.id === `7/${age}/${route()!.locale}` && pack.version === library().version));
  async function prepareDownload() {
    const target = route(), request = ticket;
    if (!target || estimate() || download()) return;
    const check = ++estimateTicket;
    setCheckingDownload(true); setDownloadStatus('');
    try {
      setError('');
      const packs = await Promise.all(downloadRoutes(library(), target).map(next => json<Pack>(contentBase(library(), next) + '/pack.json')));
      if (check === estimateTicket && request === ticket) setEstimate(packs);
    } catch (failure) { if (check === estimateTicket && request === ticket) setError(String(failure)); }
    finally { if (check === estimateTicket) setCheckingDownload(false); }
  }
  async function saveEdition() {
    const packs = estimate();
    if (!packs || !shellReady() || download()) return;
    controller = new AbortController(); setDownload(true); setProgress(0); setError(''); setDownloadStatus('');
    try {
      await navigator.storage?.persist?.();
      await installPacks(packs, { signal: controller.signal, progress: (done, total) => setProgress(total ? done / total : 0) });
      setSaved(await installedPacks());
      if (estimate() === packs) setDownloadStatus(packs.length === 3 ? 'All three Ages saved for offline reading.' : ui('ready'));
    } catch (failure) { setError(controller.signal.aborted ? 'Download cancelled. Your previously saved editions are unchanged.' : String(failure)); }
    finally { setDownload(false); controller = null; }
  }
  onSettled(() => {
    setHydrated(true); setOnline(navigator.onLine);
    void (async () => {
      if (!('popover' in HTMLElement.prototype)) await import('@oddbird/popover-polyfill');
      if (!('interestForElement' in HTMLButtonElement.prototype)) await import('interestfor');
    })();
    const dismissTooltips = () => dismissChapterTooltips();
    addEventListener('scroll', dismissTooltips, true); addEventListener('resize', dismissTooltips);
    const connection = () => setOnline(navigator.onLine);
    addEventListener('online', connection); addEventListener('offline', connection);
    const click = (event: MouseEvent) => {
      const anchor = (event.target as Element).closest?.('a[href]') as HTMLAnchorElement | null;
      if (!anchor || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || anchor.target || anchor.download) return;
      const url = new URL(anchor.href);
      if (url.origin !== location.origin || url.hash || !(url.pathname === '/' || parseRoute(url.pathname))) return;
      event.preventDefault(); void navigate(url);
    };
    const pop = (event: PopStateEvent) => void navigate(new URL(location.href), 'pop', event.state?.scroll ?? 0);
    document.addEventListener('click', click); addEventListener('popstate', pop); history.scrollRestoration = 'manual';
    if (page().offline || !navigator.onLine && route()) void navigate(new URL(location.href), 'replace');
    else if (route()) {
      const starting = packId(route()!);
      void json<Catalog>(contentBase(library(), route()!) + '/catalog.json').then(catalog => { if (route() && packId(route()!) === starting) setPage({ ...page(), catalog }); }).catch(failure => setError(String(failure)));
    }
    if (import.meta.env.DEV && 'serviceWorker' in navigator) {
      // Retire a worker left by previews that previously shared the dev origin.
      void navigator.serviceWorker.getRegistration('/').then(async registration => {
        if (registration?.scope !== location.origin + '/') return;
        const worker = registration.active ?? registration.waiting ?? registration.installing;
        if (worker?.scriptURL !== location.origin + '/sw.js') return;
        await registration.unregister();
        if (navigator.serviceWorker.controller) location.reload();
      }).catch(failure => setError('Development worker cleanup failed: ' + String(failure)));
    }
    if (import.meta.env.PROD && 'serviceWorker' in navigator && 'caches' in window) {
      void navigator.serviceWorker.getRegistration('/').then(async registration => {
        if (registration?.active) setShellReady(true);
        if (navigator.onLine) { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; setShellReady(true); }
      }).catch(failure => setError('Offline setup failed: ' + String(failure)));
      void installedPacks().then(setSaved).catch(failure => setError('Offline storage is unavailable: ' + String(failure)));
    }
    return () => { document.removeEventListener('click', click); removeEventListener('popstate', pop); removeEventListener('online', connection); removeEventListener('offline', connection); removeEventListener('scroll', dismissTooltips, true); removeEventListener('resize', dismissTooltips); controller?.abort(); history.scrollRestoration = 'auto'; };
  });
  const EntryList = (props: { group: string }) => <ul><For each={results().groups.get(props.group) ?? []}>{item => <li><a href={itemLink(item.path)} aria-current={item.path === (route() ? articlePath(route()!) : '') ? 'page' : undefined}><span>{item.name}</span><small>{plain(item.section)}</small></a></li>}</For></ul>;
  return <div class="app" data-game={route()?.game} data-hydrated={hydrated() ? 'true' : 'false'}>
    <a class="skip" href="#article-title">Skip to article</a>
    <header class="masthead"><div class="brand-group"><a class="brand-seal" href="/" aria-label="Civilopedia home"><img class="seal" src="/icons/icon-512.png" width="144" height="144" alt="" /></a><div class="brand-copy"><a class="brand" href="/">Civilopedia</a><Show when={route()} fallback={<small class="brand-subtitle">The Civilization Encyclopedia</small>}><div class="header-selectors">
      <label class="sr-only" for="game">{ui('game')}</label><select class="header-select" id="game" name="game" value={route()!.game} disabled={busy()} onChange={async event => { const select = event.currentTarget; await navigate(new URL(href(defaultRoute(select.value as Game)), location.href)); select.value = route()!.game; }}><For each={library().games}>{game => <option value={game.id}>{game.name}</option>}</For></select>
      <label class="sr-only" for="edition">{ui('edition')}</label><select class="header-select" id="edition" name="edition" value={route()!.profile} disabled={busy()} onChange={async event => { const select = event.currentTarget; await navigate(new URL(variantLink(select.value), location.href)); select.value = route()!.profile; }}><For each={library().games.find(game => game.id === route()!.game)?.profiles}>{edition => <option value={edition.id}>{edition.name}</option>}</For></select>
    </div></Show></div></div><div class="header-actions"><Show when={profile()}><label class="sr-only" for="language">{ui('language')}</label><select class="header-select language-select" id="language" name="language" value={route()!.locale} disabled={busy()} onChange={async event => { const select = event.currentTarget; await navigate(new URL(href({ ...route()!, locale: select.value }), location.href)); select.value = route()!.locale; }}><For each={profile()!.locales}>{locale => <option value={locale.id} lang={locale.id}>{locale.name}</option>}</For></select></Show><button type="button" class="settings-link" aria-label={ui('settings')} aria-haspopup="dialog" onClick={() => { settingsDialog?.showModal(); setSettingsOpen(true); void prepareDownload(); }}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m10 1-1 3-2 1-3-1-3 5 2 2v2l-2 2 3 5 3-1 2 1 1 3h5l1-3 2-1 3 1 3-5-2-2v-2l2-2-3-5-3 1-2-1-1-3zm2.5 6a5 5 0 1 1 0 10 5 5 0 0 1 0-10" /></svg></button></div></header>
    <Show when={route() && page().catalog}><nav class="chapter-nav" aria-label="Chapters"><For each={primarySections()}>{section => <ChapterLink url={href({ ...route()!, section: section.id, id: '' })} section={section.id} icon={section.icon} label={route()!.locale === 'en-US' && section.id === 'wonders' ? 'Wonders' : route()!.locale === 'en-US' && section.id === 'civilizations' ? 'Civilizations' : plain(section.name)} current={route()!.section === section.id} />}</For></nav></Show>
    <div class={route() && page().catalog ? 'workspace' : 'landing'}>
      <Show when={route() && page().catalog}><Rail>
        <search class="rail-search" aria-label={ui('search')}>
          <label class="sr-only" for="search">{ui('search')}</label>
          <div class="search-field"><input id="search" name="q" type="search" placeholder={route()!.locale.startsWith('zh-') ? '搜索所有章节…' : 'Search all chapters…'} aria-controls="article-results" value={query()} spellcheck={false} autocapitalize="none" onKeyDown={searchKey} onInput={event => { setQuery(event.currentTarget.value); if (!event.isComposing) setSearchQuery(event.currentTarget.value); }} onCompositionEnd={event => { setQuery(event.currentTarget.value); setSearchQuery(event.currentTarget.value); }} /><span class="search-symbol" aria-hidden="true" /></div>
          <p class="search-status" role="status">{results().term ? (route()!.locale.startsWith('zh-') ? `${results().items.length} 个匹配词条` : `${results().items.length} matching articles`) : ''}</p>
        </search>
        <nav id="article-results" class={results().term ? "article-list searching" : "article-list"} aria-label="Articles" aria-busy={isPending(results) ? 'true' : 'false'} onKeyDown={searchKey}><For each={groups()}>{group => <Show when={groups().length > 1} fallback={<EntryList group={group} />}><EntryGroup label={group} reveal={!!results().term || group === (current()?.group || current()?.section)}><EntryList group={group} /></EntryGroup></Show>}</For><Show when={!results().items.length}><p class="empty">{page().catalog!.full ? ui('empty') : 'Open a chapter to browse all entries.'}</p></Show></nav>
      </Rail></Show>
      <main aria-busy={busy() ? 'true' : 'false'}>
        <Show when={error() && !settingsOpen()}><p role="alert" class="error">{error()} <button onClick={() => void navigate(new URL(location.href), 'replace')}>Retry</button></p></Show>
        <Show when={route()}><nav class="breadcrumb" aria-label="Breadcrumb"><a href={href({ ...route()!, id: '' })}>{page().article?.section ?? profile()?.name}</a><Show when={page().article}><span aria-hidden="true">›</span><span>{plain(title())}</span></Show></nav></Show>
        <div class="article-heading"><p class="eyebrow">{route() ? `CIVILIZATION ${route()!.game} · ${route()!.locale}` : 'A REFERENCE ACROSS CIVILIZATIONS'}</p><h1 id="article-title" tabindex="-1">{plain(title())}</h1></div>
        <Show when={page().status === 404}><p>This article or edition is unavailable. Choose an installed edition or return to the library.</p><a href="/">Open library</a></Show>
        <Show when={!route()}><p class="intro">Explore the people, ideas and discoveries that shape a civilization. Choose an encyclopedia, then follow its stories across rulesets and Ages.</p><div class="game-grid"><For each={library().games}>{game => <section class="game-card"><span class="edition-numeral">{({ '5': 'V', '6': 'VI', '7': 'VII' })[game.id]}</span><h2>{game.name}</h2><For each={game.profiles}>{edition => <a href={href({ game: game.id, profile: edition.id, locale: 'en-US', section: '', id: '' })}><span>{edition.name}<small>{edition.articles.toLocaleString()} articles · {edition.locales.length} languages{edition.status === 'pilot' ? ' · data preview' : ''}</small></span><span aria-hidden="true">↗</span></a>}</For></section>}</For></div></Show>
        <Show when={route() && page().catalog && !page().article && page().status === 200}><div class="chapter-grid"><For each={page().catalog!.sections.filter(section => !route()!.section || section.id === route()!.section)}>{section => <section><h2><a href={href({ ...route()!, section: section.id, id: '' })}>{plain(section.name)}</a></h2><p>{section.count} articles</p><ul><For each={section.items.slice(0, route()!.section ? undefined : 4)}>{item => <li><a href={itemLink(item.path)}>{item.name}</a></li>}</For></ul><a href={href({ ...route()!, section: section.id, id: '' })}>Browse chapter ↗</a></section>}</For></div></Show>
        <Show when={page().article}><div class="article-layout"><article><For each={page().article!.notices}>{notice => <p class="notice">{notice}</p>}</For><For each={page().article!.chapters}>{section => <section><Show when={section.title}><h2>{plain(section.title)}</h2></Show><Show when={section.subtitle}><h3><RichText text={section.subtitle!} icons={page().article!.icons} /></h3></Show><For each={section.paragraphs}>{paragraph => <RichTextBlocks text={paragraph} game={page().route!.game} icons={page().article!.icons} />}</For></section>}</For><Show when={!page().article!.chapters.length}><p>This entry is represented by its native title and reference values.</p></Show></article>
          <aside class="facts" aria-label="Article facts"><Show when={page().article!.portrait}><figure><GameImage image={page().article!.portrait!} label={plain(page().article!.title)} class="portrait" /><figcaption>{plain(page().article!.title)}</figcaption></figure></Show><div class="facts-panel"><For each={page().article!.facts}>{box => <section><h2>{plain(box.title)}</h2><For each={box.rows}>{row => row.kind === 'separator' ? <hr /> : row.kind === 'header' ? <h3><RichText text={row.text} icons={page().article!.icons} /></h3> : <div class={row.kind === 'icons' ? 'fact-row icon-group' : 'fact-row'}><For each={row.links}>{link => <div class="fact-link"><Show when={link.image}><GameImage image={link.image!} /></Show><div><Show when={link.target} fallback={<RichText text={link.text} icons={page().article!.icons} />}><a href={itemLink(link.target!)}><RichText text={link.text} icons={page().article!.icons} /></a></Show><Show when={link.detail}><small><RichText text={link.detail!} icons={page().article!.icons} /></small></Show></div></div>}</For><For each={row.images}>{image => <GameImage image={image} />}</For><Show when={row.target} fallback={<span><RichText text={row.text} icons={page().article!.icons} /></span>}><a href={itemLink(row.target!)}><RichText text={row.text} icons={page().article!.icons} /></a></Show><Show when={row.value !== undefined}><span class="fact-value"><RichText text={row.value!} icons={page().article!.icons} /></span></Show></div>}</For></section>}</For></div><For each={page().article!.quotes}>{quote => <blockquote><RichText text={quote.text} icons={page().article!.icons} /><footer>{quote.author}</footer></blockquote>}</For></aside><p class="reference"><span aria-hidden="true">ⓘ</span> Base reference values. Game speed and live modifiers may change the effective values.</p></div></Show>
        <footer class="page-footer">An independent fan reference. Game text and artwork belong to their respective owners.<span>Release {library().version.slice(0, 8)}</span></footer>
      </main>
    </div>
    <dialog class="settings-dialog" onClose={() => setSettingsOpen(false)} ref={element => { settingsDialog = element; }} aria-labelledby="settings-title">
      <div class="settings-heading"><h2 id="settings-title">{ui('settings')}</h2><form method="dialog"><button autofocus aria-label={ui('close')}>{ui('close')}</button></form></div>
      <p class="settings-status">{online() ? 'Online' : 'Offline reading'}</p>
      <Show when={error() && settingsOpen()}><p role="alert" class="error">{error()}</p></Show>
        <section class="downloads" aria-labelledby="downloads-title"><h3 id="downloads-title">{ui('offline')}</h3><p>{route()?.game === '7' ? 'Save Antiquity, Exploration, and Modern together in the selected language, including all articles and artwork.' : 'Save one ruleset and language, including all articles and artwork for offline reading.'}</p><Show when={route()} fallback={<p>Open an encyclopedia edition to download it for offline reading.</p>}><p class="download-edition">{library().games.find(game => game.id === route()!.game)?.name} · {route()!.game === '7' ? 'Antiquity · Exploration · Modern' : profile()?.name} · {profile()?.locales.find(locale => locale.id === route()!.locale)?.name}</p><Show when={estimate()}><p>{downloadFiles()} files · {mb(downloadBytes())}</p><button disabled={!shellReady() || download()} onClick={() => void saveEdition()}>{ui(route()?.game === '7' ? 'downloadGame' : 'download')}</button></Show></Show><Show when={download()}><progress max="1" value={progress()} aria-label="Offline download" /><button onClick={() => controller?.abort()}>{ui('cancel')}</button></Show><p role="status">{checkingDownload() ? 'Checking download size…' : download() ? `Downloading… ${Math.floor(progress() * 100)}%` : downloadStatus() || (allAgesSaved() ? 'All three Ages saved for offline reading.' : '')}</p><Show when={!saved().length}><p>No editions saved yet.</p></Show><ul><For each={saved()}>{pack => <li><a onClick={() => settingsDialog?.close()} href={href({ game: pack.id.split('/')[0] as Game, profile: pack.id.split('/')[1], locale: pack.id.split('/')[2], section: '', id: '' })}>{pack.title}</a> · {mb(pack.bytes)} <button disabled={download()} onClick={async () => { await removePack(pack.id); setSaved(await installedPacks()); setDownloadStatus(''); }}>{ui('remove')}</button></li>}</For></ul></section>
    </dialog>
  </div>;
}
