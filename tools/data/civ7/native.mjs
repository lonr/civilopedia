// Run the installed Civilopedia model with the database and locale APIs it uses.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';

const [cache, modelPath, localizationPath, age] = process.argv.slice(2);
const gameplay = new DatabaseSync(join(cache, 'gameplay-copy.sqlite'), { readOnly: true, enableDoubleQuotedStringLiterals: true });
const images = new DatabaseSync(join(cache, 'images-copy.sqlite'), { readOnly: true });
const frontend = new DatabaseSync(join(cache, 'frontend-copy.sqlite'), { readOnly: true });
const english = JSON.parse(readFileSync(localizationPath, 'utf8'));
const keyExists = key => typeof key === 'string' && Boolean(english[key]?.Text?.trim());
const tierLabel = 'LOC_CIVILOPEDIA_UNIT_NAME_WITH_TIER';

const tables = new Map();
const gameInfo = new Proxy({}, {
  get(_target, name) {
    if (!/^[A-Za-z_]+$/.test(name)) throw new Error(`Unexpected GameInfo table ${name}`);
    if (!tables.has(name)) {
      const exists = gameplay.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(name);
      if (!exists) return undefined;
      // These Facts rows follow the captured table's rowid sequence.
      const order = name === 'UnitUpgrades' || name === 'Constructible_Maintenances' ? ' ORDER BY rowid' : '';
      const rows = gameplay.prepare(`SELECT * FROM "${name}"${order}`).all();
      const typeColumn = {
        Ages: 'AgeType', Units: 'UnitType', ProgressionTreeNodes: 'ProgressionTreeNodeType',
        Yields: 'YieldType', Terrains: 'TerrainType', Biomes: 'BiomeType', Features: 'FeatureType',
        FeatureClasses: 'FeatureClassType', Districts: 'DistrictType', Constructibles: 'ConstructibleType',
        UniqueQuarters: 'UniqueQuarterType', Resources: 'ResourceType', ResourceClasses: 'ResourceClassType',
        Types: 'Type', Routes: 'RouteType', Civilizations: 'CivilizationType', ProgressionTrees: 'ProgressionTreeType',
      }[name];
      const byType = new Map(rows.map(row => [row[typeColumn], row]));
      rows.lookup = key => byType.get(key);
      tables.set(name, rows);
    }
    return tables.get(name);
  },
});

function query(database, sql, ...parameters) {
  if (database !== 'gameplay') throw new Error(`Unexpected database ${database}`);
  const statement = gameplay.prepare(sql);
  while (true) {
    try {
      return statement.all(...parameters);
    } catch (error) {
      // The engine passes Age or page and section arguments even to queries that use fewer.
      if (error.errcode !== 25 || parameters.length === 0) throw error;
      parameters.pop();
    }
  }
}

const source = readFileSync(modelPath, 'utf8');
const model = source
  .replace(/^import \{ ContextManager \} from .+;\r?$/m, '')
  .replace(/^export \{ DetailsType, instance \};\r?$/m, '');
const panelRows = gameInfo.CivilopediaPageSidebarPanels;
const definitions = images.prepare('SELECT IconSize, Path FROM IconDefinitions WHERE ID = ? AND Context = ? ORDER BY IconSize');
const aliases = images.prepare('SELECT OtherID, OtherContext FROM IconAliases WHERE ID = ? AND Context = ?');

function icon(id, context) {
  const visited = new Set();
  while (true) {
    const key = JSON.stringify([id, context]);
    if (visited.has(key)) throw new Error(`Circular icon alias ${key}`);
    visited.add(key);
    const matches = definitions.all(id, context);
    if (matches.length) return { id, context, definitions: matches };
    const alias = aliases.get(id, context);
    if (!alias) return null;
    id = alias.OtherID;
    context = alias.OtherContext;
  }
}

function portrait(section, id) {
  const progression = gameInfo.ProgressionTreeNodes.lookup(id);
  const leader = section === 'LEADERS' && icon(id, 'CIRCLE_MASK');
  const progressionIcon = section !== 'LEADERS' && progression?.IconString;
  if (progressionIcon) return { path: `fs://game/${progressionIcon}` };
  return leader || icon(id, 'DEFAULT') || icon(`${section}_${id}`, 'DEFAULT');
}

const quoteByType = gameplay.prepare('SELECT Quote AS text, QuoteAuthor AS author FROM TypeQuotes WHERE Type = ?');
const unitCosts = gameplay.prepare('SELECT YieldType, Cost FROM Unit_Costs WHERE UnitType = ? ORDER BY YieldType');
const unitStats = gameplay.prepare('SELECT Combat, RangedCombat, Range, Bombard FROM Unit_Stats WHERE UnitType = ?');
const civilizationItems = frontend.prepare(`SELECT CivilizationType FROM CivilizationItems
  WHERE Type = ? ORDER BY SortIndex`);
const civilizationName = gameplay.prepare('SELECT FullName FROM Civilizations WHERE CivilizationType = ?');
const requiredConstructibles = gameplay.prepare(`
  SELECT c.ConstructibleType AS id, c.Name AS name FROM Unit_RequiredConstructibles AS r
  JOIN Constructibles AS c USING (ConstructibleType) WHERE r.UnitType = ?`);
const requiredNodes = gameplay.prepare(`
  SELECT n.ProgressionTreeNodeType AS id, n.Name AS name, n.IconString AS icon
  FROM ProgressionTreeNodeUnlocks AS u JOIN ProgressionTreeNodes AS n USING (ProgressionTreeNodeType)
  WHERE u.TargetType = ?`);

function unitFacts(id) {
  const unit = gameInfo.Units.lookup(id);
  if (!unit) return null;
  const costs = unitCosts.all(id);
  const civilizations = civilizationItems.all(id).flatMap(({ CivilizationType }) => {
    const definition = civilizationName.get(CivilizationType);
    return definition ? [{ id: CivilizationType, name: definition.FullName }] : [];
  });
  return {
    stats: unitStats.get(id) ?? null,
    costs,
    maintenance: costs.length ? unit.Maintenance : null,
    tier: unit.Tier,
    moves: unit.BaseMoves,
    sight: unit.BaseSightRange,
    requirements: [
      ...civilizations.map(row => ({ kind: 'civilization', ...row })),
      ...requiredConstructibles.all(id).map(row => ({ kind: 'constructible', ...row })),
      ...requiredNodes.all(id).map(row => ({ kind: 'progression', ...row })),
    ],
    upgrades: gameInfo.UnitUpgrades
      .filter(upgrade => upgrade.Unit === id || upgrade.UpgradeUnit === id)
      .map(({ Unit, UpgradeUnit }) => ({ Unit, UpgradeUnit })),
  };
}

const sidebarPath = join(dirname(modelPath), 'civilopedia-sidebar-panels.js');
const textProviderPath = join(dirname(modelPath), '../../../core/ui/utilities/utilities-core-textprovider.js');
const sidebarSource = readFileSync(sidebarPath, 'utf8').replace(/^(?:import|export) .+;\r?$/gm, '');
const textProviderSource = readFileSync(textProviderPath, 'utf8').replace(/^export .+;\r?$/m, '');
const compose = (key, ...args) => ({ key, args });
const sidebar = runInNewContext(textProviderSource + '\n' + sidebarSource + `
  ({ civTraits: PediaSideBarCivTraits.prototype, yields: PediaSideBarBaseYields.prototype,
    requirements: PediaSideBarBuildingRequirements.prototype });`, {
  Component: class {},
  Controls: { define() {} },
  GameInfo: gameInfo,
  Database: { query: (database, sql) => {
    if (database !== 'config') throw new Error(`Unexpected sidebar database ${database}`);
    return frontend.prepare(sql).all();
  } },
  Locale: { compose, keyExists, stylize: (value, ...args) =>
    typeof value === 'object' ? value : compose(value, ...args) },
  UI: { getIconCSS() {} },
}, { filename: sidebarPath });

function extraSidebar(id, panels) {
  const result = [];
  for (const panel of panels) {
    let title, rows;
    switch (panel) {
      case 'pedia-page-sidebar-civ-traits':
        title = 'LOC_PEDIA_SIDEBAR_TRAITS';
        rows = sidebar.civTraits.getCivSidebarTraits(id).map(row => ({ label: row.header, value: row.name }));
        break;
      case 'pedia-page-sidebar-base-yields':
        title = 'LOC_UI_CHAT_ICONS_YIELDS';
        rows = sidebar.yields.getYields(id).filter(row => row.name.key).map(row => ({ value: row.name }));
        break;
      case 'pedia-page-sidebar-building-cost': {
        title = 'LOC_UI_TECH_TREE_HEX_COST';
        const cost = gameInfo.Constructibles.lookup(id)?.Cost;
        rows = gameInfo.Constructible_Maintenances
          .filter(row => row.ConstructibleType === id && row.Amount > 0)
          .map(row => ({
            label: compose('LOC_UI_PRODUCTION_MAINTENANCE'), value: row.Amount, icon: row.YieldType,
          }));
        if (cost > 0) rows.unshift({ label: compose('LOC_TERM_BASE_COST'), value: cost, icon: 'YIELD_PRODUCTION' });
        break;
      }
      case 'pedia-page-sidebar-building-requirements':
        title = 'LOC_PEDIA_SIDEBAR_REQUIRES';
        rows = sidebar.requirements.getRequirements(id).map(row => ({ label: row.header, value: row.name }));
        break;
      case 'pedia-page-sidebar-resource-type': {
        const resource = gameInfo.Resources.lookup(id);
        const resourceClass = gameInfo.ResourceClasses.lookup(resource?.ResourceClassType);
        rows = resourceClass ? [{ value: compose('LOC_PEDIA_SIDEBAR_RESOURCE_CLASS_TYPE', resourceClass.Name) }] : [];
        break;
      }
    }
    if (rows?.length) result.push({ title, rows });
  }
  return result;
}

const leaderTrait = frontend.prepare(`SELECT Name, Description FROM LeaderItems
  WHERE LeaderType = ? AND Kind = 'KIND_TRAIT' ORDER BY SortIndex LIMIT 1`);
const civilizationTraits = frontend.prepare(`SELECT AgeType, Name, Description FROM CivilizationItems
  WHERE CivilizationType = ? AND Kind = 'KIND_TRAIT' ORDER BY SortIndex`);
const civilizationReward = gameplay.prepare(`SELECT UnlockType FROM UnlockRewards
  WHERE UnlockRewardKind = 'KIND_CIVILIZATION' AND UnlockRewardType = ? LIMIT 1`);
const unlockRequirements = gameplay.prepare(`SELECT Description FROM UnlockRequirements
  WHERE UnlockType = ? AND length(Description) > 0 ORDER BY GameplayUnlock DESC`);

function screenChapters(section, id) {
  const chapters = [];
  if (section === 'LEADERS') {
    const trait = leaderTrait.get(id);
    if (trait) chapters.push({ id: 'TRAIT', title: trait.Name, text: [trait.Description] });
  }
  if (section === 'CIVILIZATIONS') {
    let trait;
    for (const row of civilizationTraits.all(id)) {
      if (!trait || row.AgeType === age) trait = row;
    }
    if (trait) chapters.push({ id: 'TRAIT', title: trait.Name, text: [trait.Description] });
    const reward = civilizationReward.get(id);
    const requirements = reward ? unlockRequirements.all(reward.UnlockType) : [];
    if (requirements.length) chapters.push({
      id: 'UNLOCK_REQUIREMENTS',
      title: 'LOC_LEGACIES_UNLOCKS_ANY_REQUIREMENT',
      text: requirements.map(row => row.Description),
    });
  }
  return chapters;
}

function exportAge(supportsSSO) {
  const instance = runInNewContext(model + '\ninstance;', {
    GameInfo: gameInfo,
    Database: { query },
    Game: { age },
    Network: { supportsSSO: () => supportsSSO },
    Locale: {
      keyExists,
      compose: (key, ...args) => [key, ...args].join('|'),
      compare: (a, b) => a.localeCompare(b, 'en'),
    },
    LiteEvent: class {},
    window: { addEventListener() {} },
    Search: { hasContext: () => false, createContext: () => false },
  }, { filename: modelPath });

  const activeSections = new Set(instance.sections.map(section => section.sectionID));
  const pages = [];
  for (const [section, entries] of instance.pagesBySection) {
    if (!activeSections.has(section)) continue;
    for (const entry of entries) {
      const { pageID: id, pageGroupID: group, pageLayoutID: layout, nameKey } = entry;
      const key = `${section}/${id}`;
      const title = instance.findPageTextKey(section, id, 'TITLE') ?? nameKey;
      const tab = instance.findPageTextKey(section, id, 'TAB_NAME') ?? nameKey;
      const subtitle = instance.findPageTextKey(section, id, 'SUBTITLE');
      const tier = entry.titleText.startsWith(tierLabel + '|') ? gameInfo.Units.lookup(id)?.Tier : null;
      const chapters = (instance.getPageChapters(layout) ?? []).map(({ chapterID }) => ({
        id: chapterID,
        title: instance.getChapterHeader(section, id, chapterID),
        text: instance.getChapterBody(section, id, chapterID, layout) ?? [],
      })).filter(chapter => chapter.text.length);
      const panels = panelRows.filter(row =>
        (row.SectionID == null || row.SectionID === section) && (row.PageID == null || row.PageID === id)
      ).sort((a, b) => a.SortIndex - b.SortIndex).map(row => row.Component);
      pages.push({
        key, section, id, group, sort: entry.sortIndex, layout, nameKey, title, tab, subtitle, tier, chapters: [...screenChapters(section, id), ...chapters], panels,
        portrait: panels.includes('pedia-page-sidebar-portrait') ? portrait(section, id) : null,
        quote: panels.includes('pedia-page-sidebar-quote') ? quoteByType.get(id) ?? null : null,
        unitFacts: section === 'UNITS' ? unitFacts(id) : null,
        sidebar: extraSidebar(id, panels),
      });
    }
  }
  pages.sort((a, b) => a.key.localeCompare(b.key, 'en'));
  if (new Set(pages.map(page => page.key)).size !== pages.length) throw new Error('Duplicate native page identity');
  return {
    sections: instance.sections.map(section => ({ id: section.sectionID, name: section.nameKey, icon: section.icon })),
    groups: [...instance.pageGroupsBySection.values()].flat().map(group => ({
      section: group.sectionID, id: group.pageGroupID,
      name: instance.findPageTextKey(group.sectionID, group.pageGroupID, 'TAB_NAME') ?? group.nameKey,
      sort: group.sortIndex,
    })),
    pages,
  };
}

const withSSO = exportAge(true);
const withoutSSO = exportAge(false);
process.stdout.write(JSON.stringify({ age, withSSO, withoutSSO }));
