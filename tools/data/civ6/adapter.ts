import { join } from 'node:path';
import type { GameData } from '../../../src/lib/game-data.ts';
import { slug, plain, type Article, type Catalog, type Image, type Fact } from '../../../src/app/model.ts';
import { read, readArtwork, nativeImage, datasetSources, type Dataset } from '../runtime.ts';
import { loadProfiles, type Ruleset } from '../../../src/lib/profiles.ts';
import { makeLocalizer, entryText, readableKey } from '../../../src/lib/civ-format.ts';
import { nativeFactText, type NativeFactExpression } from '../../../src/lib/native-fact-text.ts';
import { articleText } from '../site-locales.ts';
import { orderedEntryGroups } from '../../../src/lib/entry-groups.ts';
import type { TranslationData } from '../../../src/lib/content-types.ts';
const nice = (text: string) => readableKey(text.replace(/^(?:TXT_KEY_|LOC_)/, ''));
const rulesetNames: Record<Ruleset, string> = {
  standard: 'LOC_RULESET_NAME',
  'rise-and-fall': 'LOC_PEDIA_CONCEPTS_PAGEGROUP_EXPANSION_NAME',
  'gathering-storm': 'LOC_PEDIA_CONCEPTS_PAGEGROUP_EXPANSION2_NAME',
};
const expansionNames = { 'rise-and-fall': 'LOC_EXPANSION1_NAME', 'gathering-storm': 'LOC_EXPANSION2_NAME' } as const;

export function loadCiv6Datasets(bundle: GameData): Dataset[] {
  const datasets: Dataset[] = [];
  for (const profile of loadProfiles(bundle)) {
    const { directory, content, ruleset } = profile;
    const metadata = bundle.manifest.profiles.find(profile => profile.id === ruleset)!;
    const art = readArtwork(bundle, ruleset);
    const sprite = (key: string | undefined): Image | undefined => {
      if (!key) return;
      const font = 'ICON_FONT_' + key.toUpperCase().replace(/^ICON_/, '');
      const cell = art.icons[art.icons[font] ? font : key.toUpperCase()]?.small;
      return nativeImage(bundle, cell);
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
        const facts: Article['facts'] = (entry.nativeSidebar ?? []).map(box => ({ title: text(box.title), rows: box.items ? box.items.map(item => ({
          kind: item.kind === 'separator' ? 'separator' : item.kind === 'header' ? 'header' : item.kind === 'icons' ? 'icons' : 'text',
          text: item.text ? tx(item.text) : item.icon?.tooltip ? tx(item.icon.tooltip) : '', value: item.value === undefined ? undefined : typeof item.value === 'string' ? tx(item.value) : String(item.value),
          target: (() => { const key = item.target ?? item.icon?.target; return key && profile.entries.has(key) ? slug(key) : undefined; })(),
          images: item.kind === 'icons' ? [] : (item.icon ? [item.icon] : []).map(icon => sprite(icon.icon)).filter((icon): icon is Image => !!icon),
          links: item.kind === 'icons' ? item.icons?.map(icon => {
            const target = icon.target ? profile.entries.get(icon.target) : undefined;
            const name = target ? tx(target.name) : icon.tooltip ? tx(icon.tooltip) : nice(icon.icon.replace(/^ICON_/, ''));
            const detail = icon.tooltip ? tx(icon.tooltip) : '';
            return { text: name, detail: detail && detail !== name ? detail : undefined, target: target ? slug(target.key) : undefined, image: sprite(icon.icon) };
          }) : undefined,
        } as Fact)) : box.sections.flatMap(group => [
          ...(group.title ? [{ kind: 'header', text: text(group.title) } as Fact] : []),
          ...(group.keys ?? []).flatMap(key => { const related = profile.entries.get(key); return related ? [{ kind: 'text', text: tx(related.name), target: slug(key) } as Fact] : []; }),
          ...(group.paragraphs ?? []).map(key => ({ kind: 'text', text: tx(key) } as Fact)),
          ...(group.stats ?? []).map(stat => ({ kind: 'text', text: text(stat.label), value: typeof stat.value === 'string' ? tx(stat.value) : String(stat.value) } as Fact)),
          ...(group.icons ?? []).map(icon => ({ kind: 'text', text: text(icon.label), images: [sprite(icon.icon)].filter((x): x is Image => !!x) } as Fact)),
        ]) }));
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
        for (const match of JSON.stringify(article).matchAll(/\[(ICON_[\w]+)\]/gi)) { const icon = sprite(match[1]); if (icon) article.icons[match[1].toUpperCase()] = icon; }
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
