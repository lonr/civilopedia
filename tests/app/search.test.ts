import assert from 'node:assert/strict';
import { test } from 'node:test';
import { indexCatalog, searchCatalog, searchGroups } from '../../src/app/search.ts';
import type { Catalog } from '../../src/app/model.ts';

const catalog: Catalog = {
  game: '6', profile: 'standard', locale: 'en-US', full: true,
  sections: [
    { id: 'units', name: 'Units', count: 4, items: ['Heavy Warrior', 'Warrior Monk', 'Warrior', 'Settler'].map((name, i) => ({ path: `units/${i}`, identity: `${i}`, name, group: 'Land', variants: {} })) },
    { id: 'concepts', name: 'Concepts', count: 1, items: [{ path: 'concepts/war', identity: 'war', name: 'Warrior', group: '', variants: {} }] },
  ],
};

test('search ranks exact, prefix and substring matches across chapters in stable catalog order', () => {
  const index = indexCatalog(catalog);
  const results = searchCatalog(index, ' ＷＡＲＲＩＯＲ ', 'units');
  assert.deepEqual(results.items.map(item => item.path), ['units/2', 'concepts/war', 'units/1', 'units/0']);
  assert.deepEqual([...results.groups.keys()], ['Land', 'Concepts']);
  assert.deepEqual(results.groups.get('Land')!.map(item => item.path), ['units/2', 'units/1', 'units/0']);
  assert.equal(results.items[0], index.items[2], 'Queries reuse indexed rows');
  assert.equal(searchCatalog(index, 'war', '').items.find(item => item.path === 'units/2'), results.items[0]);
});

test('empty searches restore chapter order; no matches and missing catalogs are empty', () => {
  const index = indexCatalog(catalog);
  assert.deepEqual(searchCatalog(index, '  ', 'units').items.map(item => item.path), catalog.sections[0].items.map(item => item.path));
  assert.equal(searchCatalog(index, '', '').items.length, 5);
  assert.equal(searchCatalog(index, 'missing', '').groups.size, 0);
  assert.equal(searchCatalog(indexCatalog(null), '', '').items.length, 0);
});

test('search batches extend the visible groups in place without limiting chapter browsing or the total', () => {
  const index = indexCatalog(catalog);
  const results = searchCatalog(index, 'warrior', '');
  const paths = (limit: number) => [...searchGroups(results, limit).values()].flat().map(item => item.path);
  assert.deepEqual(paths(2), ['units/2', 'units/1']);
  assert.deepEqual(paths(3), [...paths(2), 'units/0']);
  assert.deepEqual(paths(4), [...paths(3), 'concepts/war']);
  assert.equal(results.items.length, 4);
  const chapter = searchCatalog(index, '', 'units');
  assert.equal(searchGroups(chapter, 1), chapter.groups);
});

test('search uses the catalog locale and matches Chinese text', () => {
  const translated = structuredClone(catalog);
  translated.locale = 'tr-TR';
  translated.sections[0].items[0].name = 'ISPARTA';
  translated.sections[0].items[1].name = '勇士';
  const index = indexCatalog(translated);
  assert.equal(searchCatalog(index, 'ısparta', '').items[0].name, 'ISPARTA');
  assert.equal(searchCatalog(index, '勇', '').items[0].name, '勇士');
});
