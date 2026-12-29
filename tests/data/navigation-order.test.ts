import test from 'node:test';
import assert from 'node:assert/strict';
import { loadDatasets } from '../../tools/data/load.ts';
import { adjacentEntryName } from '../../src/app/localization.ts';
import { indexCatalog, searchCatalog } from '../../src/app/search.ts';

test('all catalogs retain native order, standalone introductions and distinct navigation labels', async () => {
  for (const dataset of await loadDatasets()) for (const catalog of dataset.catalogs) {
    const items = catalog.sections.flatMap(section => section.items);
    const edition = [catalog.game, catalog.profile, catalog.locale].join('/');
    assert.equal(new Set(items.map(item => item.displayName ?? item.name)).size, items.length, edition);
    assert.equal(new Set(items.map(item => adjacentEntryName(item, catalog))).size, items.length, edition);
    const concepts = catalog.sections.find(section => section.id === 'concepts')!;
    const paths = concepts.items.map(item => item.path);
    if (dataset.game === '7') {
      assert.deepEqual(paths.slice(0, 5), ['concepts/intro', 'concepts/ages-1', 'concepts/attribute-1', 'concepts/projects', 'concepts/tiles-1']);
      const result = searchCatalog(indexCatalog(catalog), '', 'concepts');
      assert.deepEqual(result.groups.get('')?.map(item => item.path), ['concepts/intro']);
      assert.ok(!result.groups.get(concepts.items[1].group)?.some(item => item.path === 'concepts/intro'));
      assert.equal(catalog.sections.some(section => section.id === 'religion'), dataset.profile.id !== 'modern');
      assert.ok(catalog.sections.every(section => section.items.length > 0));
      if (dataset.profile.id === 'antiquity') {
        const culture = searchCatalog(indexCatalog(catalog), '', 'culture');
        const groups = [...culture.groups.keys()];
        if (catalog.locale === 'en-US') {
          assert.deepEqual(groups.slice(0, 4), ['Civics', 'Achaemenid Persian Civic', 'Aksumite Civics', 'Antiquity Test of Time']);
        } else if (catalog.locale === 'zh-Hans-CN') {
          assert.deepEqual(groups.slice(0, 4), ['市政', '阿克苏姆市政', '阿契美尼德波斯市政', '埃及市政']);
        }
      }
    } else if (dataset.game === '6') {
      if (catalog.locale === 'en-US') {
        assert.equal(items.find(item => item.path === 'concepts/citystates-1')?.displayName, 'Concepts / City-States — Introduction');
        assert.equal(items.find(item => item.path === 'citystates/intro')?.displayName, 'City-States — Introduction');
        assert.equal(items.find(item => item.path === 'units/unit-warrior')?.displayName, undefined);
      }
      assert.equal(paths[0], 'concepts/intro');
      assert.ok(paths.indexOf('concepts/cities-1') < paths.indexOf('concepts/cities-2'));
      assert.ok(paths.indexOf('concepts/cities-2') < paths.indexOf('concepts/cities-3'));
      assert.deepEqual(searchCatalog(indexCatalog(catalog), '', 'concepts').groups.get('')?.map(item => item.path), ['concepts/intro']);
    } else {
      assert.deepEqual(paths.slice(0, 4), ['concepts/intro', 'concepts/concept-cities', 'concepts/concept-founding-cities', 'concepts/concept-where-to-found-cities']);
      assert.deepEqual(catalog.sections[0].items.map(item => item.path), ['home/home']);
      for (const section of catalog.sections) {
        const intro = section.items[0];
        assert.equal(intro.path, section.id === 'home' ? 'home/home' : `${section.id}/intro`);
        assert.equal(intro.group, '');
        const article = dataset.articles[dataset.catalogs.indexOf(catalog)].get(intro.path)!;
        assert.ok(article.chapters.length > 0, 'V introductions retain the native explanatory text');
        const headings = article.chapters.map(chapter => chapter.title).filter(Boolean);
        assert.equal(headings.length, section.id === 'terrain' ? 2 : 0, 'V home pages keep headings for distinct topics');
        assert.equal(article.quotes.length, 1, 'V introductions render the native opening as a quote');
        assert.ok(article.quotes[0].text.trim());
        assert.doesNotMatch(JSON.stringify([article.chapters, article.quotes]), /TXT_KEY_/);
      }
      assert.deepEqual(searchCatalog(indexCatalog(catalog), '', 'home').items.map(item => item.path), catalog.sections.map(section => section.items[0].path));
      assert.equal(new Set(indexCatalog(catalog).items.map(item => item.path)).size, dataset.profile.articles);
      const groups = searchCatalog(indexCatalog(catalog), '', 'concepts').groups;
      assert.equal(groups.size, 1 + { base: 21, 'gods-and-kings': 23, 'brave-new-world': 25 }[dataset.profile.id]!);
      assert.ok(concepts.items.slice(1).every(item => item.group && !/TXT_KEY_|ICON_/.test(item.group)), 'V concept headings are localized');
      const technologies = catalog.sections.find(section => section.id === 'technologies')!;
      assert.equal(new Set(technologies.items.map(item => item.group)).size, dataset.profile.id === 'base' ? 8 : 9);
      if (catalog.locale === 'en-US') {
        assert.equal(concepts.items[1].group, 'Cities');
        assert.equal(technologies.items[1].group, 'Ancient Era');
        assert.deepEqual([...new Set(catalog.sections.find(section => section.id === 'resources')!.items.map(item => item.group))], ['', 'Bonus Resources', 'Strategic Resources', 'Luxury Resources']);
      }
    }
  }
});
