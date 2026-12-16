import { loadGameData } from '../../src/lib/game-data.ts';
import { variantPath, plain, wikipediaVariants, type Article, type Game } from '../../src/app/model.ts';
import { withNativeMessages } from '../../src/app/localization.ts';
import { assertInlineIcons } from './inline-icons.ts';
import { loadCiv5Datasets } from './civ5/adapter.ts';
import { loadCiv6Datasets } from './civ6/adapter.ts';
import { loadCiv7Datasets } from './civ7/adapter.ts';
import { media, type Dataset } from './runtime.ts';
import { siteLocale } from './site-locales.ts';
import wikipediaEntries from '../../data/shared/wikipedia.json' with { type: 'json' };
export { media };
export type { Dataset, Media } from './runtime.ts';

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
  const primaryProfiles: Record<Game, string> = { '5': 'brave-new-world', '6': 'gathering-storm', '7': 'antiquity' };
  const fingerprint = (article: Article) => JSON.stringify([plain(article.title), article.chapters, article.facts, article.quotes]);
  for (const dataset of datasets) {
    if (dataset.profile.id === primaryProfiles[dataset.game]) continue;
    const primary = datasets.find(other => other.game === dataset.game && other.profile.id === primaryProfiles[dataset.game]);
    if (!primary) continue;
    for (const [index, catalog] of dataset.catalogs.entries()) {
      const primaryIndex = primary.profile.locales.findIndex(locale => locale.id === catalog.locale);
      if (primaryIndex < 0) continue;
      const primaryCatalog = primary.catalogs[primaryIndex];
      const primaryArticles = primary.articles[primaryIndex];
      for (const article of dataset.articles[index].values()) {
        const match = variantPath(primaryArticles, article);
        const primaryArticle = match ? primaryArticles.get(match) : undefined;
        if (primaryArticle && fingerprint(article) === fingerprint(primaryArticle)) {
          article.canonical = match === article.path ? true : match;
        }
      }
      for (const section of catalog.sections) {
        const primarySection = primaryCatalog.sections.find(other => other.id === section.id);
        if (!primarySection) continue;
        if (plain(section.name) === plain(primarySection.name) &&
          JSON.stringify(section.items.map(item => [item.path, plain(item.name), plain(item.group)])) ===
          JSON.stringify(primarySection.items.map(item => [item.path, plain(item.name), plain(item.group)]))) {
          section.canonical = true;
        }
      }
    }
  }
  return datasets;
}
