import assert from 'node:assert/strict';
import test from 'node:test';
import { loadDatasets, media } from '../../tools/data/load.ts';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadGameData, readJSON, type Artwork } from '../../src/lib/game-data.ts';
import { plain } from '../../src/app/model.ts';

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

for (const [label, game, mappingPath] of [
  ['V', '5', 'tools/data/civ5/manifests/inline-icons.json'],
  ['VI', '6', 'tools/data/civ6/manifests/inline-icons.json'],
] as const) {
  test(`${label} inline icons use the verified HD sheet in every profile`, () => {
    const mapping = readJSON(mappingPath);
    const source = readFileSync(mapping.image.path);
    assert.equal(createHash('sha256').update(source).digest('hex'), mapping.image.sha256);
    assert.equal(source.readUInt32BE(16), mapping.width);
    assert.equal(source.readUInt32BE(20), mapping.height);
    const bundle = loadGameData(game);
    const encoded = bundle.manifest.imageEncoding.sources[mapping.image.sha256];
    assert.ok(encoded);
    for (const profile of bundle.manifest.profiles) {
      const prefix = join(bundle.directory, 'profiles', profile.id);
      const art = readJSON<Artwork>(join(prefix, 'artwork.json'));
      for (const [key, coords] of Object.entries(mapping.icons)) {
        if (!(key in art.icons)) continue;
        const expected = { src: encoded.path, cell: mapping.cell, width: mapping.width, height: mapping.height, ...(coords as object) };
        assert.deepEqual(art.icons[key].small, expected);
        assert.deepEqual(art.icons[key].large, expected);
      }
      const provenance = readJSON(join(prefix, 'provenance.json')).inlineArtwork;
      assert.equal(provenance.kind, 'ai-generated-inline-artwork');
      assert.deepEqual(provenance.image, mapping.image);
      assert.equal(provenance.mapping.sha256, createHash('sha256').update(readFileSync(mappingPath)).digest('hex'));
    }
  });
}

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

test('VI Facts use full-size entity icons and follow native localized sorting rules', async () => {
  const dataset = (await loadDatasets('6')).find(dataset => dataset.profile.id === 'gathering-storm')!;
  const articles = (locale: string) => dataset.articles[dataset.catalogs.findIndex(catalog => catalog.locale === locale)];
  const rows = (locale: string, path: string) => articles(locale).get(path)!.facts.flatMap(box => box.rows);
  const replacements = rows('en-US', 'districts/district-industrial-zone')
    .filter(row => row.text === 'Hansa' || row.text === 'Oppidum');
  assert.deepEqual(replacements.map(row => [row.text, row.images[0]?.cell]), [['Hansa', 256], ['Oppidum', 256]]);

  const resources = (locale: string) => rows(locale, 'features/terrain-desert')
    .filter(row => row.target?.startsWith('resources/'));
  const english = resources('en-US');
  assert.deepEqual(english.map(row => row.text),
    ['Aluminum', 'Antiquity Site', 'Incense', 'Ivory', 'Niter', 'Oil', 'Salt', 'Silver', 'Uranium']);
  assert.ok(english.every(row => row.images[0]?.cell === 256));
  assert.deepEqual(resources('de-DE').map(row => row.text),
    ['Altertumsstätte', 'Aluminium', 'Elfenbein', 'Öl', 'Räucherwerk', 'Salpeter', 'Salz', 'Silber', 'Uran']);

  const afterHeader = (path: string, header: string, locale = 'de-DE') => {
    const facts = rows(locale, path);
    const start = facts.findIndex(row => row.kind === 'header' && plain(row.text) === header);
    assert.notEqual(start, -1, header);
    const end = facts.findIndex((row, index) => index > start && row.kind !== 'text');
    return facts.slice(start + 1, end === -1 ? undefined : end).map(row => row.text);
  };
  const industrialZone = 'districts/district-industrial-zone';
  assert.deepEqual(afterHeader(industrialZone, 'Schaltet Gebäude frei'),
    ['Atomkraftwerk', 'Elektronikfabrik', 'Fabrik', 'Kohlekraftwerk', 'Ölkraftwerk', 'Werkstatt']);
  assert.deepEqual(afterHeader(industrialZone, 'Unlocks Buildings', 'en-US'),
    ['Coal Power Plant', 'Electronics Factory', 'Factory', 'Nuclear Power Plant', 'Oil Power Plant', 'Workshop']);
  assert.deepEqual(afterHeader('resources/resource-oil', 'Einheiten'),
    ['Artillerie', 'Doppeldecker', 'Infanterie', 'Kampfpanzer', 'Mechanisierte Infanterie', 'Panzer',
      'Raketenartillerie', 'Raketenkreuzer', 'Unterseeboot', 'Zerstörer']);
  const forestTraits = rows('de-DE', 'features/feature-forest').filter(row => /^\[ICON_BULLET\]/i.test(row.text));
  assert.deepEqual(forestTraits.map(row => plain(row.text)),
    ['Fortbewegungsänderung: 1', 'Anziehungskraft für angrenzende Geländefelder: 1',
      'Kann zusätzliche Erträge durch Umweltereignisse erhalten.', 'Verteidigungsmodifikator: 3']);
  const desertHillTraits = rows('en-US', 'features/terrain-desert-hills').filter(row => /^\[ICON_BULLET\]/i.test(row.text));
  assert.deepEqual(desertHillTraits.map(row => plain(row.text)), ['Movement Change: 1', 'Defense Modifier: 3', 'Hills']);

  const unlocks = (path: string) => rows('de-DE', path).flatMap(row => row.links ?? []).map(link => link.text);
  assert.deepEqual(unlocks('technologies/tech-pottery'), ['Großes Bad', 'Kornspeicher', 'Mekewap']);
  assert.deepEqual(unlocks('civics/civic-state-workforce'), ['Regierungsplatz', 'Fronarbeit', 'Rekrutierung']);
  assert.deepEqual(afterHeader('technologies/tech-apprenticeship', 'Führt zu Technologien'),
    ['Bildungswesen', 'Steigbügel', 'Schießpulver']);

  const production = articles('en-US').get('districts/district-industrial-zone')!.icons.ICON_PRODUCTION;
  assert.equal(production.cell, 64);
});
