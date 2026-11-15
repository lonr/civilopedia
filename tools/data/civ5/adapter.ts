import { join } from 'node:path';
import type { GameData } from '../../../src/lib/game-data.ts';
import { slug, plain, type Article, type Catalog } from '../../../src/app/model.ts';
import { read, readArtwork, nativeImage, datasetSources, type Dataset } from '../runtime.ts';
import { civ5Localizer, type Civ5Expression } from './text.ts';
import { readableKey } from '../../../src/lib/civ-format.ts';
const nice = (text: string) => readableKey(text.replace(/^(?:TXT_KEY_|LOC_)/, ''));

export function loadCiv5Datasets(bundle: GameData): Dataset[] {
  const datasets: Dataset[] = [];
  for (const metadata of bundle.manifest.profiles) {
    const id = metadata.id;
    const directory = join(bundle.directory, 'profiles', id);
    const inventory = read(join(directory, 'content.json'));
    const art = readArtwork(bundle, id);
    const chapterIcon = (section: string) => {
      const icon = nativeImage(bundle, art.chapters[section]);
      if (!icon) throw new Error(`Missing native V chapter icon: ${id}/${section}`);
      return icon;
    };
    const portraitFor = (key: string) => nativeImage(bundle, key.startsWith('icons/') ? art.icons[key.slice(6)]?.small : art.portraits[key]);
    const referencePaths = new Map<string, string>(inventory.pages.map((page: any) => [page.key, slug(page.section) + '/' + slug(page.id)]));
    const localeIds = metadata.locales.map(locale => locale.id);
    const english = read(join(directory, 'locales/en-US.json'));
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    for (const localeId of localeIds) {
      const locale = localeId.replaceAll('_', '-'), translations = read(join(directory, 'locales', localeId + '.json'));
      const sections: Catalog['sections'] = Object.keys(inventory.sections).map(section => ({ id: section, name: nice(section), icon: chapterIcon(section), count: 0, items: [] }));
      const map = new Map<string, Article>();
      for (const entry of inventory.pages) {
        const { t, missing, fallback } = civ5Localizer(translations, english, locale, entry.nativeExpressions ?? {});
        const path = slug(entry.section) + '/' + slug(entry.id);
        const title = t(entry.name);
        if (!Array.isArray(entry.chapters)) throw new Error('V bundle lacks native prose; re-export with tools/data/civ5/capture.py');
        const chapters = entry.chapters.map((chapter: { title: string; paragraphs: Civ5Expression[] }) => ({ title: t(chapter.title), paragraphs: chapter.paragraphs.map(key => t(key)) }));
        if (!Array.isArray(entry.nativeSidebar)) throw new Error('V bundle lacks native sidebars; re-export with tools/data/civ5/capture.py');
        const facts: Article['facts'] = entry.nativeSidebar.map((box: any) => ({ title: t(box.title), rows: box.rows.map((row: any) => ({
          kind: row.links ? 'icons' : 'text', text: row.text ? t(row.text) : '',
          links: row.links?.map((link: any) => ({ text: t(link.text), target: referencePaths.get(link.target), image: link.artwork ? portraitFor(link.artwork) : undefined })),
        })) }));
        const quotes = entry.textFields.Quote ? [{ text: t(entry.textFields.Quote) }] : [];
        const article: Article = { path, identity: entry.layout + '/' + entry.id, title, section: nice(entry.section), chapters,
          facts, quotes, icons: Object.fromEntries([...new Set([...JSON.stringify({ chapters, facts, quotes }).matchAll(/\[(ICON_\w+)\]/g)].map(match => match[1]))].flatMap(name => { const sprite = portraitFor('icons/' + name); return sprite ? [[name, sprite]] : []; })),
          notices: ['Civilization V is a preview. Native article, localization and artwork acceptance checks are still in progress.', ...(fallback.size ? [`${fallback.size} distinct text keys use English fallback.`] : []), ...(missing.size ? [`${missing.size} source text keys are unavailable.`] : [])],
        };
        article.portrait = portraitFor(entry.key);
        if (map.has(path)) throw new Error(`Duplicate V path: ${path}`);
        map.set(path, article);
        const section = sections.find(section => section.id === entry.section)!;
        section.items.push({ path, name: plain(title), identity: article.identity, group: '', variants: {} }); section.count++;
      }
      for (const section of sections) section.items.sort((a, b) => a.name.localeCompare(b.name, locale));
      catalogs.push({ game: '5', profile: id, locale, full: true, sections }); articles.push(map);
    }
    datasets.push({ game: '5', profile: metadata, catalogs, articles, sources: datasetSources(bundle, import.meta.url, 'tools/data/civ5/text.ts') });
  }
  return datasets;
}
