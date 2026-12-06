import { join } from 'node:path';
import type { GameData } from '../../../src/lib/game-data.ts';
import { slug, plain, type Article, type Catalog, type Image, type Fact } from '../../../src/app/model.ts';
import { read, readArtwork, nativeImage, datasetSources, type Dataset } from '../runtime.ts';
import { loadProfiles, type Ruleset } from '../../../src/lib/profiles.ts';
import { makeLocalizer, entryText, readableKey } from '../../../src/lib/civ-format.ts';
import { nativeFactText, type NativeFactExpression } from '../../../src/lib/native-fact-text.ts';
import { articleText } from '../site-locales.ts';
import { orderedEntryGroups } from '../../../src/lib/entry-groups.ts';
import type { NativeFact, NativeFactBox, TranslationData } from '../../../src/lib/content-types.ts';
const nice = (text: string) => readableKey(text.replace(/^(?:TXT_KEY_|LOC_)/, ''));
const rulesetNames: Record<Ruleset, string> = {
  standard: 'LOC_RULESET_NAME',
  'rise-and-fall': 'LOC_PEDIA_CONCEPTS_PAGEGROUP_EXPANSION_NAME',
  'gathering-storm': 'LOC_PEDIA_CONCEPTS_PAGEGROUP_EXPANSION2_NAME',
};
const expansionNames = { 'rise-and-fall': 'LOC_EXPANSION1_NAME', 'gathering-storm': 'LOC_EXPANSION2_NAME' } as const;

// These lists use Locale.Compare in the installed CivilopediaPage_*.lua layouts.
const sortedFactHeaders: Record<string, readonly string[]> = {
  Terrain: ['LOC_UI_PEDIA_VALID_RESOURCES'],
  Feature: ['LOC_UI_PEDIA_VALID_RESOURCES'],
  Building: ['LOC_UI_PEDIA_ADJACENCY', 'LOC_UI_PEDIA_PLACEMENT'],
  District: ['LOC_UI_PEDIA_PLACEMENT', 'LOC_UI_PEDIA_USAGE_UNLOCKS_BUILDINGS', 'LOC_UI_PEDIA_USAGE_UNLOCKS_UNITS'],
  Improvement: ['LOC_UI_PEDIA_PLACEMENT', 'LOC_UI_PEDIA_BUILT_BY'],
  Route: ['LOC_UI_PEDIA_BUILT_BY'],
  Resource: ['LOC_UI_PEDIA_PLACEMENT'],
  Project: ['LOC_UI_PEDIA_PROJECTS'],
  UnitPromotion: ['LOC_UI_PEDIA_PROMOTIONS'],
  Governor: ['LOC_UI_PEDIA_TITLES'],
};
const expansionResourceHeaders = ['LOC_UI_PEDIA_IMPROVED_BY', 'LOC_UI_PEDIA_RESOURCES_BUILDINGS',
  'LOC_UI_PEDIA_RESOURCES_PROJECTS', 'LOC_UI_PEDIA_RESOURCES_ROUTES', 'LOC_UI_PEDIA_RESOURCES_UNITS'];

function sortRuns<T>(items: T[], group: (item: T) => string | undefined, compare: (a: T, b: T) => number): T[] {
  const result: T[] = [];
  for (let start = 0; start < items.length;) {
    const key = group(items[start]);
    let end = start + 1;
    if (key !== undefined) while (end < items.length && group(items[end]) === key) end++;
    const run = items.slice(start, end);
    result.push(...(run.length > 1 ? run.sort(compare) : run));
    start = end;
  }
  return result;
}

function sidebarItems(box: NativeFactBox, layout: string, ruleset: Ruleset,
  expressions: Record<string, NativeFactExpression>, compareText: (a: string, b: string) => number): NativeFact[] {
  if (box.title !== 'LOC_UI_PEDIA_UNLOCKS') {
    const headers = sortedFactHeaders[layout];
    if (!headers) return box.items;
    const resourceUsage = layout === 'Resource' && ruleset === 'gathering-storm' && box.title === 'LOC_UI_PEDIA_USAGE';
    const terrainTraits = (layout === 'Terrain' || layout === 'Feature') && box.title === 'LOC_UI_PEDIA_TRAITS';
    let sortedHeader: string | undefined;
    const groups = new Map<NativeFact, string>();
    for (const item of box.items) {
      const caption = item.text ?? '';
      if (item.kind === 'header') {
        const source = expressions[caption]?.expressions[0]?.source ?? caption;
        sortedHeader = headers.includes(source) || resourceUsage && expansionResourceHeaders.includes(source) ? source : undefined;
      } else if (item.kind === 'separator') {
        sortedHeader = undefined;
      } else if (item.kind === 'icon' && sortedHeader && sortedHeader !== 'LOC_UI_PEDIA_ADJACENCY') {
        // Building adjacency icons are emitted in a fixed district/improvement/resource order.
        groups.set(item, 'icons');
      } else if (item.kind === 'label' &&
        (sortedHeader && layout !== 'District' || terrainTraits && /^\[ICON_BULLET\]/i.test(expressions[caption]?.text ?? caption))) {
        groups.set(item, 'labels');
      }
    }
    return sortRuns(box.items, item => groups.get(item), (a, b) => compareText(a.text ?? '', b.text ?? ''));
  }

  // Civ VI batches unlocks into rows of four. The website displays one unlock per line.
  const items: NativeFact[] = [];
  for (const item of box.items) {
    const previous = items.at(-1);
    if (item.kind === 'icons' && previous?.kind === 'icons') {
      items[items.length - 1] = { ...previous, icons: [...(previous.icons ?? []), ...(item.icons ?? [])] };
    } else {
      items.push(item);
    }
  }
  if (layout === 'Technology' || layout === 'Civic') {
    for (const [index, item] of items.entries()) {
      if (!item.icons) continue;
      // The native list is already grouped by GameInfo.Types.Kind. For shipped
      // unlocks, the type prefix in each icon identifies that same group.
      const icons = sortRuns(item.icons, icon => /^ICON_([^_]+)_/.exec(icon.icon)?.[1],
        (a, b) => compareText(a.tooltip ?? '', b.tooltip ?? ''));
      items[index] = { ...item, icons };
    }
  }
  return items;
}

export function loadCiv6Datasets(bundle: GameData): Dataset[] {
  const datasets: Dataset[] = [];
  for (const profile of loadProfiles(bundle)) {
    const { directory, content, ruleset } = profile;
    const metadata = bundle.manifest.profiles.find(profile => profile.id === ruleset)!;
    const art = readArtwork(bundle, ruleset);
    const factIcon = (key: string): Image | undefined => nativeImage(bundle, art.icons[key.toUpperCase()]?.large);
    const inlineIcon = (key: string): Image | undefined => {
      const token = key.toUpperCase();
      const font = 'ICON_FONT_' + token.replace(/^ICON_/, '');
      return nativeImage(bundle, (art.icons[font] ?? art.icons[token])?.large);
    };
    const english = read<TranslationData>(join(directory, 'locales/en-US.json'));
    const expressions = read<Record<string, NativeFactExpression>>(join(directory, 'expressions.json'));
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    const locales: typeof metadata.locales = [];
    for (const option of metadata.locales) {
      const locale = content.locales.find(locale => locale.slug === option.id)!;
      const rows = read<TranslationData>(join(directory, 'locales', locale.slug + '.json'));
      const powerLoad = rows.entries.LOC_UI_PEDIA_BASE_POWER_LOAD;
      if (powerLoad?.Text && (locale.slug === 'zh-Hans-CN' || locale.slug === 'zh-Hant-HK')) {
        powerLoad.Text = powerLoad.Text.replace(/(\{1_PowerRequired\})[点點]/u, '$1');
      }
      const localize = makeLocalizer(rows.entries, english.entries, locale.slug);
      const native = (key: string) => rows.entries[key]?.Text ? plain(localize(key)) : undefined;
      const nameKey = rulesetNames[ruleset];
      const name = native(nameKey);
      const expansion = ruleset !== 'standard' && locale.slug !== 'en-US' && name === english.entries[nameKey]?.Text
        ? native(expansionNames[ruleset]) : undefined;
      locales.push({ ...option, profileName: expansion || name, shortProfileName: expansion ? name : undefined, ui: locale.slug === 'en-US' ? undefined : {
        brand: native('LOC_UI_PEDIA_TITLE'), ruleset: native('LOC_RULESET')?.replace(/[:：]$/, ''),
      } });
      const lookup = (source: string) => expressions[source] ? nativeFactText(expressions[source], rows.entries, english.entries, locale.slug) : localize(source);
      const text = (key: string) => key === 'description' ? lookup('LOC_UI_PEDIA_DESCRIPTION')
        : key.startsWith('LOC_') || key.includes('{LOC_') ? lookup(key) : articleText(locale.slug, key);
      const sections = content.sections.map(section => ({ id: slug(section.id), name: text(section.name), icon: nativeImage(bundle, art.chapters[slug(section.id)]), count: 0, items: [] as Catalog['sections'][number]['items'] }));
      const map = new Map<string, Article>();
      const collator = new Intl.Collator(locale.slug);
      const ordered = orderedEntryGroups(content.entries, content.groupOrder, group => text(content.groups[group]), locale.slug)
        .flatMap(([, entries]) => entries.sort((a, b) => a.sort - b.sort || collator.compare(
          plain(entryText(lookup, a, a.name, locale.slug)), plain(entryText(lookup, b, b.name, locale.slug)))));
      for (const entry of ordered) {
        const path = slug(entry.section) + '/' + slug(entry.id);
        const tx = (key: string) => entryText(lookup, entry, key, locale.slug);
        // Native layouts add the decorative bullet after sorting the localized text.
        const factSortText = (key: string) => tx(key).replace(/^\[ICON_BULLET\]\s*/i, '');
        const compareFacts = (a: string, b: string) => collator.compare(factSortText(a), factSortText(b));
        const facts: Article['facts'] = (entry.nativeSidebar ?? []).map(box => ({ title: text(box.title), rows: sidebarItems(box, entry.layout, ruleset, expressions, compareFacts).map(item => ({
          kind: item.kind === 'separator' ? 'separator' : item.kind === 'header' ? 'header' : item.kind === 'icons' ? 'icons' : 'text',
          text: item.text ? tx(item.text) : item.icon?.tooltip ? tx(item.icon.tooltip) : '', value: item.value === undefined ? undefined : typeof item.value === 'string' ? tx(item.value) : String(item.value),
          target: (() => { const key = item.target ?? item.icon?.target; return key && profile.entries.has(key) ? slug(key) : undefined; })(),
          images: item.kind === 'icons' ? [] : (item.icon ? [item.icon] : []).map(icon => factIcon(icon.icon)).filter((icon): icon is Image => !!icon),
          links: item.kind === 'icons' ? item.icons?.map(icon => {
            const target = icon.target ? profile.entries.get(icon.target) : undefined;
            const name = target ? tx(target.name) : icon.tooltip ? tx(icon.tooltip) : nice(icon.icon.replace(/^ICON_/, ''));
            const detail = icon.tooltip ? tx(icon.tooltip) : '';
            return { text: name, detail: detail && detail !== name ? detail : undefined, target: target ? slug(target.key) : undefined, image: factIcon(icon.icon) };
          }) : undefined,
        } as Fact)) }));
        if (entry.stats.length) facts.push({ title: text('characteristics'), rows: entry.stats.map(stat => ({ kind: 'text', text: text(stat.label), value: typeof stat.value === 'string' ? tx(stat.value) : String(stat.value) })) });
        for (const group of entry.related) facts.push({ title: text(group.label), rows: group.keys.flatMap(key => { const target = profile.entries.get(key); return target ? [{ kind: 'text', text: tx(target.name), target: slug(key) } as Fact] : []; }) });
        const article: Article = {
          path, identity: entry.layout === 'Simple' || entry.id === 'INTRO' ? entry.key : entry.layout + '/' + entry.id,
          title: tx(entry.name), section: sections.find(section => section.id === slug(entry.section))!.name,
          chapters: entry.chapters.map(chapter => ({
            title: text(chapter.title),
            subtitle: chapter.bodyTitle ? tx(chapter.bodyTitle) : undefined,
            paragraphs: chapter.paragraphs.map(tx),
            history: (chapter.title === 'history' || chapter.title.endsWith('_CHAPTER_HISTORY_TITLE')) || undefined,
          })),
          facts, quotes: (entry.quotes ?? []).map(quote => ({ text: tx(quote.text) })), icons: {}, notices: [],
          portrait: nativeImage(bundle, art.portraits[entry.key]),
        };
        for (const match of JSON.stringify(article).matchAll(/\[(ICON_[\w]+)\]/gi)) { const icon = inlineIcon(match[1]); if (icon) article.icons[match[1].toUpperCase()] = icon; }
        if (map.has(path)) throw new Error(`Duplicate VI path: ${path}`);
        map.set(path, article);
        const section = sections.find(section => section.id === slug(entry.section))!;
        section.items.push({ path, identity: article.identity, name: plain(article.title), group: entry.group ? text(content.groups[entry.group] ?? '') : '', variants: {} }); section.count++;
      }
      catalogs.push({ game: '6', profile: ruleset, locale: locale.slug, full: true, sections }); articles.push(map);
    }
    datasets.push({ game: '6', profile: { ...metadata, locales }, catalogs, articles, sources: datasetSources(bundle, import.meta.url) });
  }
  return datasets;
}
