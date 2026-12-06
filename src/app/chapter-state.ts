import { packId, type Route } from './model';

type BrowseState = { article?: string; top: number; groups: Record<string, boolean> };
type ChapterState = { article?: string; pickerTop?: number; browse?: BrowseState; mobileBrowse?: BrowseState };

export const chapterKey = (route: Route) => `${packId(route)}/${route.section}`;

export function createChapterState() {
  const states = new Map<string, ChapterState>();
  const storageKey = (key: string) => `civilopedia:chapter:${key}`;

  function read(key: string): ChapterState {
    const cached = states.get(key);
    if (cached) return cached;
    let state: ChapterState = {};
    try { state = JSON.parse(sessionStorage.getItem(storageKey(key)) ?? '{}') ?? {}; } catch { /* In-memory state works without storage. */ }
    states.set(key, state);
    return state;
  }

  function save(key: string, changes: ChapterState) {
    const state = { ...read(key), ...changes };
    states.set(key, state);
    try { sessionStorage.setItem(storageKey(key), JSON.stringify(state)); } catch { /* Keep the in-memory copy. */ }
  }

  function saveBrowseList() {
    const list = document.getElementById('article-results');
    const key = list?.dataset.chapterList;
    if (!key || !list.clientHeight) return;
    const groups = Object.fromEntries([...list.querySelectorAll<HTMLDetailsElement>('details[data-entry-group]')]
      .map(group => [group.dataset.entryGroup!, group.open]));
    save(key, { browse: { article: list.dataset.chapterArticle, top: list.scrollTop, groups } });
  }

  return { read, save, saveBrowseList };
}
