import assert from 'node:assert/strict';
import test from 'node:test';
import { plain } from '../../src/app/model.ts';
import { civ7Localizer, loadCiv7 } from '../../src/lib/civ7.ts';
import { civ7ArticleView } from '../../src/lib/civ7-view.ts';

test('VII Facts keep the native order of combat stats, upgrade links and maintenance', () => {
  const units = {
    antiquity: ['units/unit-spearman', 'UNIT_WARRIOR', 'UNIT_PHALANX'],
    exploration: ['units/unit-carrack', 'UNIT_COG', 'UNIT_GALLEON'],
    modern: ['units/unit-cruiser', 'UNIT_IRONCLAD', 'UNIT_DESTROYER'],
  };
  for (const profile of loadCiv7()) {
    const [path, from, to] = units[profile.age];
    const page = profile.entries.get(path)!;
    assert.deepEqual(page.unitFacts?.upgrades, [
      { Unit: from, UpgradeUnit: page.id }, { Unit: page.id, UpgradeUnit: to },
    ]);
    for (const building of ['BUILDING_COTHON', 'BUILDING_LECTURE_HALL']) {
      const cost = profile.pages.find(page => page.id === building)!.sidebar.find(box => box.title === 'LOC_UI_TECH_TREE_HEX_COST')!;
      assert.deepEqual(cost.rows.filter(row => row.icon !== 'YIELD_PRODUCTION').map(row => row.icon),
        ['YIELD_HAPPINESS', 'YIELD_GOLD']);
    }
    const t = civ7Localizer(profile, 'en-US');
    for (const page of profile.pages) {
      const view = civ7ArticleView(profile, page, t, 'en-US');
      if (page.unitFacts?.upgrades.length) {
        assert.ok(view.sidebar.some(box => box.rows.some(row => !!row.target)), `${page.key} upgrades have target links`);
      }
      const stats = page.unitFacts?.stats;
      if (!stats || stats.Range <= 0 || stats.RangedCombat <= 0) continue;
      const traits = view.sidebar.find(box => box.title === t('LOC_PEDIA_SIDEBAR_TRAITS'))!;
      const labels = traits.rows.map(row => plain(row.label));
      const range = labels.indexOf(plain(t('LOC_UNIT_INFO_RANGE')));
      assert.ok(range >= 0 && range < labels.indexOf(plain(t('LOC_COMBAT_PREVIEW_RANGED_STRENGTH'))), page.key);
      if (stats.Combat > 0) assert.ok(range < labels.indexOf(plain(t('LOC_COMBAT_PREVIEW_MELEE_STRENGTH'))), page.key);
    }
  }
});
