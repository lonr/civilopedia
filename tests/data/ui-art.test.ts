import test from 'node:test';
import assert from 'node:assert/strict';
import { loadGameData, readJSON, profileFile, type Artwork } from '../../src/lib/game-data.ts';

const data = loadGameData('6');
const art = readJSON<Artwork>(profileFile(data, 'standard', 'artwork.json'));
test('native inline Citizen, Amenities and Housing retain their distinct font cells', () => {
  for (const [name, x, y] of [['HOUSING', 192, 128], ['AMENITIES', 0, 64], ['CITIZEN', 192, 64]] as const) {
    const glyph = art.icons['ICON_FONT_' + name].small;
    assert.deepEqual([glyph.cell, glyph.x, glyph.y], [64, x, y]);
    assert.notEqual(glyph.src, art.icons['ICON_' + name].small.src);
  }
});
test('native religion and civilization glyphs retain size-specific geometry', () => {
  assert.equal(art.icons.ICON_RELIGION_CATHOLICISM.small.cell, 50);
  assert.equal(art.icons.ICON_RELIGION_CATHOLICISM.large.cell, 270);
  assert.equal(art.icons.ICON_CIVILIZATION_FRANCE.small.cell, 256);
});
