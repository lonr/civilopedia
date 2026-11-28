import { createEffect, createMemo, isPending, until, onSettled, For, Show } from 'solid-js';
import type { JSX } from '@solidjs/web';
import { articlePath, plain, type Route, type Catalog } from './model';
import EntryGroup from './EntryGroup';
import type { ArticleNavigation } from './article-navigation';

export default function ArticleNavigator(props: {
  route: Route;
  catalog: Catalog | null;
  navigation: ArticleNavigation;
  layout?: (input: () => JSX.Element, results: () => JSX.Element) => JSX.Element;
  labels: { search: string; placeholder: string; close: string; empty: string; articles: string; browseEntries: string; matchingArticles: (count: number) => string };
}) {
  const mobile = !!props.layout;
  const inputId = mobile ? 'mobile-search' : 'search';
  const resultsId = mobile ? 'mobile-article-results' : 'article-results';
  let input!: HTMLInputElement;
  let list!: HTMLElement;
  async function searchKey(event: KeyboardEvent) {
    if (event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const target = event.target;
    if (event.key === 'Escape') {
      event.preventDefault();
      if (mobile) props.navigation.closeSearch();
      else input.focus({ preventScroll: true });
      return;
    }
    if (!(target === input || target instanceof HTMLAnchorElement) || !['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) return;
    if (event.key === 'Enter' && target !== input) return;
    if (!input.value.trim() && (event.key === 'Enter' || !mobile)) return;
    event.preventDefault();
    const value = input.value;
    await until(props.navigation.results);
    if (!input.isConnected || input.value !== value || document.activeElement !== target) return;
    const links = [...list.querySelectorAll<HTMLAnchorElement>('a')].filter(link => link.checkVisibility());
    if (!links.length) return;
    if (event.key === 'Enter') { links[0].click(); return; }
    const position = links.indexOf(target as HTMLAnchorElement);
    if (event.key === 'ArrowUp' && position === 0) { input.focus({ preventScroll: true }); return; }
    const next = position < 0 ? (event.key === 'ArrowDown' ? 0 : links.length - 1)
      : Math.min(links.length - 1, position + (event.key === 'ArrowDown' ? 1 : -1));
    links[next].focus({ preventScroll: true });
    links[next].scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
  }
  const EntryList = (row: { group: string }) => <ul><For each={props.navigation.results().groups.get(row.group) ?? []}>{item => <li><a href={props.navigation.itemLink(item.path)} aria-current={item.path === articlePath(props.route) ? 'page' : undefined}><span>{item.name}</span><small>{plain(item.section)}</small></a></li>}</For></ul>;
  function Controls() {
    if (mobile) onSettled(() => input.focus({ preventScroll: true }));
    return (
    <search class="rail-search" aria-label={props.labels.search}>
      <label class="sr-only" for={inputId}>{props.labels.search}</label>
      <div class="rail-controls">
        <div class="search-field"><input ref={input} id={inputId} name="q" type="search" placeholder={props.labels.placeholder} aria-controls={resultsId} value={props.navigation.query()} spellcheck={false} autocapitalize="none" onKeyDown={searchKey} onInput={event => props.navigation.updateQuery(event.currentTarget.value, event.isComposing)} onCompositionEnd={event => props.navigation.updateQuery(event.currentTarget.value, false)} /><span class="search-symbol" aria-hidden="true" /></div>
        <Show when={mobile}><button class="search-close" type="button" aria-label={props.labels.close} onKeyDown={searchKey} onClick={() => props.navigation.closeSearch()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button></Show>
      </div>
      <Show when={!mobile}><Status /></Show>
    </search>);
  }
  const Status = () => <p class="search-status" role="status">{props.navigation.results().term ? props.labels.matchingArticles(props.navigation.results().items.length) : ''}</p>;
  const currentGroup = () => props.navigation.current()?.group || props.navigation.current()?.section;
  function Results() {
    const scrollKey = createMemo(() => props.navigation.results().scrollKey);
    const browseKey = createMemo(() => !mobile && props.catalog?.full ? props.navigation.results().browseKey : undefined);
    if (mobile) {
      const restoreScroll = (key: string) => { list.scrollTop = props.navigation.searchScrollTop(key); };
      createEffect(scrollKey, restoreScroll, { defer: true });
      onSettled(() => restoreScroll(scrollKey()));
    } else {
      createEffect(browseKey, key => {
        if (key) list.scrollTop = props.navigation.chapterState.read(key).browse?.top ?? 0;
      }, { defer: true });
    }
    return <>
      <Show when={mobile}><Status /></Show>
      <nav ref={list} id={resultsId} data-chapter-list={browseKey()} data-chapter-article={browseKey() ? articlePath(props.route) : undefined} class={["article-list", { searching: !!props.navigation.results().term }]} aria-label={props.labels.articles} aria-busy={isPending(props.navigation.results) ? 'true' : 'false'} onKeyDown={searchKey}
        onScroll={mobile ? event => props.navigation.rememberSearchScroll(event.currentTarget) : undefined}>
        <Show when={browseKey() ?? 'results'} keyed>{key => {
          const browse = key === 'results' ? undefined : props.navigation.chapterState.read(key).browse;
          return <For each={props.navigation.groups()}>{group => {
            const savedOpen = () => group === currentGroup() && browse?.article !== articlePath(props.route) ? undefined : browse?.groups?.[group];
            return <Show when={!!group && props.navigation.groups().length > 1} fallback={<EntryList group={group} />}>
              <EntryGroup label={group} savedOpen={savedOpen()} reveal={!!props.navigation.results().term || group === currentGroup()}><EntryList group={group} /></EntryGroup>
            </Show>;
          }}</For>;
        }}</Show>
        <Show when={!props.navigation.results().items.length}><p class="empty">{props.catalog?.full ? props.labels.empty : props.labels.browseEntries}</p></Show>
      </nav>
    </>;
  }
  return props.layout ? props.layout(() => <Controls />, () => <Results />) : <><Controls /><Results /></>;
}
