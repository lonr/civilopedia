import { loadGameData } from '../../src/lib/game-data.ts';
import { variantPath, plain, wikipediaVariants, type Article, type Game, type Catalog, type Item } from '../../src/app/model.ts';
import { qualifiedTitle, withNativeMessages } from '../../src/app/localization.ts';
import { assertInlineIcons } from './inline-icons.ts';
import { loadCiv5Datasets } from './civ5/adapter.ts';
import { loadCiv6Datasets } from './civ6/adapter.ts';
import { loadCiv7Datasets } from './civ7/adapter.ts';
import { media, type Dataset } from './runtime.ts';
import { siteLocale } from './site-locales.ts';
import wikipediaEntries from '../../data/shared/wikipedia.json' with { type: 'json' };
export { media };
export type { Dataset, Media } from './runtime.ts';

// Resolve repeated names before the server slices the catalog for individual pages.
function distinguishEntries(catalog: Catalog) {
  const byName = new Map<string, { item: Item; chapter: string; context: string }[]>();
  for (const section of catalog.sections) {
    const chapter = plain(section.name);
    for (const item of section.items) {
      const group = plain(item.group);
      const context = group && group !== item.name ? group : chapter;
      const matches = byName.get(item.name) ?? [];
      matches.push({ item, chapter, context });
      byName.set(item.name, matches);
    }
  }
  const number = new Intl.NumberFormat(catalog.locale);
  for (const [name, matches] of byName) {
    if (matches.length < 2) continue;
    for (const row of matches) {
      const { item, chapter, context } = row;
      // A group can also be a chapter in its own right, e.g. City-States under Concepts.
      const shared = context !== chapter && matches.some(other => other.chapter !== chapter && other.context === context);
      item.displayName = qualifiedTitle(name, shared ? chapter + ' / ' + context : context);
      // When even the native group and title match, distinguish entries by reading order.
      const peers = matches.filter(other => other.chapter === chapter && other.context === context);
      if (peers.length > 1) item.displayName += ` (${number.format(peers.indexOf(row) + 1)}/${number.format(peers.length)})`;
    }
  }
}

export async function loadDatasets(target: 'all' | Game = 'all'): Promise<Dataset[]> {
  media.clear();
  const selected: Game[] = target === 'all' ? ['5', '6', '7'] : [target];
  const bundles = new Map(selected.map(game => [game, loadGameData(game)]));
  const loaders = { '5': loadCiv5Datasets, '6': loadCiv6Datasets, '7': loadCiv7Datasets };
  const datasets = (['6', '7', '5'] as const).flatMap(game => {
    const bundle = bundles.get(game);
    return bundle ? loaders[game](bundle) : [];
  });
  const wikipediaByGame = new Map(selected.map(game => [game, new Map<string, Readonly<Record<string, string>>>()]));
  for (const [id, { identities, titles }] of Object.entries(wikipediaEntries)) {
    if (!/^Q[1-9]\d*$/.test(id) || !titles.en.trim()) throw new Error(`Invalid Wikipedia entry: ${id}`);
    for (const game of selected) {
      const entries = wikipediaByGame.get(game)!;
      for (const identity of (identities as Partial<Record<Game, string[]>>)[game] ?? []) {
        if (entries.has(identity)) throw new Error(`Duplicate Wikipedia match: ${game}/${identity}`);
        entries.set(identity, titles);
      }
    }
  }
  for (const game of selected) {
    const entries = wikipediaByGame.get(game)!;
    const matched = new Set<string>();
    for (const dataset of datasets.filter(dataset => dataset.game === game)) {
      for (const [index, articles] of dataset.articles.entries()) {
        const { locale } = dataset.catalogs[index];
        const language = locale.split('-')[0];
        const variant = wikipediaVariants[locale];
        for (const article of articles.values()) {
          const titles = entries.get(article.identity);
          if (!titles) continue;
          matched.add(article.identity);
          const localTitle = titles[language];
          const linkLanguage = localTitle ? language : 'en';
          const title = localTitle || titles.en;
          const slug = encodeURIComponent(title.replaceAll(' ', '_'));
          article.wikipedia = {
            title,
            displayTitle: localTitle && variant ? titles[variant] : undefined,
            href: `https://${linkLanguage}.wikipedia.org/wiki/${slug}`,
            language: linkLanguage,
          };
          if (!localTitle) article.wikipedia.fallback = true;
        }
      }
    }
    for (const identity of entries.keys()) {
      if (!matched.has(identity)) throw new Error(`Unknown article for Wikipedia match: ${game}/${identity}`);
    }
  }
  for (const dataset of datasets) for (const [index, articles] of dataset.articles.entries()) {
    for (const article of articles.values()) assertInlineIcons(article, `${dataset.game}/${dataset.profile.id}/${dataset.catalogs[index].locale}/${article.path}`);
  }
  for (const dataset of datasets) {
    if (dataset.catalogs.length !== dataset.profile.locales.length) throw new Error(`Incomplete locale inventory: ${dataset.game}/${dataset.profile.id}`);
    for (const [index, catalog] of dataset.catalogs.entries()) {
      const locale = dataset.profile.locales[index];
      if (catalog.locale !== locale.id || dataset.articles[index].size !== dataset.profile.articles) throw new Error(`Profile inventory mismatch: ${dataset.game}/${dataset.profile.id}/${catalog.locale}`);
      catalog.messages = withNativeMessages(siteLocale(locale.id).messages, locale.ui);
      distinguishEntries(catalog);
      for (const section of catalog.sections) {
        if (!section.icon) throw new Error(`Missing native chapter artwork: ${dataset.game}/${dataset.profile.id}/${section.id}`);
        for (const item of section.items) {
          const portrait = dataset.articles[index].get(item.path)?.portrait;
          if (portrait) item.portrait = portrait;
        }
      }
    }
  }
  // Availability links refer to distinct resolved variants; no content deduplication.
  for (const dataset of datasets) for (const catalog of dataset.catalogs) for (const section of catalog.sections) for (const item of section.items) {
    for (const target of datasets.filter(other => other.game === dataset.game)) {
      const index = target.profile.locales.findIndex(locale => locale.id === catalog.locale);
      if (index < 0) continue;
      const match = variantPath(target.articles[index], item);
      if (match) item.variants[target.profile.id] = match === item.path ? true : match;
    }
  }
  const profilePrecedence: Record<Game, readonly string[]> = {
    '5': ['brave-new-world', 'gods-and-kings', 'base'],
    '6': ['gathering-storm', 'rise-and-fall', 'standard'],
    '7': ['antiquity', 'exploration', 'modern'],
  };
  const normalizeText = (text: string) => text.replace(/\s+/g, ' ').trim();
  const fingerprint = (article: Article) => JSON.stringify([
    plain(article.title),
    article.chapters.map(chapter => ({
      title: normalizeText(chapter.title),
      subtitle: chapter.subtitle ? normalizeText(chapter.subtitle) : undefined,
      paragraphs: chapter.paragraphs.map(normalizeText),
      history: chapter.history,
    })),
    article.facts.map(box => ({
      title: normalizeText(box.title),
      rows: box.rows.map(row => ({
        kind: row.kind,
        text: normalizeText(row.text),
        value: row.value ? normalizeText(row.value) : undefined,
        target: row.target,
        images: row.images?.length || undefined,
        links: row.links?.map(link => ({
          text: normalizeText(link.text),
          detail: link.detail ? normalizeText(link.detail) : undefined,
          target: link.target,
        })),
      })),
    })),
    article.quotes.map(quote => ({
      text: normalizeText(quote.text),
      author: quote.author ? normalizeText(quote.author) : undefined,
    })),
  ]);
  const sectionFingerprint = (section: Dataset['catalogs'][number]['sections'][number]) => JSON.stringify([
    plain(section.name),
    section.items.map(item => [item.path, plain(item.name), plain(item.group)]),
  ]);
  for (const game of selected) {
    const ordered = profilePrecedence[game]
      .map(id => datasets.find(dataset => dataset.game === game && dataset.profile.id === id))
      .filter((dataset): dataset is Dataset => !!dataset);
    if (ordered.length < 2) continue;
    const primaryProfile = ordered[0].profile.id;
    const articleFingerprints = ordered.map(dataset =>
      dataset.articles.map(articles => new Map([...articles].map(([path, article]) => [path, fingerprint(article)]))),
    );
    const sectionFingerprints = ordered.map(dataset =>
      dataset.catalogs.map(catalog => new Map(catalog.sections.map(section => [section.id, sectionFingerprint(section)]))),
    );
    for (let i = 1; i < ordered.length; i++) {
      const dataset = ordered[i];
      for (const [index, catalog] of dataset.catalogs.entries()) {
        for (const article of dataset.articles[index].values()) {
          const articleFp = articleFingerprints[i][index].get(article.path)!;
          for (let targetIdx = 0; targetIdx < i; targetIdx++) {
            const target = ordered[targetIdx];
            const targetLocaleIndex = target.profile.locales.findIndex(locale => locale.id === catalog.locale);
            if (targetLocaleIndex < 0) continue;
            const targetArticles = target.articles[targetLocaleIndex];
            const match = variantPath(targetArticles, article);
            const targetArticle = match ? targetArticles.get(match) : undefined;
            if (!targetArticle || targetArticle.canonical) continue;
            if (articleFp === articleFingerprints[targetIdx][targetLocaleIndex].get(match!)) {
              article.canonical = target.profile.id === primaryProfile
                ? (match === article.path ? true : match)
                : (match === article.path ? { profile: target.profile.id } : { profile: target.profile.id, path: match });
              break;
            }
          }
        }
        for (const section of catalog.sections) {
          const sectionFp = sectionFingerprints[i][index].get(section.id)!;
          for (let targetIdx = 0; targetIdx < i; targetIdx++) {
            const target = ordered[targetIdx];
            const targetLocaleIndex = target.profile.locales.findIndex(locale => locale.id === catalog.locale);
            if (targetLocaleIndex < 0) continue;
            const targetSection = target.catalogs[targetLocaleIndex].sections.find(other => other.id === section.id);
            if (!targetSection || targetSection.canonical) continue;
            if (sectionFp === sectionFingerprints[targetIdx][targetLocaleIndex].get(section.id)) {
              section.canonical = target.profile.id === primaryProfile ? true : target.profile.id;
              break;
            }
          }
        }
      }
      const localeIds = dataset.profile.locales.map(locale => locale.id);
      for (const path of dataset.articles[0].keys()) {
        const selfLocales = localeIds.filter((_, locIdx) => !dataset.articles[locIdx].get(path)?.canonical);
        if (selfLocales.length > 0 && selfLocales.length < localeIds.length) {
          for (let locIdx = 0; locIdx < localeIds.length; locIdx++) {
            const article = dataset.articles[locIdx].get(path);
            if (article && !article.canonical) article.alternateLocales = selfLocales;
          }
        }
      }
      for (const { id } of dataset.catalogs[0].sections) {
        const selfLocales = localeIds.filter((_, locIdx) => !dataset.catalogs[locIdx].sections.find(section => section.id === id)?.canonical);
        if (selfLocales.length > 0 && selfLocales.length < localeIds.length) {
          for (let locIdx = 0; locIdx < localeIds.length; locIdx++) {
            const section = dataset.catalogs[locIdx].sections.find(other => other.id === id);
            if (section && !section.canonical) section.alternateLocales = selfLocales;
          }
        }
      }
    }
  }
  return datasets;
}
