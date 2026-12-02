import { join } from 'node:path';
import type { GameData } from '../../../src/lib/game-data.ts';
import { slug, plain, type Article, type Catalog } from '../../../src/app/model.ts';
import { read, readArtwork, nativeImage, datasetSources, type Dataset } from '../runtime.ts';
import { civ5Localizer, type Civ5Expression } from './text.ts';
import { readableKey } from '../../../src/lib/civ-format.ts';
import { siteLocale } from '../site-locales.ts';
const nice = (text: string) => readableKey(text.replace(/^(?:TXT_KEY_|LOC_)/, ''));
// Native V lists chapter introductions together under Home. Present each in
// its own chapter so every chapter entry point shares the same introduction.
export const civ5PageRoute = (page: { section: string; id: string }) => {
  const section = page.section === 'home' ? page.id : page.section;
  return { section, path: slug(section) + '/' + (page.section === 'home' && page.id !== 'home' ? 'intro' : slug(page.id)) };
};

export function loadCiv5Datasets(bundle: GameData): Dataset[] {
  const datasets: Dataset[] = [];
  for (const metadata of bundle.manifest.profiles) {
    const id = metadata.id;
    const directory = join(bundle.directory, 'profiles', id);
    const inventory = read(join(directory, 'content.json'));
    if (!inventory.groups) throw new Error('V bundle lacks native navigation groups; re-export with tools/data/civ5/capture.py');
    const art = readArtwork(bundle, id);
    const chapterIcon = (section: string) => {
      const icon = nativeImage(bundle, art.chapters[section]);
      if (!icon) throw new Error(`Missing native V chapter icon: ${id}/${section}`);
      return icon;
    };
    const portraitFor = (key: string) => nativeImage(bundle, key.startsWith('icons/') ? art.icons[key.slice(6)]?.small : art.portraits[key]);
    const homePortraits = new Map<string, Article['portraitChoices']>();
    for (const entry of inventory.pages) {
      if (entry.section !== 'home') continue;
      const choices = (entry.portraitCandidates as string[] | undefined)?.map(key => {
        const image = portraitFor(key);
        if (!image) throw new Error(`Missing V home portrait candidate: ${id}/${key}`);
        return image;
      });
      if (choices?.length) {
        homePortraits.set(entry.key, [...new Map(choices.map(image => [JSON.stringify(image), image])).values()]);
      } else if (!portraitFor(entry.key)) {
        throw new Error(`Missing V home portrait: ${id}/${entry.key}`);
      }
    }
    const referencePaths = new Map<string, string>(inventory.pages.map((page: any) => [page.key, civ5PageRoute(page).path]));
    const introductions = new Set<string>(inventory.pages.filter((page: any) => page.section === 'home').map((page: any) => civ5PageRoute(page).path));
    const sectionTitles = new Map<string, string>(inventory.pages.filter((page: any) => page.section === 'home')
      .map((page: any) => [page.id, page.name]));
    const english = read(join(directory, 'locales/en-US.json'));
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    const locales: typeof metadata.locales = [];
    for (const option of metadata.locales) {
      const locale = option.id, translations = read(join(directory, 'locales', locale + '.json'));
      const { t: sectionText } = civ5Localizer(translations, english, locale);
      const names = siteLocale(locale).names;
      const profileName = id === 'base' ? names.baseEdition : names.expansionEdition.replace('{name}', metadata.name);
      const shortProfileName = id !== 'base' && profileName !== metadata.name ? metadata.name : undefined;
      locales.push({ ...option, profileName, shortProfileName, ui: { brand: plain(sectionText('TXT_KEY_PEDIA_HOME_PAGE_HELP_LABEL')) } });
      const sections: Catalog['sections'] = Object.keys(inventory.sections).map(section => ({
        id: section, name: plain(sectionText(sectionTitles.get(section) ?? '')) || nice(section),
        icon: chapterIcon(section), count: 0, items: [],
      }));
      const sectionsById = new Map(sections.map(section => [section.id, section]));
      const map = new Map<string, Article>();
      for (const entry of inventory.pages) {
        const { t, missing, fallback } = civ5Localizer(translations, english, locale, entry.nativeExpressions ?? {});
        const { path, section: sectionId } = civ5PageRoute(entry);
        const title = t(entry.name);
        if (!Array.isArray(entry.chapters)) throw new Error('V bundle lacks native prose; re-export with tools/data/civ5/capture.py');
        const numberedHistory = entry.layout === 'Civilizations' || entry.layout === 'Leaders';
        // The page title already introduces the sole explanatory section on these home pages.
        const singleHomeSection = entry.section === 'home' && entry.chapters.length === 1;
        const chapters = entry.chapters.map((chapter: { title: string; paragraphs: Civ5Expression[] }) => ({
          title: singleHomeSection ? '' : t(chapter.title),
          paragraphs: chapter.paragraphs.map(key => t(key)),
          history: (chapter.title === 'TXT_KEY_PEDIA_HISTORICAL_LABEL' ||
            (numberedHistory && /_(?:HEADING_\d+|FACTOID(?:_HEADING)?)$/.test(chapter.title))) || undefined,
        }));
        if (!Array.isArray(entry.nativeSidebar)) throw new Error('V bundle lacks native sidebars; re-export with tools/data/civ5/capture.py');
        const facts: Article['facts'] = entry.nativeSidebar.map((box: any) => ({ title: t(box.title), rows: box.rows.map((row: any) => ({
          kind: row.links ? 'icons' : 'text', text: row.text ? t(row.text) : '',
          links: row.links?.map((link: any) => ({ text: t(link.text), target: referencePaths.get(link.target), image: link.artwork ? portraitFor(link.artwork) : undefined })),
        })) }));
        const quotes = entry.textFields.Quote ? [{ text: t(entry.textFields.Quote) }] : [];
        const section = sectionsById.get(sectionId)!;
        const article: Article = { path, identity: entry.layout + '/' + entry.id, title, section: section.name, chapters,
          facts, quotes, icons: Object.fromEntries([...new Set([...JSON.stringify({ chapters, facts, quotes }).matchAll(/\[(ICON_\w+)\]/g)].map(match => match[1]))].flatMap(name => { const sprite = portraitFor('icons/' + name); return sprite ? [[name, sprite]] : []; })),
          notices: [
            ...(fallback.size ? [`${fallback.size} distinct text keys use English fallback.`] : []),
            ...(missing.size ? [`${missing.size} source text keys are unavailable.`] : []),
          ],
        };
        article.portraitChoices = homePortraits.get(entry.key);
        article.portrait = article.portraitChoices?.[0] ?? portraitFor(entry.key);
        if (map.has(path)) throw new Error(`Duplicate V path: ${path}`);
        map.set(path, article);
        const group = inventory.groups[entry.section].find((group: { id: number }) => group.id === entry.placements[0].group);
        section.items.push({ path, name: plain(title), identity: article.identity, group: group ? plain(t(group.name)) : '', variants: {} }); section.count++;
      }
      // The native population has already ordered concepts by their dependency
      // sequence. Other chapters alphabetize within each native placement group.
      const placements = new Map<string, { group: number; index: number }>(inventory.pages.map((page: any) => [referencePaths.get(page.key)!, page.placements[0]]));
      const collator = new Intl.Collator(locale);
      for (const section of sections) {
        const order = new Map<number, number>(inventory.groups[section.id].map((group: { id: number }, index: number) => [group.id, index]));
        section.items.sort((a, b) => {
          if (introductions.has(a.path) !== introductions.has(b.path)) return introductions.has(a.path) ? -1 : 1;
          const left = placements.get(a.path)!, right = placements.get(b.path)!;
          return (order.get(left.group) ?? -1) - (order.get(right.group) ?? -1) || (section.id === 'concepts' || section.id === 'home'
            ? left.index - right.index : collator.compare(a.name, b.name));
        });
      }
      catalogs.push({ game: '5', profile: id, locale, full: true, sections }); articles.push(map);
    }
    datasets.push({ game: '5', profile: { ...metadata, locales }, catalogs, articles, sources: datasetSources(bundle, import.meta.url, 'tools/data/civ5/text.ts') });
  }
  return datasets;
}
