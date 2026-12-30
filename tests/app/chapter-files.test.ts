import assert from 'node:assert/strict';
import test from 'node:test';
import { articleFile, chapterFiles, chapterGroupSize } from '../../src/app/chapter-files.ts';
import type { Catalog } from '../../src/app/model.ts';

const paths = ['intro', 'spearman', 'archer', 'knight', 'warrior'].map(id => 'units/' + id);
const section: Catalog['sections'][number] = {
  id: 'units', name: 'Units', count: paths.length,
  items: paths.map(path => ({ path, identity: path, name: path, group: '', variants: {} })),
};

test('only chapters above 48 KiB gzip split into groups targeting 16 KiB', () => {
  assert.equal(chapterGroupSize(100, 48 * 1024), undefined);
  assert.equal(chapterGroupSize(100, 48 * 1024 + 1), 25);
  assert.equal(chapterGroupSize(100, 64 * 1024), 25);
  assert.equal(chapterGroupSize(100, 64 * 1024 + 1), 20);
  assert.equal(chapterGroupSize(100, 160 * 1024), 10);
  assert.equal(chapterGroupSize(3, 160 * 1024), 1);
  assert.equal(chapterGroupSize(1, 160 * 1024), undefined);
});

test('sections without a stride keep the single file used by existing offline packs', () => {
  assert.deepEqual(chapterFiles(section), ['units.json']);
  for (const path of paths) assert.equal(articleFile(section, path), 'units.json');
  assert.equal(articleFile(section, 'units/missing'), undefined);
});

test('grouped chapter files follow catalog order, including the final partial group', () => {
  const grouped = { ...section, groupSize: 2 };
  assert.deepEqual(chapterFiles(grouped), ['units.0.json', 'units.1.json', 'units.2.json']);
  assert.deepEqual(paths.map(path => articleFile(grouped, path)), [
    'units.0.json', 'units.0.json', 'units.1.json', 'units.1.json', 'units.2.json',
  ]);
  assert.equal(articleFile(grouped, 'buildings/intro'), undefined);
  const sliced = { ...grouped, items: grouped.items.slice(-1) };
  assert.equal(articleFile(sliced, 'units/warrior'), undefined);
});
