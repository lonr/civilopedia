import type { GameData } from '../../../src/lib/game-data.ts';
import { slug, plain, type Article, type Catalog, type Image } from '../../../src/app/model.ts';
import { readArtwork, nativeImage, datasetSources, type Dataset } from '../runtime.ts';
import { loadCiv7, civ7Localizer, civ7Path } from '../../../src/lib/civ7.ts';
import { civ7ArticleView, civ7BrowseView } from '../../../src/lib/civ7-view.ts';

export function loadCiv7Datasets(bundle: GameData): Dataset[] {
  const datasets: Dataset[] = [];
  for (const profile of loadCiv7(bundle)) {
    const { metadata } = profile;
    const art = readArtwork(bundle, profile.age);
    const chapterIcon = (section: { id: string }): Image => {
      const icon = nativeImage(bundle, art.chapters[slug(section.id)]);
      if (!icon) throw new Error(`Missing native VII chapter icon: ${section.id}`);
      return icon;
    };
    const inlineIcon = (key: string) => nativeImage(bundle, art.icons[key.toUpperCase()]?.small);
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    const locales: typeof metadata.locales = [];
    const ageKey = `LOC_AGE_${profile.age.toUpperCase()}_NAME`;
    for (const locale of metadata.locales) {
      const t = civ7Localizer(profile, locale.id);
      const ageName = plain(t(ageKey));
      locales.push({ ...locale, profileName: ageName === ageKey ? undefined : ageName });
      const sections = civ7BrowseView(profile, t, locale.id).map(section => ({ id: slug(section.id), name: section.name, icon: chapterIcon(profile.sections.find(native => native.id === section.id)!), count: section.groups.reduce((n, group) => n + group.items.length, 0), items: section.groups.flatMap(group => group.items.map(item => ({ path: item.path, name: plain(item.name), identity: item.path, group: group.name, variants: {} }))) }));
      const map = new Map<string, Article>();
      for (const entry of profile.pages) {
        const view = civ7ArticleView(profile, entry, t, locale.id), path = civ7Path(entry);
        const article: Article = { path, identity: path, title: view.title, section: view.section,
          chapters: view.chapters.map(chapter => ({ ...chapter, history: chapter.id === 'HISTORY' || undefined })),
          facts: view.sidebar.map(box => ({ title: box.title, rows: box.rows.map(row => row.icon
            ? { kind: 'text', text: `${row.label} [icon:${row.icon}] ${row.value}` }
            : !row.label && row.target
              ? { kind: 'text', text: row.value, target: row.target }
              : { kind: 'text', text: row.label, value: row.value, ...(row.target ? { target: row.target } : {}) }) })),
          portrait: nativeImage(bundle, art.portraits[entry.key]),
          quotes: view.quote ? [view.quote] : [], icons: {}, notices: [],
        };
        for (const match of JSON.stringify(article).matchAll(/\[(icon:([\w]+)|ICON_([\w]+))\]/gi)) {
          const icon = inlineIcon(match[2] ?? match[3]);
          if (icon) article.icons[match[1].toUpperCase()] = icon;
        }
        map.set(path, article);
      }
      catalogs.push({ game: '7', profile: profile.age, locale: locale.id, full: true, sections }); articles.push(map);
    }
    datasets.push({ game: '7', profile: { ...metadata, locales }, catalogs, articles, sources: datasetSources(bundle, import.meta.url) });
  }
  return datasets;
}
