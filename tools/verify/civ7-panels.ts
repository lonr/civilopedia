import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { civ7Localizer, type Civ7Profile, type TextExpression } from '../../src/lib/civ7.ts';

function nativeAdjacency(gameplay: DatabaseSync, assets: string, keyExists: (key: string) => boolean) {
  const path = join(assets, 'Base/modules/core/ui/utilities/utilities-core-textprovider.js');
  const source = readFileSync(path, 'utf8').replace(/^export .+;\r?$/m, '');
  const tables = new Map<string, { lookup: (id: string) => unknown }>();
  const GameInfo = new Proxy({}, {
    get(_target, table: string) {
      assert.match(table, /^[A-Za-z_]+$/u);
      if (!tables.has(table)) {
        const primary = gameplay.prepare(`PRAGMA table_info("${table}")`).all().find(row => row.pk === 1);
        assert.ok(primary, table);
        const values = new Map(gameplay.prepare(`SELECT * FROM "${table}"`).all().map(row => [row[String(primary.name)], row]));
        tables.set(table, { lookup: id => values.get(id) });
      }
      return tables.get(table);
    },
  });
  const parse: (row: object) => TextExpression | '' = runInNewContext(source + '\nparseConstructibleAdjacency;', {
    GameInfo,
    Locale: { keyExists, compose: (key: string, ...args: TextExpression['args']) => ({ key, args }) },
    console: { warn() {} },
  }, { filename: path });
  return parse;
}

export function verifyCiv7Panels(profile: Civ7Profile, gameplay: DatabaseSync, snapshot: string, assets: string) {
  const locale = profile.locales.find(row => row.id === 'en_US');
  assert.ok(locale, profile.age);
  const t = civ7Localizer(profile, locale);
  const parseAdjacency = nativeAdjacency(gameplay, assets, key => t(key) !== key);

  const baseYields = gameplay.prepare(`SELECT c.YieldChange, y.Name FROM Constructible_YieldChanges c
    JOIN Yields y USING (YieldType) WHERE c.ConstructibleType = ? ORDER BY c.rowid`);
  const adjacencies = gameplay.prepare(`SELECT y.* FROM Constructible_Adjacencies c
    JOIN Adjacency_YieldChanges y ON y.ID = c.YieldChangeId
    WHERE c.ConstructibleType = ? AND c.RequiresActivation = 0 ORDER BY c.rowid`);
  const modifiers = gameplay.prepare(`SELECT s.Text FROM ConstructibleModifiers c JOIN ModifierStrings s USING (ModifierId)
    WHERE c.ConstructibleType = ? AND s.Context = 'Description' AND s.Text <> '' ORDER BY c.rowid`);
  const unlocks = gameplay.prepare(`SELECT r.Description FROM UnlockRequirements r JOIN UnlockRewards w USING (UnlockType)
    WHERE w.UnlockRewardKind = 'KIND_CIVILIZATION' AND w.UnlockRewardType = ?
    AND length(r.Description) > 0 ORDER BY r.GameplayUnlock DESC, r.rowid`);
  const civicNode = gameplay.prepare('SELECT Description, ProgressionTree FROM ProgressionTreeNodes WHERE ProgressionTreeNodeType = ?');
  const chapterSources = gameplay.prepare(`SELECT c.ChapterID, q.SQL, p.Paragraph
    FROM CivilopediaPageLayoutChapters c
    LEFT JOIN CivilopediaPageLayoutChapterContentQueries q USING (ChapterID, PageLayoutID)
    LEFT JOIN CivilopediaPageChapterParagraphs p ON p.ChapterID = c.ChapterID AND p.SectionID = ? AND p.PageID = ?
    WHERE c.PageLayoutID = ?`);

  const frontend = new DatabaseSync(join(snapshot, 'cache', 'frontend-copy.sqlite'), { readOnly: true });
  const ageId = 'AGE_' + profile.age.toUpperCase();
  const counts = {
    yieldPanels: 0, baseYieldRows: 0, adjacencyRows: 0, adjacenciesWithoutNativeText: 0,
    modifierRows: 0, civilizationAbilities: 0, leaderAbilities: 0, unlockArticles: 0,
    unlockDescriptions: 0, testOfTimeCivicsWithoutProse: 0,
  };
  try {
    const leader = frontend.prepare(`SELECT Name, Description FROM LeaderItems WHERE LeaderType = ?
      AND Kind = 'KIND_TRAIT' ORDER BY SortIndex, rowid LIMIT 1`);
    const civilization = frontend.prepare(`SELECT Name, Description FROM CivilizationItems WHERE CivilizationType = ?
      AND Kind = 'KIND_TRAIT'
      ORDER BY CASE WHEN AgeType = ? THEN 0 ELSE 1 END,
      CASE WHEN AgeType = ? THEN -SortIndex ELSE SortIndex END,
      CASE WHEN AgeType = ? THEN -rowid ELSE rowid END LIMIT 1`);
    for (const page of profile.pages) {
      if (page.panels.includes('pedia-page-sidebar-base-yields')) {
        const direct = baseYields.all(page.id).map(row => ({
          key: 'LOC_UI_POS_YIELD', args: [row.YieldChange, row.Name],
        }));
        const raw = adjacencies.all(page.id);
        const adjacent = raw.map(parseAdjacency).filter(Boolean).map(row => JSON.parse(JSON.stringify(row)));
        const effects = modifiers.all(page.id).map(row => ({ key: row.Text, args: [] }));
        const box = page.sidebar.find(row => row.title === 'LOC_UI_CHAT_ICONS_YIELDS');
        assert.deepEqual(box?.rows.map(row => row.value) ?? [], [...direct, ...adjacent, ...effects], page.key);
        counts.yieldPanels++;
        counts.baseYieldRows += direct.length;
        counts.adjacencyRows += adjacent.length;
        counts.adjacenciesWithoutNativeText += raw.length - adjacent.length;
        counts.modifierRows += effects.length;
      }
      if (page.section === 'LEADERS' || page.section === 'CIVILIZATIONS') {
        const trait = page.section === 'LEADERS' ? leader.get(page.id) : civilization.get(page.id, ageId, ageId, ageId);
        const chapter = page.chapters.find(row => row.id === 'TRAIT');
        assert.deepEqual(chapter, trait ? { id: 'TRAIT', title: trait.Name, text: [trait.Description] } : undefined, page.key);
        if (trait) counts[page.section === 'LEADERS' ? 'leaderAbilities' : 'civilizationAbilities']++;
      }
      if (page.section === 'CIVILIZATIONS') {
        const expected = unlocks.all(page.id).map(row => row.Description);
        const chapter = page.chapters.find(row => row.id === 'UNLOCK_REQUIREMENTS');
        assert.deepEqual(chapter?.text ?? [], expected, page.key);
        if (expected.length) counts.unlockArticles++;
        counts.unlockDescriptions += expected.length;
      }
      if (!page.chapters.length) {
        const node = civicNode.get(page.id);
        assert.equal(page.section, 'CULTURE', page.key);
        assert.equal(page.layout, 'Gameplay', page.key);
        assert.equal(node?.Description, null, page.key);
        assert.equal(node?.ProgressionTree, page.group, page.key);
        assert.match(page.group ?? '', /^TREE_CIVICS_(?:AQ|EX|MO)_TEST_OF_TIME$/u, page.key);
        assert.deepEqual(chapterSources.all(page.section, page.id, page.layout).map(row => ({ ...row })),
          [{ ChapterID: 'HISTORY', SQL: null, Paragraph: null }], page.key);
        counts.testOfTimeCivicsWithoutProse++;
      }
    }
  } finally {
    frontend.close();
  }
  return counts;
}
