import assert from 'node:assert/strict';
import { test } from 'node:test';
import { homeHref, parseHomeLocale, type Library, type Page } from '../../src/app/model.ts';
import { articleDisplayTitle, pageDescription, pageTitle, truncateDescription } from '../../src/app/localization.ts';
import { canonicalPathFor, pageMetadata } from '../../src/app/page-metadata.ts';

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
