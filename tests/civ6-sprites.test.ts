import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDatasets, media } from '../tools/data/load.ts';

test('each game publishes native artwork exclusively from its canonical dataset', async () => {
  for (const game of ['5', '6', '7'] as const) {
    const datasets = await loadDatasets(game);
    assert.equal(datasets.length, 3);
    for (const dataset of datasets) for (const catalog of dataset.catalogs) {
      assert.ok(catalog.sections.every(section => section.icon?.src.startsWith(`/media/${game}/`)));
    }
    assert.ok([...media.values()].every(image => image.source.includes(`/data/civ${game}/images/`) && image.url.startsWith(`/media/${game}/`)));
  }
});
