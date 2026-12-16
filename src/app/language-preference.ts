export function browserLocale(languages: readonly string[], available: Iterable<string>): string {
  const locales = [...available].map(id => ({ id, tag: new Intl.Locale(id).maximize() }));
  for (const language of languages) {
    let requested: Intl.Locale;
    try { requested = new Intl.Locale(language); } catch { continue; }
    const exact = locales.find(({ id }) => id === requested.baseName);
    if (exact) return exact.id;
    const match = requested.maximize();
    const compatible = locales.find(({ tag }) => tag.language === match.language && tag.script === match.script);
    if (compatible) return compatible.id;
  }
  return 'en-US';
}
