import {
  browserLocale,
  entryKey,
  type NamedEntry,
} from "./entries.ts";

export interface SearchContext {
  ruleset: string;
  locale: string;
}

export type NameMatch = "exact" | "prefix" | "substring";

export interface NameSearchResult {
  entry: NamedEntry;
  match: NameMatch;
}

/** Compatibility normalization, whitespace cleanup, and locale-aware case folding.
 * Straight and typographic apostrophes are equivalent. Accents remain meaningful. No stemming, fuzzy matching, aliases,
 * pinyin expansion, description search, or game-ID search is performed.
 */
export function normalizeName(text: string, locale: string): string {
  const cleaned = text.normalize("NFKC").replaceAll("’", "'").trim().replace(/\s+/gu, " ");
  const language = browserLocale(locale);
  return language
    ? cleaned.toLocaleLowerCase(language)
    : cleaned.toLowerCase();
}

/** Build once when the selected ruleset/language catalog changes. */
export function createNameSearch(
  entries: readonly NamedEntry[],
  context: SearchContext,
): (query: string) => NameSearchResult[] {
  const language = browserLocale(context.locale);
  const collator = new Intl.Collator(language ?? "en", {
    usage: "sort",
    sensitivity: "variant",
    numeric: true,
  });
  const seen = new Set<string>();
  const indexed = entries
    .filter(
      (entry) =>
        entry.ruleset === context.ruleset && entry.locale === context.locale,
    )
    .map((entry) => {
      const key = entryKey(entry);
      if (seen.has(key)) throw new Error(`Duplicate entry identity: ${key}`);
      seen.add(key);
      // Freeze a copy so later caller mutations cannot desynchronize the index.
      return {
        entry: Object.freeze({ ...entry }),
        normalized: normalizeName(entry.name, context.locale),
        key,
      };
    });

  return (query) => {
    const needle = normalizeName(query, context.locale);
    if (!needle) return [];
    const results: Array<NameSearchResult & { rank: number; key: string }> = [];
    for (const item of indexed) {
      const position = item.normalized.indexOf(needle);
      if (position < 0) continue;
      const rank = item.normalized === needle ? 0 : position === 0 ? 1 : 2;
      results.push({
        entry: item.entry,
        match: rank === 0 ? "exact" : rank === 1 ? "prefix" : "substring",
        rank,
        key: item.key,
      });
    }
    results.sort(
      (a, b) =>
        a.rank - b.rank ||
        collator.compare(a.entry.name, b.entry.name) ||
        (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
    );
    return results.map(({ entry, match }) => ({ entry, match }));
  };
}
