import { createSignal, onSettled, For, Show } from 'solid-js';
import { getRequestEvent } from '@solidjs/web';
import { href, parseRoute, profileFor, initialPage, contentBase, articlePath, packId, plain, type Route, type Page, type Catalog, type Article, type Game, type Pack } from './app/model';
import RichText, { GameImage } from './app/RichText';
import { installedPacks, installPack, removePack, type InstalledPack } from './offline/packs';
import './app/style.css';

const requests = new Map<string, Promise<any>>();
async function json<T>(url: string): Promise<T> {
  if (!requests.has(url)) requests.set(url, fetch(url).then(response => {
    if (!response.ok) throw new Error('This edition is unavailable. Connect to the internet or install it for offline reading.');
    return response.json();
  }).catch(error => { requests.delete(url); throw error; }));
  return requests.get(url)!;
}
const english = { search: 'Search articles', all: 'All chapters', chapter: 'Chapter', language: 'Language', edition: 'Ruleset / Age', offline: 'Offline library', download: 'Save this edition', cancel: 'Cancel', remove: 'Remove', empty: 'No matching articles', browse: 'Browse chapters', ready: 'Saved for offline reading', unavailable: 'Article unavailable' };
const chinese: typeof english = { search: '搜索词条', all: '所有章节', chapter: '章节', language: '语言', edition: '规则 / 时代', offline: '离线资料库', download: '保存当前版本', cancel: '取消', remove: '移除', empty: '没有匹配词条', browse: '浏览章节', ready: '已保存，可离线阅读', unavailable: '词条不可用' };
const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(1)} MiB`;
export default function App() {
  const [page, setPage] = createSignal(import.meta.env.SSR ? getRequestEvent()!.locals.page as Page : initialPage());
  const [query, setQuery] = createSignal(''), [chapter, setChapter] = createSignal(page().route?.section ?? ''), [limit, setLimit] = createSignal(60);
  const [error, setError] = createSignal(''), [busy, setBusy] = createSignal(false), [hydrated, setHydrated] = createSignal(false);
  const [saved, setSaved] = createSignal<InstalledPack[]>([]), [download, setDownload] = createSignal(false), [progress, setProgress] = createSignal(0), [estimate, setEstimate] = createSignal<Pack | null>(null);
  const [shellReady, setShellReady] = createSignal(false), [online, setOnline] = createSignal(true);
  let ticket = 0, controller: AbortController | null = null;
  const library = () => page().library;
  const route = () => page().route;
  const ui = (key: keyof typeof english) => (route()?.locale.startsWith('zh-') ? chinese : english)[key];
  const profile = () => route() ? profileFor(library(), route()!) : undefined;
  const items = () => page().catalog?.sections.flatMap(section => section.items.map(item => ({ ...item, section: section.name, sectionId: section.id }))) ?? [];
  const current = () => items().find(item => item.path === (route() ? articlePath(route()!) : ''));
  const results = () => {
    const term = query().normalize('NFKC').trim().toLocaleLowerCase(route()?.locale);
    const normalized = (name: string) => name.normalize('NFKC').toLocaleLowerCase(route()?.locale);
    const rank = (name: string) => normalized(name) === term ? 3 : normalized(name).startsWith(term) ? 2 : 1;
    return items().filter(item => (!chapter() || item.sectionId === chapter()) && (!term || normalized(item.name).includes(term)))
      .sort((a, b) => term ? rank(b.name) - rank(a.name) : 0);
  };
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
  async function navigate(url: URL, mode: 'push' | 'pop' | 'replace' = 'push', scroll = 0) {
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
      if (!same) { setQuery(''); setChapter(next?.section ?? ''); setLimit(60); setEstimate(null); }
      else if (!query()) setChapter(next?.section ?? '');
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
      document.querySelector<HTMLDetailsElement>('.language-menu')?.removeAttribute('open');
    } catch (failure) {
      if (request === ticket) {
        setError(failure instanceof Error ? failure.message : 'Content could not be loaded.');
        if (page().offline || !navigator.onLine && mode === 'replace') setPage({ ...page(), route: next, catalog: null, article: null, status: 404 });
        else if (mode === 'pop') history.replaceState({ scroll: 0 }, '', route() ? href(route()!) : '/');
      }
    } finally { if (request === ticket) setBusy(false); }
  }
  async function prepareDownload() {
    if (!route()) return;
    try { setError(''); setEstimate(await json<Pack>(contentBase(library(), route()!) + '/pack.json')); }
    catch (failure) { setError(String(failure)); }
  }
  async function saveEdition() {
    if (!estimate() || !shellReady()) return;
    controller = new AbortController(); setDownload(true); setProgress(0); setError('');
    try {
      await navigator.storage?.persist?.();
      await installPack(estimate()!, { signal: controller.signal, progress: (done, total) => setProgress(done / total) });
      setSaved(await installedPacks());
    } catch (failure) { setError(controller.signal.aborted ? 'Download cancelled. Your previously saved editions are unchanged.' : String(failure)); }
    finally { setDownload(false); controller = null; }
  }
  onSettled(() => {
    setHydrated(true); setOnline(navigator.onLine);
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
    if ('serviceWorker' in navigator && 'caches' in window) {
      void navigator.serviceWorker.getRegistration('/').then(async registration => {
        if (registration?.active) setShellReady(true);
        if (navigator.onLine) { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; setShellReady(true); }
      }).catch(failure => setError('Offline setup failed: ' + String(failure)));
      void installedPacks().then(setSaved).catch(failure => setError('Offline storage is unavailable: ' + String(failure)));
    }
    return () => { document.removeEventListener('click', click); removeEventListener('popstate', pop); removeEventListener('online', connection); removeEventListener('offline', connection); controller?.abort(); history.scrollRestoration = 'auto'; };
  });
  return <div class="app" data-hydrated={hydrated() ? 'true' : 'false'}>
    <a class="skip" href="#article-title">Skip to article</a>
    <header class="masthead"><a class="brand" href="/"><span class="seal" aria-hidden="true">C</span><span>CIVILOPEDIA<small>PEOPLE · IDEAS · DISCOVERIES</small></span></a><nav aria-label="Games" class="games"><For each={library().games}>{game => <a href={href(defaultRoute(game.id))} aria-current={route()?.game === game.id ? 'page' : undefined}>{game.name}</a>}</For></nav><span class="connection">{online() ? 'Reference library' : 'Offline reading'}</span></header>
    <Show when={route() && profile()}><div class="toolbar"><nav class="editions" aria-label={ui('edition')}><For each={library().games.find(game => game.id === route()!.game)?.profiles}>{edition => <a href={variantLink(edition.id)} aria-current={edition.id === route()!.profile ? 'page' : undefined}>{edition.name}</a>}</For></nav><details class="language-menu"><summary>{ui('language')} · {route()!.locale}</summary><nav aria-label={ui('language')}><For each={profile()!.locales}>{locale => <a href={href({ ...route()!, locale: locale.id })} hreflang={locale.id} lang={locale.id}>{locale.name}</a>}</For></nav></details></div></Show>
    <div class={route() && page().catalog ? 'workspace' : 'landing'}>
      <Show when={route() && page().catalog}><aside class="rail"><div class="rail-heading"><h2>{ui('browse')}</h2><span>{profile()?.articles}</span></div>
        <label for="search">{ui('search')}</label><input id="search" type="search" placeholder="Names, not descriptions…" value={query()} onInput={event => { setQuery(event.currentTarget.value); setLimit(60); }} />
        <label for="chapter">{ui('chapter')}</label><select id="chapter" value={chapter()} onChange={event => { setChapter(event.currentTarget.value); setLimit(60); }}><option value="" selected={!chapter()}>{ui('all')}</option><For each={page().catalog!.sections}>{section => <option value={section.id} selected={chapter() === section.id}>{plain(section.name)} · {section.count}</option>}</For></select>
        <nav class="article-list" aria-label="Articles"><ul><For each={results().slice(0, limit())}>{item => <li><a href={itemLink(item.path)} aria-current={item.path === (route() ? articlePath(route()!) : '') ? 'page' : undefined}><span>{item.name}</span><small>{plain(item.section)}</small></a></li>}</For></ul><Show when={!results().length}><p class="empty">{page().catalog!.full ? ui('empty') : 'Open a chapter to browse all entries.'}</p></Show><Show when={results().length > limit()}><button class="more" onClick={() => setLimit(value => value + 100)}>Show more · {results().length}</button></Show></nav>
      </aside></Show>
      <main aria-busy={busy() ? 'true' : 'false'}>
        <Show when={error()}><p role="alert" class="error">{error()} <button onClick={() => void navigate(new URL(location.href), 'replace')}>Retry</button></p></Show>
        <Show when={route()}><nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Civilopedia</a><span>/</span><a href={href({ ...route()!, section: '', id: '' })}>{profile()?.name ?? route()!.profile}</a><Show when={route()!.section}><span>/</span><a href={href({ ...route()!, id: '' })}>{page().article?.section ?? route()!.section}</a></Show></nav></Show>
        <div class="article-heading"><p class="eyebrow">{route() ? `CIVILIZATION ${route()!.game} · ${route()!.locale}` : 'A REFERENCE ACROSS CIVILIZATIONS'}</p><h1 id="article-title" tabindex="-1">{plain(title())}</h1></div>
        <Show when={page().status === 404}><p>This article or edition is unavailable. Choose an installed edition or return to the library.</p><a href="/">Open library</a></Show>
        <Show when={!route()}><p class="intro">Explore the people, ideas and discoveries that shape a civilization. Choose an encyclopedia, then follow its stories across rulesets and Ages.</p><div class="game-grid"><For each={library().games}>{game => <section class="game-card"><span class="edition-numeral">{({ '5': 'V', '6': 'VI', '7': 'VII' })[game.id]}</span><h2>{game.name}</h2><For each={game.profiles}>{edition => <a href={href({ game: game.id, profile: edition.id, locale: 'en-US', section: '', id: '' })}><span>{edition.name}<small>{edition.articles.toLocaleString()} articles · {edition.locales.length} languages{edition.status === 'pilot' ? ' · data preview' : ''}</small></span><span aria-hidden="true">↗</span></a>}</For></section>}</For></div></Show>
        <Show when={route() && page().catalog && !page().article && page().status === 200}><div class="chapter-grid"><For each={page().catalog!.sections.filter(section => !route()!.section || section.id === route()!.section)}>{section => <section><h2><a href={href({ ...route()!, section: section.id, id: '' })}>{plain(section.name)}</a></h2><p>{section.count} articles</p><ul><For each={section.items.slice(0, route()!.section ? undefined : 4)}>{item => <li><a href={itemLink(item.path)}>{item.name}</a></li>}</For></ul><a href={href({ ...route()!, section: section.id, id: '' })}>Browse chapter ↗</a></section>}</For></div></Show>
        <Show when={page().article}><div class="article-layout"><article><For each={page().article!.notices}>{notice => <p class="notice">{notice}</p>}</For><For each={page().article!.chapters}>{section => <section><Show when={section.title}><h2>{plain(section.title)}</h2></Show><Show when={section.subtitle}><h3><RichText text={section.subtitle!} icons={page().article!.icons} /></h3></Show><For each={section.paragraphs}>{paragraph => <p><RichText text={paragraph} icons={page().article!.icons} /></p>}</For></section>}</For><Show when={!page().article!.chapters.length}><p>This entry is represented by its native title and reference values.</p></Show></article>
          <aside class="facts" aria-label="Article facts"><Show when={page().article!.portrait}><figure><GameImage image={page().article!.portrait!} label={plain(page().article!.title)} class="portrait" /><figcaption>{plain(page().article!.title)}</figcaption></figure></Show><For each={page().article!.facts}>{box => <section><h2>{plain(box.title)}</h2><For each={box.rows}>{row => row.kind === 'separator' ? <hr /> : row.kind === 'header' ? <h3><RichText text={row.text} icons={page().article!.icons} /></h3> : <div class={row.kind === 'icons' ? 'fact-row icon-group' : 'fact-row'}><For each={row.links}>{link => <div class="fact-link"><Show when={link.image}><GameImage image={link.image!} /></Show><div><Show when={link.target} fallback={<RichText text={link.text} icons={page().article!.icons} />}><a href={itemLink(link.target!)}><RichText text={link.text} icons={page().article!.icons} /></a></Show><Show when={link.detail}><small><RichText text={link.detail!} icons={page().article!.icons} /></small></Show></div></div>}</For><For each={row.images}>{image => <GameImage image={image} />}</For><Show when={row.target} fallback={<span><RichText text={row.text} icons={page().article!.icons} /></span>}><a href={itemLink(row.target!)}><RichText text={row.text} icons={page().article!.icons} /></a></Show><Show when={row.value !== undefined}><span class="fact-value"><RichText text={row.value!} icons={page().article!.icons} /></span></Show></div>}</For></section>}</For><For each={page().article!.quotes}>{quote => <blockquote><RichText text={quote.text} icons={page().article!.icons} /><footer>{quote.author}</footer></blockquote>}</For><p class="reference">Base reference values. Game speed and live modifiers may change the effective values.</p></aside></div></Show>
        <section class="downloads" aria-labelledby="downloads-title"><h2 id="downloads-title">{ui('offline')}</h2><p>Save one ruleset or Age and language. Downloads contain chapter data and artwork, rather than every article’s HTML.</p><Show when={route()}><button disabled={!shellReady() || download()} onClick={() => void prepareDownload()}>Check download size</button><Show when={estimate()}><p>{estimate()!.assets.length} files · {mb(estimate()!.bytes)}</p><button disabled={!shellReady() || download()} onClick={() => void saveEdition()}>{ui('download')}</button></Show></Show><Show when={download()}><progress max="1" value={progress()} aria-label="Edition download" /><button onClick={() => controller?.abort()}>{ui('cancel')}</button></Show><ul><For each={saved()}>{pack => <li><a href={href({ game: pack.id.split('/')[0] as Game, profile: pack.id.split('/')[1], locale: pack.id.split('/')[2], section: '', id: '' })}>{pack.title}</a> · {mb(pack.bytes)} <button disabled={download()} onClick={async () => { await removePack(pack.id); setSaved(await installedPacks()); }}>{ui('remove')}</button></li>}</For></ul></section>
        <footer class="page-footer">An independent fan reference. Game text and artwork belong to their respective owners.<span>Release {library().version.slice(0, 8)}</span></footer>
      </main>
    </div>
  </div>;
}
