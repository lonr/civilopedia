import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDatasets, media } from '../../tools/data/load.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGameData, readJSON, type Artwork } from '../../src/lib/game-data.ts';

test('VI navigation uses the verified HD sheet in every profile without replacing native inline artwork', () => {
  const mappingPath = 'tools/data/civ6/manifests/chapter-icons.json';
  const mapping = readJSON(mappingPath);
  const source = readFileSync(mapping.image.path);
  assert.equal(createHash('sha256').update(source).digest('hex'), mapping.image.sha256);
  assert.equal(source.readUInt32BE(16), mapping.width);
  assert.equal(source.readUInt32BE(20), mapping.height);
  assert.equal(Object.keys(mapping.sections).length, 19);
  assert.deepEqual(mapping.sections.governors, { x: 128, y: 256 });
  assert.deepEqual(mapping.sections.moments, { x: 256, y: 256 });
  const bundle = loadGameData('6');
  const encoded = bundle.manifest.imageEncoding.sources[mapping.image.sha256];
  assert.ok(encoded);
  for (const profile of bundle.manifest.profiles) {
    const prefix = join(bundle.directory, 'profiles', profile.id);
    const art = readJSON<Artwork>(join(prefix, 'artwork.json'));
    const content = readJSON(join(prefix, 'content.json'));
    assert.deepEqual(Object.keys(art.chapters), content.sections.map((section: { id: string }) => section.id.toLowerCase()));
    for (const [id, chapter] of Object.entries(art.chapters)) {
      const native = art.icons['ICON_CIVILOPEDIA_' + id.toUpperCase()].small;
      assert.deepEqual(chapter, { src: encoded.path, cell: 128, width: 1024, height: 384, ...mapping.sections[id] });
      assert.notEqual(chapter.src, native.src);
      if (id !== 'governors' && id !== 'moments') {
        assert.equal(chapter.x, native.x! * 4);
        assert.equal(chapter.y, native.y! * 4);
      }
    }
    const provenance = readJSON(join(prefix, 'provenance.json')).chapterArtwork;
    assert.equal(provenance.kind, 'ai-generated-chapter-artwork');
    assert.deepEqual(provenance.image, mapping.image);
    assert.equal(provenance.mapping.sha256, createHash('sha256').update(readFileSync(mappingPath)).digest('hex'));
  }
});

test('each game publishes artwork exclusively from its canonical dataset', async () => {
  for (const game of ['5', '6', '7'] as const) {
    const datasets = await loadDatasets(game);
    assert.equal(datasets.length, 3);
    for (const dataset of datasets) for (const catalog of dataset.catalogs) {
      assert.ok(catalog.sections.every(section => section.icon?.src.startsWith(`/media/${game}/`)));
    }
    assert.ok([...media.values()].every(image => image.source.includes(`/data/civ${game}/images/`) && image.url.startsWith(`/media/${game}/`)));
  }
});
