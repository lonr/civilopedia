export interface EntryRef {
  ruleset: string;
  locale: string;
  sectionId: string;
  pageId: string;
}

export interface NamedEntry extends EntryRef {
  name: string;
}

/** Section is essential: INTRO is a different entry in each section. */
export function entryKey(entry: EntryRef): string {
  return JSON.stringify([
    entry.ruleset,
    entry.locale,
    entry.sectionId,
    entry.pageId,
  ]);
}

export function copyRef(entry: EntryRef): EntryRef {
  return {
    ruleset: entry.ruleset,
    locale: entry.locale,
    sectionId: entry.sectionId,
    pageId: entry.pageId,
  };
}

/** Stable clean route shared by server rendering and saved browser tabs. */
export function entryHref(entry: EntryRef): string {
  return (
    "/" +
    [browserLocale(entry.locale) ?? entry.locale, entry.ruleset, entry.sectionId, entry.pageId]
      .map((segment) => encodeURIComponent(segment))
      .join("/") +
    "/"
  );
}

export function browserLocale(locale: string): string | undefined {
  try {
    return Intl.getCanonicalLocales(locale.replaceAll("_", "-"))[0];
  } catch {
    return undefined;
  }
}
