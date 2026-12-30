import { createEffect, createMemo, createSignal, flush, isPending, until, onSettled, untrack, Show } from 'solid-js';
import { articlePath, plain, type Route, type Catalog } from './model';
import { EntryGroups } from './EntryGroup';
import type { ArticleNavigation } from './article-navigation';
import { searchGroups } from './search';

export default function ArticleNavigator(props: {
  route: Route;
  catalog: Catalog | null;
  navigation: ArticleNavigation;
  interactive: boolean;
  navigating: boolean;
  mobile?: boolean;
  browseOnly?: boolean;
  onSearch?: () => void;
  labels: { search: string; placeholder: string; clear: string; empty: string; articles: string; browseEntries: string; loading: string; matchingArticles: (count: number) => string };
}) {
  const mobile = !!props.mobile;
  const inputId = mobile ? 'mobile-search' : 'search';
  const resultsId = mobile ? 'mobile-article-results' : 'article-results';
  const query = () => props.browseOnly ? '' : props.navigation.query();
  const results = () => props.browseOnly ? props.navigation.browseResults() : props.navigation.results();
  const pendingCatalog = () => !!query().trim() && !props.catalog?.full && props.navigation.catalogLoading();
  const pending = () => !props.browseOnly && (pendingCatalog() || isPending(props.navigation.results));
  const visibleGroups = createMemo(() => searchGroups(results(), props.navigation.resultLimit()));
  const groups = createMemo(() => [...visibleGroups().keys()]);
  const hasMore = () => !!results().term && props.navigation.resultLimit() < results().items.length;
  const chapterName = () => plain(props.catalog?.sections.find(section => section.id === props.route.section)?.name ?? '');
  const [activeGroup, setActiveGroup] = createSignal('');
  let input!: HTMLInputElement;
  let searchButton: HTMLButtonElement | undefined;
  let list!: HTMLElement;
  let keyRequest = 0;
  function updateSearch(value: string, composing = false) {
    ++keyRequest;
    if (mobile && !results().term && value.trim() && !composing) props.navigation.rememberSearchScroll(list);
    props.navigation.updateQuery(value, composing);
  }
  function updateGroupLabel() {
    if (list.classList.contains('searching') || !list.scrollTop) {
      setActiveGroup('');
      return;
    }
    const edge = list.getBoundingClientRect().top;
    const current = [...list.querySelectorAll('summary')].findLast(summary => summary.getBoundingClientRect().top <= edge);
    setActiveGroup(current ? plain(current.textContent ?? '') : '');
  }
  async function searchKey(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (event.key === 'Escape') {
      ++keyRequest;
      event.preventDefault();
      if (mobile) {
        // A populated search input handles Escape itself in some browsers.
        const dialog = list.closest('dialog');
        if (dialog?.requestClose) dialog.requestClose();
        else dialog?.close();
      } else input.focus({ preventScroll: true });
      return;
    }
    if (!(target === input || target instanceof HTMLAnchorElement) || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    if (event.key === 'Enter' && target !== input) return;
    const value = query();
    if (!value.trim() && (event.key === 'Enter' || !mobile)) return;
    event.preventDefault();
    const request = ++keyRequest, route = props.route;
    if (pendingCatalog()) await until(() => !props.navigation.catalogLoading() || query() !== value);
    if (value.trim() && !props.catalog?.full) return;
    if (!props.browseOnly) await until(props.navigation.results);
    if (request !== keyRequest || !list.isConnected || props.route !== route || query() !== value || document.activeElement !== target) return;
    const visibleLinks = () => [...list.querySelectorAll<HTMLAnchorElement>('a')].filter(link => link.checkVisibility());
    let links = visibleLinks();
    // A keyboard jump can reach the boundary before the scroll observer runs.
    const last = target === input && event.key === 'ArrowUp';
    if (hasMore() && (last || (event.key === 'ArrowDown' && target === links.at(-1)))) {
      props.navigation.revealMore(last);
      flush();
      links = visibleLinks();
    }
    if (!links.length) return;
    if (event.key === 'Enter') { links[0].click(); return; }
    const position = links.indexOf(target as HTMLAnchorElement);
    if (event.key === 'ArrowUp' && position === 0) {
      (input?.isConnected ? input : searchButton)?.focus({ preventScroll: true });
      return;
    }
    const next = position < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
      : Math.min(links.length - 1, position + (event.key === 'ArrowDown' ? 1 : -1));
    links[next].focus({ preventScroll: true });
    links[next].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  function Controls() {
    return (
    <search class="rail-search" aria-label={props.labels.search}>
      <label class="sr-only" for={inputId}>{props.labels.search}</label>
      <div class="rail-controls">
        <div class="search-field">
          <input ref={input} id={inputId} name="q" type="search" placeholder={props.labels.placeholder} aria-controls={resultsId}
            value={query()} spellcheck={false} autocapitalize="none" onKeyDown={searchKey}
            onBlur={() => { ++keyRequest; }}
            onInput={event => updateSearch(event.currentTarget.value, event.isComposing)}
            onCompositionEnd={event => updateSearch(event.currentTarget.value)} />
          <Show when={mobile && query()} fallback={<span class="search-symbol" aria-hidden="true" />}>
            <button class="search-clear" type="button" aria-label={props.labels.clear} onClick={() => {
              updateSearch('');
              input.focus({ preventScroll: true });
            }}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19" /></svg></button>
          </Show>
        </div>
      </div>
      <Show when={!mobile}><Status /></Show>
    </search>);
  }
  const Status = () => <p class="search-status" role="status">{pendingCatalog() ? props.labels.loading
    : results().term && props.catalog?.full && !pending() ? props.labels.matchingArticles(results().items.length) : ''}</p>;
  function NextBatch() {
    let end!: HTMLDivElement;
    onSettled(() => {
      if (typeof IntersectionObserver === 'undefined') { props.navigation.revealMore(true); return; }
      const observer = new IntersectionObserver(entries => {
        if (end.isConnected && entries.some(entry => entry.isIntersecting)) props.navigation.revealMore();
      }, { root: list, rootMargin: '0px 0px 300px' });
      observer.observe(end);
      return () => observer.disconnect();
    });
    return <div ref={end} aria-hidden="true" />;
  }
  const currentGroup = () => props.navigation.current()?.group || props.navigation.current()?.section;
  function Results() {
    const scrollKey = createMemo(() => results().scrollKey);
    const browseKey = createMemo(() => mobile || props.catalog?.full ? results().browseKey : undefined);
    if (mobile) {
      const restoreScroll = (key: string) => {
        list.scrollTop = props.navigation.searchScrollTop(key, list.dataset.mobileBrowse);
        updateGroupLabel();
      };
      createEffect(scrollKey, restoreScroll, { defer: true });
      onSettled(() => restoreScroll(untrack(scrollKey)));
    } else {
      const restoreScroll = (key?: string) => {
        if (key) list.scrollTop = props.navigation.chapterState.read(key).browse?.top ?? 0;
      };
      createEffect(browseKey, restoreScroll, { defer: true });
      createEffect(scrollKey, () => {
        if (list.classList.contains('searching')) list.scrollTop = 0;
      }, { defer: true });
      onSettled(() => {
        const key = browseKey();
        if (key) restoreScroll(key);
        else {
          const top = props.navigation.desktopSearchScrollTop(scrollKey());
          if (top !== undefined) list.scrollTop = top;
        }
      });
    }
    return <>
      <Show when={mobile}><Status /></Show>
      <nav ref={list} id={resultsId} data-chapter-list={mobile ? undefined : browseKey()} data-chapter-article={browseKey() ? articlePath(props.route) : undefined}
        data-mobile-browse={mobile ? browseKey() : undefined} data-scroll-key={mobile || results().term ? scrollKey() : undefined}
        class={["article-list", { searching: !!results().term }]} aria-label={props.labels.articles}
        aria-busy={pending() ? 'true' : 'false'} onKeyDown={searchKey}
        onScroll={mobile ? updateGroupLabel : undefined}>
        <Show when={browseKey() ?? 'results'} keyed>{key => {
          const chapter = key === 'results' ? undefined : props.navigation.chapterState.read(key);
          const browse = mobile ? chapter?.mobileBrowse : chapter?.browse;
          return <EntryGroups groups={groups()} items={group => visibleGroups().get(group) ?? []}
            grouped={results().groups.size > 1} navigating={props.navigating}
            portraitLoading={!props.interactive || results().term ? 'visible' : 'queued'}
            currentPath={articlePath(props.route)} itemLink={props.navigation.itemLink}
            savedOpen={group => group === currentGroup() && browse?.article !== articlePath(props.route) ? undefined : browse?.groups?.[group]}
            reveal={group => results().term || group === currentGroup()} showSection />;
        }}</Show>
        <Show when={hasMore() && props.navigation.resultLimit()} keyed>{_limit => <NextBatch />}</Show>
        <Show when={!results().items.length && !pending()}><p class="empty">{props.catalog?.full ? props.labels.empty : props.labels.browseEntries}</p></Show>
      </nav>
    </>;
  }
  return <>
    <Show when={mobile && props.browseOnly} fallback={<Show when={props.interactive} fallback={<div class="rail-search rail-search-slot" aria-hidden="true"><div class="search-field-slot" /></div>}><Controls /></Show>}>
      <div class="browse-section-bar">
        <h2 class="browse-section-label">{activeGroup() || chapterName()}</h2>
        <button ref={searchButton} class="browse-search" type="button" aria-label={props.labels.search} onClick={props.onSearch}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></svg>
        </button>
      </div>
    </Show>
    <Results />
  </>;
}
