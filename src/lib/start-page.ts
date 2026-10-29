export const languageStorageKey = 'civilopedia.language';

/** Use the current edition language first, then the browser's preferred languages. */
export function startLocale(supported: readonly string[], saved: string | null, preferred: readonly string[]): string {
 if (saved && supported.includes(saved)) return saved;
 for (const language of preferred) {
  const tag = language.toLowerCase();
  const exact = supported.find(slug => slug.toLowerCase() === tag);
  if (exact) return exact;
  // Chinese region preferences need to retain their writing system.
  if (tag === 'zh' || tag.startsWith('zh-')) {
   const traditional = /(?:^|-)(?:hant|tw|hk|mo)(?:-|$)/u.test(tag);
   const chinese = supported.find(slug => slug.startsWith(traditional ? 'zh-Hant' : 'zh-Hans'));
   if (chinese) return chinese;
  }
  const base = supported.find(slug => slug.split('-')[0]!.toLowerCase() === tag.split('-')[0]);
  if (base) return base;
 }
 return supported.includes('en-US') ? 'en-US' : supported[0]!;
}
