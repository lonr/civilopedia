import assert from 'node:assert/strict';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { verifyCiv7Panels } from './civ7-panels.ts';
import { DatabaseSync } from 'node:sqlite';
import { civ7Localizer, loadCiv7 } from '../../src/lib/civ7.ts';
import { civ7ArticleView, civ7BrowseView } from '../../src/lib/civ7-view.ts';
import { readJSON } from '../../src/lib/profiles.ts';

const civ7Profiles = loadCiv7();
assert.equal(civ7Profiles.length, 3);
const { values, positionals } = parseArgs({ options: { assets: { type: 'string' } }, allowPositionals: true });
const snapshots = new Map(positionals.map(path => {
  const manifest = readJSON<{ game: string; profile: { age: string } }>(join(path, 'manifest.json'));
  assert.equal(manifest.game, 'civ7', path);
  return [manifest.profile.age, path];
}));
assert.equal(snapshots.size, civ7Profiles.length, 'Supply one snapshot directory per Age');

const unresolved = /\bLOC_[A-Z0-9_]+\b|\{\d+(?:_\w+)?[^}]*\}/u;
function verifyText(text: string, context: string) {
  assert.doesNotMatch(text.replace(/\[[^\]]*\]/gu, ''), unresolved, context);
}

const reports = [];
for (const profile of civ7Profiles) {
  const ageId = 'AGE_' + profile.age.toUpperCase();
  const snapshot = snapshots.get(ageId);
  assert.ok(snapshot, `Missing snapshot for ${ageId}`);
  const source = readJSON<{ age: string; pages: { key: string }[] }>(join(snapshot, 'inventory.json'));
  assert.equal(source.age, ageId);
  assert.deepEqual(profile.pages.map(page => page.key).sort(),
    source.pages.map(page => page.key).filter(key => key !== 'CONCEPTS/MEMENTOS').sort(), ageId);
  const db = new DatabaseSync(join(snapshot, 'cache', 'gameplay-copy.sqlite'), { readOnly: true });
  let units = 0, buildingCosts = 0, resourceClasses = 0;
  let nativePanels: ReturnType<typeof verifyCiv7Panels> | undefined;
  try {
    const definitions = db.prepare('SELECT BaseMoves, BaseSightRange, Maintenance, Tier FROM Units WHERE UnitType = ?');
    const costs = db.prepare('SELECT Cost, YieldType FROM Unit_Costs WHERE UnitType = ? ORDER BY YieldType');
    const stats = db.prepare('SELECT Combat, RangedCombat, Range, Bombard FROM Unit_Stats WHERE UnitType = ?');
    const upgrades = db.prepare('SELECT Unit, UpgradeUnit FROM UnitUpgrades ORDER BY rowid').all();
    for (const page of profile.pages.filter(page => page.section === 'UNITS')) {
      const definition = definitions.get(page.id);
      if (!definition) {
        assert.equal(page.unitFacts, null, page.key);
        continue;
      }
      const unit = page.unitFacts;
      assert.ok(unit, page.key);
      const price = costs.all(page.id).map(row => ({ ...row }));
      const combat = stats.get(page.id);
      assert.deepEqual(unit.stats, combat ? { ...combat } : null, page.key);
      assert.deepEqual(unit.costs, price, page.key);
      assert.deepEqual(unit.upgrades, upgrades
        .filter(row => row.Unit === page.id || row.UpgradeUnit === page.id)
        .map(({ Unit, UpgradeUnit }) => ({ Unit, UpgradeUnit })), page.key);
      assert.deepEqual([unit.moves, unit.sight, unit.tier, unit.maintenance], [
        definition.BaseMoves, definition.BaseSightRange, definition.Tier, price.length ? definition.Maintenance : null,
      ], page.key);
      units++;
    }

    const buildingCost = db.prepare('SELECT Cost FROM Constructibles WHERE ConstructibleType = ?');
    const maintenance = db.prepare('SELECT ConstructibleType, Amount, YieldType FROM Constructible_Maintenances ORDER BY rowid').all();
    const resourceClass = db.prepare(`SELECT c.Name FROM Resources r
      JOIN ResourceClasses c USING (ResourceClassType) WHERE r.ResourceType = ?`);
    for (const page of profile.pages) {
      if (page.panels.includes('pedia-page-sidebar-building-cost')) {
        const result = buildingCost.get(page.id);
        const cost = Number(result?.Cost ?? 0);
        const expected = maintenance.filter(row => row.ConstructibleType === page.id && Number(row.Amount) > 0)
          .map(row => ({
            label: { key: 'LOC_UI_PRODUCTION_MAINTENANCE', args: [] },
            value: row.Amount, icon: row.YieldType,
          }));
        if (cost > 0) expected.unshift({
          label: { key: 'LOC_TERM_BASE_COST', args: [] }, value: cost, icon: 'YIELD_PRODUCTION',
        });
        assert.deepEqual(page.sidebar.find(box => box.title === 'LOC_UI_TECH_TREE_HEX_COST')?.rows ?? [],
          expected, page.key);
        buildingCosts++;
      }
      if (page.panels.includes('pedia-page-sidebar-resource-type')) {
        const classification = resourceClass.get(page.id);
        const box = page.sidebar.find(box => box.rows.some(row => typeof row.value === 'object' &&
          row.value.key === 'LOC_PEDIA_SIDEBAR_RESOURCE_CLASS_TYPE'));
        assert.deepEqual(box?.rows ?? [], classification ? [{
          value: { key: 'LOC_PEDIA_SIDEBAR_RESOURCE_CLASS_TYPE', args: [classification.Name] },
        }] : [], page.key);
        resourceClasses++;
      }
    }
    if (values.assets) nativePanels = verifyCiv7Panels(profile, db, snapshot, values.assets);
  } finally {
    db.close();
  }

  const { locales } = profile.metadata;
  assert.equal(locales.length, 12, ageId);
  for (const { id } of locales) {
    const resolveText = civ7Localizer(profile, id);
    const localize: typeof resolveText = (key, args, depth) => {
      const value = resolveText(key, args, depth);
      if (key?.startsWith('LOC_')) assert.notEqual(value, key, `${ageId}/${id}: unresolved ${key}`);
      return value;
    };
    const browse = civ7BrowseView(profile, localize, id);
    const items = browse.flatMap(section => section.groups.flatMap(group => group.items));
    assert.deepEqual(items.map(item => item.path).sort(), [...profile.entries.keys()].sort(), `${ageId}/${id}`);
    for (const page of profile.pages) {
      const context = `${ageId}/${id}/${page.key}`;
      const view = civ7ArticleView(profile, page, localize, id);
      assert.ok(view.title.trim(), context);
      verifyText(view.title, context);
      verifyText(view.subtitle, context);
      assert.equal(view.chapters.length, page.chapters.length, context);
      for (const chapter of view.chapters) {
        verifyText(chapter.title, context);
        for (const paragraph of chapter.paragraphs) {
          assert.ok(paragraph.trim(), context);
          verifyText(paragraph, context);
        }
      }
      if (view.quote) {
        verifyText(view.quote.text, context);
        verifyText(view.quote.author, context);
      }
      for (const box of view.sidebar) {
        verifyText(box.title, context);
        for (const row of box.rows) {
          verifyText(row.label, context);
          verifyText(row.value, context);
        }
      }
    }
  }
  reports.push({ age: profile.age, articles: profile.pages.length, locales: locales.length,
    localizedArticles: profile.pages.length * locales.length, unitsComparedWithSQLite: units,
    buildingCostPanelsComparedWithSQLite: buildingCosts, resourceClassPanelsComparedWithSQLite: resourceClasses,
    pagesWithoutProse: profile.pages.filter(page => page.chapters.length === 0).length, nativePanels });
}
console.log(JSON.stringify(reports, null, 2));
