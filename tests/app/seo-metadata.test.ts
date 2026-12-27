import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeHref, href, parseHomeLocale, type Library, type Page } from '../../src/app/model.ts';
import { articleDisplayTitle, pageDescription, pageTitle, truncateDescription } from '../../src/app/localization.ts';
import { canonicalPathFor, pageMetadata } from '../../src/app/page-metadata.ts';
import { loadDatasets } from '../../tools/data/load.ts';

const library: Library = {
  version: 'abcdef0123456789',
  site: 'https://civilopedia.app',
  noindex: false,
  downloads: {},
  games: [
    {
      id: '6',
      name: 'Civilization VI',
      profiles: [
        {
          id: 'gathering-storm',
          name: 'Gathering Storm',
          articles: 1,
          firstArticle: 'concepts/intro',
          locales: [{ id: 'en-US', name: 'English', shortProfileName: 'Gathering Storm' }, { id: 'fr-FR', name: 'Français', shortProfileName: 'Gathering Storm' }],
          status: 'verified',
        },
        {
          id: 'rise-and-fall',
          name: 'Rise and Fall',
          articles: 1,
          firstArticle: 'concepts/intro',
          locales: [{ id: 'en-US', name: 'English', shortProfileName: 'Rise and Fall' }, { id: 'fr-FR', name: 'Français', shortProfileName: 'Rise and Fall' }],
          status: 'verified',
        },
        {
          id: 'standard',
          name: 'Standard',
          articles: 1,
          firstArticle: 'concepts/intro',
          locales: [{ id: 'en-US', name: 'English', shortProfileName: 'Standard Rules' }, { id: 'fr-FR', name: 'Français', shortProfileName: 'Règles classiques' }],
          status: 'verified',
        },
      ],
    },
  ],
};

test('localized home paths round-trip and exclude en-US', () => {
  const locales = new Set(['en-US', 'fr-FR', 'zh-Hans-CN']);
  assert.equal(homeHref('en-US'), '/');
  assert.equal(homeHref('fr-FR'), '/fr-FR/');
  assert.equal(parseHomeLocale('/', locales), 'en-US');
  assert.equal(parseHomeLocale('/fr-FR/', locales), 'fr-FR');
  assert.equal(parseHomeLocale('/en-US/', locales), undefined);
  assert.equal(parseHomeLocale('/unknown/', locales), undefined);
});

test('truncateDescription breaks cleanly on word boundaries', () => {
  const text = 'Aztec unique Ancient era unit that replaces the Warrior. Has a chance to capture other military units by turning them into Builders when defeated in combat across tiles.';
  const result = truncateDescription(text, 160);
  assert.ok(result.length <= 160);
  assert.equal(result, 'Aztec unique Ancient era unit that replaces the Warrior. Has a chance to capture other military units by turning them into Builders when defeated in combat…');
});

test('titles, descriptions, canonicals, x-default, and JSON-LD differentiate games and deduplicate identical variants', () => {
  const primaryPage: Page = {
    route: { game: '6', profile: 'gathering-storm', locale: 'en-US', section: 'units', id: 'unit-warrior' },
    library,
    catalog: { game: '6', profile: 'gathering-storm', locale: 'en-US', full: false, sections: [{ id: 'units', name: 'Units', count: 145, items: [] }] },
    article: {
      path: 'units/unit-warrior', identity: 'Units/WARRIOR', title: 'Warrior', section: 'Units',
      chapters: [{ title: 'Description', paragraphs: ['Ancient era melee unit.'] }],
      facts: [{ title: 'Stats', rows: [{ kind: 'text', text: 'Melee Strength', value: '20' }] }],
      quotes: [], icons: {}, notices: [],
    },
    status: 200,
  };
  const primaryMeta = pageMetadata(primaryPage);
  assert.equal(primaryMeta.title, 'Warrior · Civilization VI (Gathering Storm) · Civilopedia');
  assert.ok(primaryMeta.description.includes('Melee Strength: 20'));
  assert.equal(primaryMeta.canonical, 'https://civilopedia.app/civilization/6/gathering-storm/en-US/units/unit-warrior/');
  assert.ok(primaryMeta.alternates.some(a => a.locale === 'x-default' && a.url === primaryMeta.canonical));
  assert.ok(primaryMeta.jsonLd?.includes('BreadcrumbList') && primaryMeta.jsonLd?.includes('"Article"'));

  const duplicatePage: Page = {
    ...primaryPage,
    route: { game: '6', profile: 'standard', locale: 'en-US', section: 'units', id: 'unit-warrior' },
    article: { ...primaryPage.article!, canonical: true },
  };
  assert.equal(pageTitle(duplicatePage), 'Warrior · Civilization VI (Standard Rules) · Civilopedia');
  assert.equal(canonicalPathFor(duplicatePage), '/civilization/6/gathering-storm/en-US/units/unit-warrior/');
  const duplicateMeta = pageMetadata(duplicatePage);
  assert.equal(duplicateMeta.canonical, 'https://civilopedia.app/civilization/6/gathering-storm/en-US/units/unit-warrior/');
  assert.deepEqual(duplicateMeta.alternates, []);

  const homePage: Page = { route: null, homeLocale: 'fr-FR', library, catalog: null, article: null, status: 200 };
  const homeMeta = pageMetadata(homePage);
  assert.equal(homeMeta.canonical, 'https://civilopedia.app/fr-FR/');
  assert.ok(homeMeta.alternates.some(a => a.locale === 'x-default' && a.url === 'https://civilopedia.app/'));
  assert.ok(homeMeta.jsonLd?.includes('"WebSite"'));

  const chapterPage: Page = {
    route: { game: '6', profile: 'gathering-storm', locale: 'en-US', section: 'units', id: '' },
    library,
    catalog: primaryPage.catalog,
    article: null,
    status: 200,
  };
  assert.equal(pageTitle(chapterPage), 'Units · Articles · Civilization VI (Gathering Storm) · Civilopedia');
  assert.ok(pageDescription(chapterPage).includes('145 articles'));

  const introPage: Page = {
    ...primaryPage,
    route: { game: '6', profile: 'gathering-storm', locale: 'en-US', section: 'units', id: 'units-intro' },
    article: { ...primaryPage.article!, path: 'units/units-intro', title: 'Introduction', section: 'Units' },
  };
  assert.equal(articleDisplayTitle(primaryPage), 'Warrior');
  assert.equal(articleDisplayTitle(introPage), 'Units — Introduction');
});

test('non-primary canonical targets and filtered alternateLocales keep canonicals and hreflang consistent', () => {
  const baseArticle = {
    path: 'units/unit-warrior', identity: 'Units/WARRIOR', title: 'Warrior', section: 'Units',
    chapters: [{ title: 'Description', paragraphs: ['Ancient era melee unit.'] }],
    facts: [], quotes: [], icons: {}, notices: [],
  };
  const secondaryDuplicate: Page = {
    route: { game: '6', profile: 'standard', locale: 'en-US', section: 'units', id: 'unit-warrior' },
    library,
    catalog: { game: '6', profile: 'standard', locale: 'en-US', full: false, sections: [{ id: 'units', name: 'Units', count: 1, items: [] }] },
    article: { ...baseArticle, canonical: { profile: 'rise-and-fall' } },
    status: 200,
  };
  assert.equal(canonicalPathFor(secondaryDuplicate), '/civilization/6/rise-and-fall/en-US/units/unit-warrior/');
  assert.deepEqual(pageMetadata(secondaryDuplicate).alternates, []);

  const renamedSecondaryDuplicate: Page = {
    ...secondaryDuplicate,
    article: { ...baseArticle, canonical: { profile: 'rise-and-fall', path: 'units/unit-clubman' } },
  };
  assert.equal(canonicalPathFor(renamedSecondaryDuplicate), '/civilization/6/rise-and-fall/en-US/units/unit-clubman/');

  const secondaryChapterDuplicate: Page = {
    ...secondaryDuplicate,
    route: { game: '6', profile: 'standard', locale: 'en-US', section: 'units', id: '' },
    catalog: { game: '6', profile: 'standard', locale: 'en-US', full: false, sections: [{ id: 'units', name: 'Units', canonical: 'rise-and-fall', count: 1, items: [] }] },
    article: null,
  };
  assert.equal(canonicalPathFor(secondaryChapterDuplicate), '/civilization/6/rise-and-fall/en-US/units/');
  assert.deepEqual(pageMetadata(secondaryChapterDuplicate).alternates, []);

  const partialLocaleSelf: Page = {
    ...secondaryDuplicate,
    route: { game: '6', profile: 'rise-and-fall', locale: 'fr-FR', section: 'units', id: 'unit-warrior' },
    article: { ...baseArticle, alternateLocales: ['fr-FR'] },
  };
  assert.deepEqual(pageMetadata(partialLocaleSelf).alternates, [
    { locale: 'fr-FR', url: 'https://civilopedia.app/civilization/6/rise-and-fall/fr-FR/units/unit-warrior/' },
  ]);
});

test('dataset canonicalization normalizes whitespace and sprites, deduplicates non-primary profiles, and keeps hreflang reciprocal', async () => {
  const datasets = await loadDatasets('all');
  const articleAt = (game: string, profile: string, locale: string, path: string) => {
    const dataset = datasets.find(row => row.game === game && row.profile.id === profile)!;
    const index = dataset.profile.locales.findIndex(item => item.id === locale);
    return dataset.articles[index].get(path)!;
  };

  // Civ V sprite-sheet coordinate/hash differences no longer block primary canonicalization.
  assert.equal(articleAt('5', 'gods-and-kings', 'en-US', 'technologies/tech-agriculture').canonical, true);
  // Civ VII trailing-space differences no longer block primary canonicalization.
  assert.equal(articleAt('7', 'exploration', 'en-US', 'ages/ages-1').canonical, true);
  // Civ VII identical non-primary Age articles canonicalize to Exploration rather than staying duplicated.
  assert.deepEqual(articleAt('7', 'modern', 'en-US', 'buildings/building-academy').canonical, { profile: 'exploration' });
  assert.deepEqual(articleAt('7', 'modern', 'en-US', 'wonders/wonder-angkor-wat').canonical, { profile: 'exploration' });
  // Genuine inline icon differences are preserved as self-canonical.
  assert.equal(articleAt('7', 'exploration', 'en-US', 'map/resource-clay').canonical, undefined);

  // Every canonical target is self-canonical (no chains) and every hreflang cluster is canonical and reciprocal.
  const testLibrary: Library = {
    version: '0000000000000000',
    site: 'https://civilopedia.app',
    noindex: false,
    downloads: {},
    games: (['7', '6', '5'] as const).map(id => {
      const profiles = datasets.filter(row => row.game === id).map(row => row.profile);
      if (id !== '7') profiles.reverse();
      return { id, name: `Civilization ${id}`, profiles };
    }),
  };
  const selfCanonical = new Set<string>();
  const nonSelfCanonical = new Map<string, string>();
  const alternatesByPath = new Map<string, Set<string>>();
  for (const dataset of datasets) {
    for (const [index, catalog] of dataset.catalogs.entries()) {
      for (const section of catalog.sections) {
        const route = { game: dataset.game, profile: dataset.profile.id, locale: catalog.locale, section: section.id, id: '' };
        const path = href(route);
        const meta = pageMetadata({ route, library: testLibrary, catalog, article: null, status: 200 });
        const canonicalPath = new URL(meta.canonical!).pathname;
        if (canonicalPath === path) selfCanonical.add(path);
        else nonSelfCanonical.set(path, canonicalPath);
        if (meta.alternates.length) alternatesByPath.set(path, new Set(meta.alternates.map(alt => new URL(alt.url).pathname)));
      }
      for (const article of dataset.articles[index].values()) {
        const [section, id] = article.path.split('/');
        const route = { game: dataset.game, profile: dataset.profile.id, locale: catalog.locale, section, id };
        const path = href(route);
        const meta = pageMetadata({ route, library: testLibrary, catalog, article, status: 200 });
        const canonicalPath = new URL(meta.canonical!).pathname;
        if (canonicalPath === path) selfCanonical.add(path);
        else nonSelfCanonical.set(path, canonicalPath);
        if (meta.alternates.length) alternatesByPath.set(path, new Set(meta.alternates.map(alt => new URL(alt.url).pathname)));
      }
    }
  }
  for (const [source, target] of nonSelfCanonical) {
    assert.ok(selfCanonical.has(target), `Canonical chain: ${source} -> ${target}`);
  }
  for (const [source, targets] of alternatesByPath) {
    assert.ok(selfCanonical.has(source), `Non-canonical page emits hreflang: ${source}`);
    for (const target of targets) {
      assert.ok(selfCanonical.has(target), `Hreflang targets non-canonical page: ${source} -> ${target}`);
      assert.ok(alternatesByPath.get(target)?.has(source), `Non-reciprocal hreflang: ${source} -> ${target}`);
    }
  }
});
