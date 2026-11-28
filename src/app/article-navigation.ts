import { createSignal, createMemo, createDeferred, onSettled } from 'solid-js';
import { href, articlePath, packId, type Route, type Catalog } from './model';
import { indexCatalog, searchCatalog, yieldToInput } from './search';
import type { createChapterState } from './chapter-state';

export function createArticleNavigation(source: { route: () => Route | null; catalog: () => Catalog | null }, chapterState: ReturnType<typeof createChapterState>) {
  const route = createMemo(source.route);
  const scope = createMemo(() => route() ? packId(route()!) : '');
  const chapter = createMemo(() => route()?.section ?? '');
  const [query, setQuery] = createSignal(() => { scope(); return ''; });
  const [searchQuery, setSearchQuery] = createSignal(() => { scope(); return ''; });
  const [expanded, setSearchExpanded] = createSignal(() => { scope(); return false; });
  let savedScroll: { key: string; top: number } | undefined;
  const index = createMemo(() => indexCatalog(source.catalog()));
  const current = createMemo(() => index().items.find(item => item.path === (route() ? articlePath(route()!) : '')));
  const results = createDeferred(() => {
    const catalog = index(), term = searchQuery(), edition = scope();
    const section = term.trim() ? '' : chapter();
    const compute = () => {
      const matches = searchCatalog(catalog, term, section);
      return { ...matches, scrollKey: JSON.stringify([edition, section, matches.term]),
        browseKey: section && !matches.term ? `${edition}/${section}` : undefined };
    };
    return import.meta.env.SSR || !term.trim() ? compute() : yieldToInput().then(compute);
  });
  const groups = createMemo(() => [...results().groups.keys()]);
  const itemLink = (path: string) => { const [section, id] = path.split('/'); return href({ ...route()!, section, id }); };
  function updateQuery(value: string, composing: boolean) {
    if (!composing && !searchQuery().trim() && value.trim()) chapterState.saveBrowseList();
    setQuery(value);
    if (!composing) setSearchQuery(value);
  }
  function rememberSearchScroll(list: HTMLElement) {
    if (list.clientHeight) savedScroll = { key: results().scrollKey, top: list.scrollTop };
  }
  function searchScrollTop(key: string) {
    return savedScroll?.key === key ? savedScroll.top : 0;
  }
  function setExpanded(value: boolean) {
    if (!value && expanded()) {
      // A close can detach the list before its last scroll event is delivered.
      const list = document.getElementById('mobile-article-results');
      if (list) rememberSearchScroll(list);
    }
    setSearchExpanded(value);
  }
  function closeSearch() {
    setExpanded(false);
    onSettled(() => document.querySelector<HTMLButtonElement>('.breadcrumb-search')?.focus({ preventScroll: true }));
  }
  onSettled(() => {
    const mobile = matchMedia('(max-width: 850px)');
    let focusedLayout: 'desktop' | 'mobile' | undefined;
    const rememberFocus = (event: FocusEvent) => {
      const target = event.target as Element;
      if (document.querySelector('.rail')?.contains(target)) focusedLayout = 'desktop';
      else if (target.closest('.breadcrumb .rail-search, #breadcrumb-search-panel')) focusedLayout = 'mobile';
      else focusedLayout = undefined;
      if (mobile.matches && expanded() && focusedLayout !== 'mobile') setExpanded(false);
    };
    const resize = () => {
      const active = document.activeElement;
      const inDesktop = focusedLayout === 'desktop' || active?.id === 'search' || document.getElementById('article-results')?.contains(active);
      const inMobile = focusedLayout === 'mobile' || document.getElementById('breadcrumb-search-panel')?.contains(active);
      if (mobile.matches && inDesktop) {
        setExpanded(true);
        onSettled(() => document.getElementById('mobile-search')?.focus({ preventScroll: true }));
      } else if (!mobile.matches) {
        setExpanded(false);
        if (inMobile) document.getElementById('search')?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('focusin', rememberFocus);
    mobile.addEventListener('change', resize);
    return () => { document.removeEventListener('focusin', rememberFocus); mobile.removeEventListener('change', resize); };
  });
  return { query, expanded, setExpanded, current, results, groups, itemLink, updateQuery, closeSearch, rememberSearchScroll, searchScrollTop, chapterState };
}
export type ArticleNavigation = ReturnType<typeof createArticleNavigation>;
