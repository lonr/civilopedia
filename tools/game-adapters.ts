import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { loadProfiles } from '../src/lib/profiles.ts';
import { validateProfile } from './validate-profile.ts';
import { validateCiv7Bundle } from './validate-civ7-bundle.ts';
import { assertInlineIcons } from './inline-icons.ts';
import { makeLocalizer, entryText, readableKey } from '../src/lib/civ-format.ts';
import { nativeFactText, type NativeFactExpression } from '../src/lib/native-fact-text.ts';
import { civ5Localizer, type Civ5Expression } from './civ5-text.ts';
import { ui } from '../src/lib/ui-text.ts';
import { slug, plain, variantPath, type Article, type Catalog, type Game, type Profile, type Image, type Fact } from '../src/app/model.ts';
import type { TranslationData } from '../src/lib/content-types.ts';

const read = <T = any>(path: string): T => JSON.parse(readFileSync(path, 'utf8'));
const nice = (text: string) => readableKey(text.replace(/^(?:TXT_KEY_|LOC_)/, ''));
export type Dataset = { game: Game; profile: Profile; catalogs: Catalog[]; articles: Map<string, Article>[]; sources: string[] };
export type Media = { url: string; source: string; bytes: number; sha256: string };
export const media = new Map<string, Media>();
const imageCache = new Map<string, Image>();
function image(path: string, game: Game): Image {
  const source = resolve(path);
  if (imageCache.has(source)) return imageCache.get(source)!;
  const bytes = readFileSync(source), sha256 = createHash('sha256').update(bytes).digest('hex');
  const url = `/media/${game}/${sha256.slice(0, 12)}-${path.split('/').at(-1)}`;
  media.set(url, { url, source, bytes: bytes.length, sha256 });
  const result = { src: url }; imageCache.set(source, result); return result;
}
function localeName(id: string) { return new Intl.DisplayNames([id], { type: 'language' }).of(id) ?? id; }
export async function loadDatasets(target: 'all' | Game = 'all'): Promise<Dataset[]> {
  const datasets: Dataset[] = [];
  for (const profile of target === 'all' || target === '6' ? loadProfiles() : []) {
    validateProfile(profile);
    const { directory, content, ruleset } = profile;
    const art = read(join(directory, 'ui-art.json'));
    const sprite = (key: string | undefined, large = false): Image | undefined => {
      if (!key) return;
      const font = 'ICON_FONT_' + key.toUpperCase().replace(/^ICON_/, '');
      const cell = art.icons[large ? key : art.icons[font] ? font : key.toUpperCase()]?.[large ? 'large' : 'small'];
      if (!cell) return;
      const name = cell.src.split('/').at(-1);
      const file = existsSync(join(directory, 'artwork', name)) ? join(directory, 'artwork', name) : join('public/images/game', name);
      return { ...cell, src: image(file, '6').src };
    };
    const english = read<TranslationData>(join(directory, 'translations/en_US.json'));
    const expressions = read<Record<string, NativeFactExpression>>(join(directory, 'native-fact-expressions.json'));
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    for (const locale of content.locales) {
      const rows = read<TranslationData>(join(directory, 'translations', locale.id + '.json'));
      const localize = makeLocalizer(rows.entries, english.entries, locale.slug);
      const lookup = (source: string) => expressions[source] ? nativeFactText(expressions[source], rows.entries, english.entries, locale.slug) : localize(source);
      const text = (key: string) => key.startsWith('LOC_') || key.includes('{LOC_') ? lookup(key) : ui(locale.id, key);
      const sections = content.sections.map(section => ({ id: slug(section.id), name: text(section.name), icon: sprite('ICON_CIVILOPEDIA_' + section.id), count: 0, items: [] as Catalog['sections'][number]['items'] }));
      const map = new Map<string, Article>();
      for (const entry of content.entries) {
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
        if (entry.stats.length) facts.push({ title: ui(locale.id, 'characteristics'), rows: entry.stats.map(stat => ({ kind: 'text', text: text(stat.label), value: typeof stat.value === 'string' ? tx(stat.value) : String(stat.value) })) });
        for (const group of entry.related) facts.push({ title: text(group.label), rows: group.keys.flatMap(key => { const target = profile.entries.get(key); return target ? [{ kind: 'text', text: tx(target.name), target: slug(key) } as Fact] : []; }) });
        const article: Article = {
          path, identity: entry.layout === 'Simple' || entry.id === 'INTRO' ? entry.key : entry.layout + '/' + entry.id,
          title: tx(entry.name), section: sections.find(section => section.id === slug(entry.section))!.name,
          chapters: entry.chapters.map(chapter => ({ title: text(chapter.title), subtitle: chapter.bodyTitle ? tx(chapter.bodyTitle) : undefined, paragraphs: chapter.paragraphs.map(tx) })),
          facts, quotes: (entry.quotes ?? []).map(quote => ({ text: tx(quote.text) })), icons: {}, notices: [],
          portrait: entry.hidePortrait ? undefined : entry.portrait ? image(join(directory !== 'data' && existsSync(join(directory, 'artwork', entry.portrait.split('/').at(-1)!)) ? directory + '/artwork' : 'public/images/game', entry.portrait.split('/').at(-1)!), '6') : sprite(art.entries[entry.key], true),
        };
        for (const match of JSON.stringify(article).matchAll(/\[(ICON_[\w]+)\]/gi)) { const icon = sprite(match[1]); if (icon) article.icons[match[1].toUpperCase()] = icon; }
        if (map.has(path)) throw new Error(`Duplicate VI path: ${path}`);
        map.set(path, article);
        const section = sections.find(section => section.id === slug(entry.section))!;
        section.items.push({ path, identity: article.identity, name: plain(article.title), group: entry.group ? text(content.groups[entry.group] ?? '') : '', variants: {} }); section.count++;
      }
      for (const section of sections) section.items.sort((a, b) => a.name.localeCompare(b.name, locale.slug));
      catalogs.push({ game: '6', profile: ruleset, locale: locale.slug, full: true, sections }); articles.push(map);
    }
    datasets.push({ game: '6', profile: { id: ruleset, name: { standard: 'Standard', 'rise-and-fall': 'Rise and Fall', 'gathering-storm': 'Gathering Storm' }[ruleset], articles: content.entries.length, locales: content.locales.map(locale => ({ id: locale.slug, name: locale.name })), status: 'verified' }, catalogs, articles, sources: [join(directory, 'content.json'), join(directory, 'ui-art.json'), ...content.locales.map(locale => join(directory, 'translations', locale.id + '.json')), join(directory, 'native-fact-expressions.json')] });
  }
  if ((target === 'all' || target === '7') && existsSync('data/civ7-preview/manifest.json')) {
    validateCiv7Bundle('data/civ7-preview'); process.env.CIV7_PREVIEW = '1';
    const { civ7Profiles, civ7Localizer, civ7Path } = await import('../src/lib/civ7.ts');
    const { civ7ArticleView, civ7BrowseView } = await import('../src/lib/civ7-view.ts');
    const chapterArtworkFile = 'data/civ7-chapter-icons.json';
    const chapterArtwork = read(chapterArtworkFile);
    const chapterFile = join('public', chapterArtwork.image.path.replace(/^\//, ''));
    const chapterBytes = readFileSync(chapterFile);
    if (chapterBytes.length !== chapterArtwork.image.bytes || createHash('sha256').update(chapterBytes).digest('hex') !== chapterArtwork.image.sha256) throw new Error('Invalid VII chapter sprite checksum');
    const chapterIcon = (section: { id: string; icon: string }): Image => {
      const mapping = chapterArtwork.sections[slug(section.id)];
      if (!mapping || mapping.icon !== section.icon) throw new Error(`Missing native VII chapter icon: ${section.id}`);
      const { cell, x, y, width, height } = mapping;
      return { ...image(chapterFile, '7'), cell, x, y, width, height };
    };
    const inlineArtworkFile = 'data/civ7-inline-icons.json';
    const inlineArtwork = read(inlineArtworkFile);
    const inlineFile = join('public', inlineArtwork.image.path.replace(/^\//, ''));
    const inlineBytes = readFileSync(inlineFile);
    if (inlineBytes.length !== inlineArtwork.image.bytes || createHash('sha256').update(inlineBytes).digest('hex') !== inlineArtwork.image.sha256) throw new Error('Invalid VII inline sprite checksum');
    const inlineIcon = (key: string): Image | undefined => {
      const mapping = inlineArtwork.icons[key.toUpperCase()];
      if (!mapping) return;
      const { cell, x, y, width, height } = mapping;
      return { ...image(inlineFile, '7'), cell, x, y, width, height };
    };
    for (const profile of civ7Profiles) {
      const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
      for (const locale of profile.locales) {
        const t = civ7Localizer(profile, locale);
        const sections = civ7BrowseView(profile, t, locale.slug).map(section => ({ id: slug(section.id), name: section.name, icon: chapterIcon(profile.sections.find(native => native.id === section.id)!), count: section.groups.reduce((n, group) => n + group.items.length, 0), items: section.groups.flatMap(group => group.items.map(item => ({ path: item.path, name: plain(item.name), identity: item.path, group: group.name, variants: {} }))) }));
        const map = new Map<string, Article>();
        for (const entry of profile.pages) {
          const view = civ7ArticleView(profile, entry, t, locale.slug), path = civ7Path(entry);
          const article: Article = { path, identity: path, title: view.title, section: view.section, chapters: view.chapters,
            facts: view.sidebar.map(box => ({ title: box.title, rows: box.rows.map(row => ({ kind: 'text', text: row.label + (row.icon ? ' · ' + nice(row.icon.replace(/^YIELD_/, '')) : ''), value: row.value, images: row.icon ? [inlineIcon(row.icon)].filter((icon): icon is Image => !!icon) : undefined })) })),
            portrait: view.portrait ? image(join('data/civ7-preview/portraits', view.portrait), '7') : undefined,
            quotes: view.quote ? [view.quote] : [], icons: {}, notices: [],
          };
          for (const match of JSON.stringify(article).matchAll(/\[(icon:([\w]+)|ICON_([\w]+))\]/gi)) {
            const icon = inlineIcon(match[2] ?? match[3]);
            if (icon) article.icons[match[1].toUpperCase()] = icon;
          }
          map.set(path, article);
        }
        catalogs.push({ game: '7', profile: profile.age, locale: locale.slug, full: true, sections }); articles.push(map);
      }
      datasets.push({ game: '7', profile: { id: profile.age, name: nice(profile.age), articles: profile.pages.length, locales: profile.locales.map(locale => ({ id: locale.slug, name: locale.name })), status: 'verified' }, catalogs, articles, sources: ['data/civ7-preview/manifest.json', chapterArtworkFile, inlineArtworkFile] });
    }
  }
  for (const id of target === 'all' || target === '5' ? ['base', 'gods-and-kings', 'brave-new-world'] : []) {
    const directory = join('data/civ5', id);
    if (!existsSync(join(directory, 'manifest.json'))) continue;
    const manifest = read(join(directory, 'manifest.json'));
    for (const file of manifest.files) {
      if (!/^(?:inventory\.json|localization-report\.json|locales\/[\w]+\.json)$/.test(file.path)) throw new Error('Invalid V bundle path');
      const bytes = readFileSync(join(directory, file.path));
      if (bytes.length !== file.bytes || createHash('sha256').update(bytes).digest('hex') !== file.sha256) throw new Error('Invalid V bundle checksum');
    }
    const inventory = read(join(directory, 'inventory.json'));
    const artworkFile = 'data/civ5/artwork-report.json';
    const artwork = existsSync(artworkFile) ? read(artworkFile) : {};
    const chapterArtworkFile = 'data/civ5-chapter-icons.json';
    const chapterArtwork = read(chapterArtworkFile);
    const chapterFile = join('public', chapterArtwork.image.path.replace(/^\//, ''));
    const chapterBytes = readFileSync(chapterFile);
    if (chapterBytes.length !== chapterArtwork.image.bytes || createHash('sha256').update(chapterBytes).digest('hex') !== chapterArtwork.image.sha256) throw new Error('Invalid V chapter sprite checksum');
    const chapterIcon = (section: string): Image => {
      const { cell, x, y, width, height } = chapterArtwork.sections[section];
      return { ...image(chapterFile, '5'), cell, x, y, width, height };
    };
    const checkedArtwork = new Map<string, { bytes: number; sha256: string }>();
    const portraitFor = (key: string): Image | undefined => {
      const portrait = artwork[id + '/' + key];
        if (portrait) {
          const record = portrait.sprite?.image ?? portrait.image;
          const file = join('data/civ5/portraits', record.path);
          if (!checkedArtwork.has(file)) {
            const bytes = readFileSync(file);
            checkedArtwork.set(file, { bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') });
          }
          const checked = checkedArtwork.get(file)!;
          if (checked.bytes !== record.bytes || checked.sha256 !== record.sha256) throw new Error('Invalid V portrait checksum');
          return { ...image(file, '5'), ...(portrait.sprite ? { cell: portrait.sprite.cell, x: portrait.sprite.x, y: portrait.sprite.y, width: portrait.sprite.width, height: portrait.sprite.height } : {}) };
        }
    };
    const referencePaths = new Map<string, string>(inventory.pages.map((page: any) => [page.key, slug(page.section) + '/' + slug(page.id)]));
    const localeIds = readdirSync(join(directory, 'locales')).filter(file => file.endsWith('.json')).map(file => file.slice(0, -5));
    const english = read(join(directory, 'locales/en_US.json'));
    const catalogs: Catalog[] = [], articles: Map<string, Article>[] = [];
    for (const localeId of localeIds) {
      const locale = localeId.replaceAll('_', '-'), translations = read(join(directory, 'locales', localeId + '.json'));
      const sections: Catalog['sections'] = Object.keys(inventory.sections).map(section => ({ id: section, name: nice(section), icon: chapterIcon(section), count: 0, items: [] }));
      const map = new Map<string, Article>();
      for (const entry of inventory.pages) {
        const { t, missing, fallback } = civ5Localizer(translations, english, locale, entry.nativeExpressions ?? {});
        const path = slug(entry.section) + '/' + slug(entry.id);
        const title = t(entry.name);
        if (!Array.isArray(entry.chapters)) throw new Error('V bundle lacks native prose; re-export with tools/civ5-pilot.py');
        const chapters = entry.chapters.map((chapter: { title: string; paragraphs: Civ5Expression[] }) => ({ title: t(chapter.title), paragraphs: chapter.paragraphs.map(key => t(key)) }));
        if (!Array.isArray(entry.nativeSidebar)) throw new Error('V bundle lacks native sidebars; re-export with tools/civ5-pilot.py');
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
    datasets.push({ game: '5', profile: { id, name: id === 'base' ? 'Base' : id === 'gods-and-kings' ? 'Gods & Kings' : 'Brave New World', articles: inventory.pageCount, locales: localeIds.map(id => ({ id: id.replaceAll('_', '-'), name: localeName(id.replaceAll('_', '-')) })), status: 'pilot' }, catalogs, articles, sources: [join(directory, 'manifest.json'), chapterArtworkFile, ...(existsSync(artworkFile) ? [artworkFile] : [])] });
  }
  if (target !== 'all' && !datasets.some(dataset => dataset.game === target)) throw new Error(`No normalized inputs installed for Civilization ${target}`);
  for (const dataset of datasets) for (const [index, articles] of dataset.articles.entries()) {
    for (const article of articles.values()) assertInlineIcons(article, `${dataset.game}/${dataset.profile.id}/${dataset.catalogs[index].locale}/${article.path}`);
  }
  // Availability links refer to distinct resolved variants; no content deduplication.
  for (const dataset of datasets) for (const catalog of dataset.catalogs) for (const section of catalog.sections) for (const item of section.items) {
    for (const target of datasets.filter(other => other.game === dataset.game)) {
      const index = target.profile.locales.findIndex(locale => locale.id === catalog.locale);
      if (index < 0) continue;
      const match = variantPath(target.articles[index], item);
      if (match) item.variants[target.profile.id] = match;
    }
  }
  return datasets;
}
