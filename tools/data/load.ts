import { loadGameData } from '../../src/lib/game-data.ts';
import { variantPath, plain, type Article, type Game } from '../../src/app/model.ts';
import { withNativeMessages } from '../../src/app/localization.ts';
import { assertInlineIcons } from './inline-icons.ts';
import { loadCiv5Datasets } from './civ5/adapter.ts';
import { loadCiv6Datasets } from './civ6/adapter.ts';
import { loadCiv7Datasets } from './civ7/adapter.ts';
import { media, type Dataset } from './runtime.ts';
import { siteLocale } from './site-locales.ts';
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
