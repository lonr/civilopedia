import { createSignal, createMemo, createDeferred, onSettled } from 'solid-js';
import { href, articlePath, packId, type Route, type Catalog } from './model';
import { indexCatalog, searchCatalog, yieldToInput } from './search';

export function createArticleNavigation(source: { route: () => Route | null; catalog: () => Catalog | null }) {
  const route = createMemo(source.route);
  const scope = createMemo(() => route() ? packId(route()!) : '');
  const [query, setQuery] = createSignal(() => { scope(); return ''; });
  const [searchQuery, setSearchQuery] = createSignal(() => { scope(); return ''; });
  const [expanded, setExpanded] = createSignal(() => { route(); return false; });
  const index = createMemo(() => indexCatalog(source.catalog()));
  const current = createMemo(() => index().items.find(item => item.path === (route() ? articlePath(route()!) : '')));
  const results = createDeferred(() => {
    const catalog = index(), term = searchQuery(), section = route()?.section ?? '';
    const compute = () => searchCatalog(catalog, term, section);
    return import.meta.env.SSR || !term.trim() ? compute() : yieldToInput().then(compute);
  });
  const groups = createMemo(() => [...results().groups.keys()]);
  const itemLink = (path: string) => { const [section, id] = path.split('/'); return href({ ...route()!, section, id }); };
  function updateQuery(value: string, composing: boolean) {
    setQuery(value);
    if (!composing) setSearchQuery(value);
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
  return { query, expanded, setExpanded, current, results, groups, itemLink, updateQuery, closeSearch };
}
export type ArticleNavigation = ReturnType<typeof createArticleNavigation>;
