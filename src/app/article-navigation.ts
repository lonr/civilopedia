import { createSignal, createMemo, createDeferred } from 'solid-js';
import { articleHref, articlePath, packId, type Route, type Catalog } from './model';
import { indexCatalog, searchCatalog, yieldToInput } from './search';
import type { createChapterState } from './chapter-state';

export function createArticleNavigation(source: { route: () => Route | null; catalog: () => Catalog | null }, chapterState: ReturnType<typeof createChapterState>) {
  const route = createMemo(source.route);
  const scope = createMemo(() => route() ? packId(route()!) : '');
  const chapter = createMemo(() => route()?.section ?? '');
  const [query, setQuery] = createSignal(() => { scope(); return ''; });
  const [searchQuery, setSearchQuery] = createSignal(() => { scope(); return ''; });
  let savedScroll: { key: string; top: number } | undefined;
  let desktopSearchScroll: { key: string; top: number } | undefined;
  const index = createMemo(() => indexCatalog(source.catalog()));
  const current = createMemo(() => index().items.find(item => item.path === (route() ? articlePath(route()!) : '')));
  const browseResults = createMemo(() => {
    const section = chapter(), edition = scope();
    return { ...searchCatalog(index(), '', section), scrollKey: JSON.stringify([edition, section, '']),
      browseKey: section ? `${edition}/${section}` : undefined };
  });
  const results = createDeferred(() => {
    const term = searchQuery();
    if (!term.trim()) return browseResults();
    const catalog = index(), edition = scope();
    const compute = () => {
      const matches = searchCatalog(catalog, term, '');
      return { ...matches, scrollKey: JSON.stringify([edition, '', matches.term]), browseKey: undefined };
    };
    return import.meta.env.SSR ? compute() : yieldToInput().then(compute);
  });
  const itemLink = (path: string) => articleHref(route()!, path);
  function updateQuery(value: string, composing: boolean) {
    if (!composing && !searchQuery().trim() && value.trim()) chapterState.saveBrowseList();
    setQuery(value);
    if (!composing) setSearchQuery(value);
  }
  function rememberSearchScroll(list: HTMLElement) {
    const { scrollKey, mobileBrowse: browseKey } = list.dataset;
    if (!list.clientHeight || !scrollKey) return;
    if (browseKey) {
      const groups = Object.fromEntries([...list.querySelectorAll<HTMLDetailsElement>('details[data-entry-group]')]
        .map(group => [group.dataset.entryGroup!, group.open]));
      chapterState.save(browseKey, { mobileBrowse: { article: list.dataset.chapterArticle, top: list.scrollTop, groups } });
    } else savedScroll = { key: scrollKey, top: list.scrollTop };
  }
  function searchScrollTop(key: string, browseKey?: string) {
    if (browseKey) {
      const chapter = chapterState.read(browseKey);
      return chapter.mobileBrowse?.top ?? chapter.pickerTop ?? 0;
    }
    return savedScroll?.key === key ? savedScroll.top : 0;
  }
  function rememberDesktopScroll() {
    chapterState.saveBrowseList();
    const list = document.getElementById('article-results');
    const key = list?.dataset.scrollKey;
    if (key && list.clientHeight) desktopSearchScroll = { key, top: list.scrollTop };
  }
  const desktopSearchScrollTop = (key: string) => desktopSearchScroll?.key === key ? desktopSearchScroll.top : undefined;
  return { query, current, results, browseResults, itemLink, updateQuery, rememberSearchScroll, searchScrollTop, rememberDesktopScroll, desktopSearchScrollTop, chapterState };
}
export type ArticleNavigation = ReturnType<typeof createArticleNavigation>;
