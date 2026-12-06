import type { Catalog, Item } from './model.ts';

export type SearchItem = Item & { section: string; sectionId: string; normalizedName: string };
const normalize = (value: string, locale?: string) => value.normalize('NFKC').toLocaleLowerCase(locale);

export function indexCatalog(catalog: Catalog | null) {
  const items = catalog?.sections.flatMap(section => section.items.map(item => ({
      ...item, section: section.name, sectionId: section.id,
      normalizedName: normalize(item.name, catalog.locale),
    }))) ?? [];
  const firstPaths = new Set(catalog?.sections.map(section => section.items[0]?.path));
  return {
    locale: catalog?.locale, game: catalog?.game, items,
    chapterItems: items.filter(item => firstPaths.has(item.path)),
  };
}

export function searchCatalog(index: ReturnType<typeof indexCatalog>, query: string, chapter: string) {
  const term = normalize(query, index.locale).trim();
  // Stable buckets preserve catalog order within each rank without sorting or
  // recreating rows, so existing links can be reused when the query changes.
  const exact: SearchItem[] = [], prefix: SearchItem[] = [], contains: SearchItem[] = [];
  const home = !term && chapter === 'home' && index.game === '5';
  for (const item of home ? index.chapterItems : index.items) {
    if (!term) {
      if (home || !chapter || item.sectionId === chapter) contains.push(item);
    } else if (item.normalizedName === term) exact.push(item);
    else if (item.normalizedName.startsWith(term)) prefix.push(item);
    else if (item.normalizedName.includes(term)) contains.push(item);
  }
  const items = [...exact, ...prefix, ...contains];
  const groups = new Map<string, SearchItem[]>();
  for (const item of items) {
    const name = item.group || (!term && chapter ? '' : item.section);
    const group = groups.get(name);
    if (group) group.push(item);
    else groups.set(name, [item]);
  }
  return { term, items, groups };
}

export function yieldToInput(): Promise<void> {
  const scheduler = (globalThis as typeof globalThis & { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  return scheduler?.yield ? scheduler.yield() : new Promise(resolve => setTimeout(resolve, 0));
}
