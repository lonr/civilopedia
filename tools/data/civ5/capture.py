#!/usr/bin/env python3
"""Run Civilization V's shipped Civilopedia population against a verified cache."""
import argparse
from collections import Counter
from contextlib import closing
from pathlib import Path
import re
import json
import tempfile

from lupa.lua51 import LuaRuntime, lua_type

from tools.data.civ5.panels import NativePanels
from tools.data.civ5.content import load_text, compose, apply_base_localization, coverage as text_coverage
from tools.data.capture.snapshots import GAMES, ROOT, connect, file_record, verify, write_json

SECTIONS = (
    'home', 'concepts', 'technologies', 'units', 'promotions', 'buildings',
    'wonders', 'policies', 'people', 'civilizations', 'city-states', 'terrain',
    'resources', 'improvements', 'beliefs', 'world-congress',
)
ARTICLE_TABLES = {
    'concepts': ('Concepts',),
    'technologies': ('Technologies',),
    'units': ('Units',),
    'promotions': ('UnitPromotions',),
    'buildings': ('Buildings',),
    'wonders': ('Buildings', 'Projects'),
    'policies': ('Policies',),
    'people': ('Specialists', 'Units'),
    'civilizations': ('Civilizations', 'Leaders'),
    'city-states': ('MinorCivilizations',),
    'terrain': ('Terrains', 'Features', 'FakeFeatures'),
    'resources': ('Resources',),
    'improvements': ('Improvements', 'Routes'),
}
PROFILES = {
    'base': '',
    'gods-and-kings': 'DLC/Expansion/',
    'brave-new-world': 'DLC/Expansion2/',
}
FACT_FIELDS = {
    'Technologies': ('Era', 'Cost'),
    'Units': ('Class', 'Cost', 'FaithCost', 'Combat', 'RangedCombat', 'Range', 'Moves', 'PrereqTech'),
    'Buildings': ('BuildingClass', 'Cost', 'FaithCost', 'GoldMaintenance', 'PrereqTech', 'SpecialistType', 'SpecialistCount'),
    'Projects': ('Cost', 'TechPrereq'),
    'Policies': ('PolicyBranchType', 'Level'),
    'Resources': ('ResourceClassType', 'TechReveal', 'TechCityTrade'),
    'Improvements': ('CivilizationType', 'ImprovementPillage', 'ImprovementUpgrade'),
    'Routes': ('GoldMaintenance', 'Movement', 'FlatMovement'),
}
TEXT_FIELDS = ('Description', 'ShortDescription', 'Civilopedia', 'Help', 'Strategy', 'Quote', 'PediaEntry', 'Summary', 'Extended', 'DesignNotes')


def run_native(db, screen, icon_support, capture=None):
    lua = LuaRuntime(unpack_returned_tuples=True, register_eval=False, register_builtins=False)
    g = lua.globals()
    lua.execute((ROOT / 'tools/data/civ5/native.lua').read_text())

    def query(sql, *args):
        return lua.table_from(lua.table_from(dict(row)) for row in db.execute(sql, args))

    def table_query(name, condition=None):
        if not re.fullmatch(r'\w+', name):
            raise ValueError(f'Invalid GameInfo table: {name}')
        fields = list(db.execute(f'PRAGMA table_info("{name}")'))
        if not fields:
            raise ValueError(f'GameInfo table unavailable: {name}')
        booleans = {field['name'] for field in fields if field['type'].lower() == 'boolean'}
        sql = f'SELECT * FROM "{name}"'
        parameters = []
        if lua_type(condition) == 'table':
            predicates = []
            for field, value in condition.items():
                if field not in {record['name'] for record in fields}:
                    raise ValueError(f'Invalid GameInfo filter: {name}/{field}')
                predicates.append(f'"{field}" = ?')
                parameters.append(value)
            if predicates:
                sql += ' WHERE ' + ' AND '.join(predicates)
        elif condition:
            sql += ' WHERE ' + condition
        records, index = [], {}
        for raw in db.execute(sql, parameters):
            row = dict(raw)
            for key in booleans:
                if row[key] is not None:
                    row[key] = bool(row[key])
            record = lua.table_from(row)
            records.append(record)
            for key in ('ID', 'Type'):
                if row.get(key) is not None:
                    index[row[key]] = record
        return lua.table_from(records), lua.table_from(index)

    if capture:
        capture(lua, db)
    g.read_query = query
    g.read_table = table_query
    g.query_table = lambda name, condition: table_query(name, condition)[0]

    def include(name):
        if name == 'IconSupport':
            lua.execute(icon_support.read_text(encoding='utf-8-sig'), name=str(icon_support))
        elif name not in ('InstanceManager', 'FLuaVector'):
            raise ValueError(f'Unsupported native include: {name}')

    g.include = include
    source = screen.read_text(encoding='utf-8-sig')
    anchor = '\nSetSelectedCategory(CategoryTerrain);'
    if source.count(anchor) != 1:
        raise ValueError('Unrecognized native population boundary')
    population = source.split(anchor)[0]
    return lua, lua.execute(population + '\nreturn numCategories, sortedList, CivilopediaCategory', name=str(screen))


def article_source(db, section, native_id):
    if lua_type(native_id) == 'table':
        table, row_id = native_id[1], native_id[2]
        if table not in ('Religions', 'Beliefs', 'Resolutions', 'LeagueProjects'):
            raise ValueError(f'Unrecognized native article table: {table}')
    else:
        slot, row_id = divmod(native_id, 1000)
        table = ARTICLE_TABLES[section][slot]
        if table == 'Leaders':
            row = db.execute('''SELECT Leaders.* FROM Civilizations
                JOIN Civilization_Leaders ON Civilization_Leaders.CivilizationType = Civilizations.Type
                JOIN Leaders ON Leaders.Type = Civilization_Leaders.LeaderheadType
                WHERE Civilizations.ID = ?''', (row_id,)).fetchone()
            if row is None:
                raise ValueError(f'Leader missing for civilization {row_id}')
            return table, dict(row)
    row = db.execute(f'SELECT * FROM "{table}" WHERE ID = ?', (row_id,)).fetchone()
    if row is None or not row['Type']:
        raise ValueError(f'Native article has no stable Type: {table}/{row_id}')
    return table, dict(row)


def build_inventory(db, screen, icon_support, english):
    panels = NativePanels(english)
    lua, (count, lists, categories) = run_native(db, screen, icon_support, panels.configure)
    panels.install(categories, screen.with_suffix('.xml'))
    if not 1 < count <= len(SECTIONS):
        raise ValueError(f'Unrecognized native category count: {count}')
    groups = capture_groups(lua, count)
    pages = {}
    home_portrait_sources = {}
    for category in range(1, count + 1):
        section = SECTIONS[category - 1]
        for group, articles in sorted(lists[category].items()):
            for index, native in sorted((k, v) for k, v in articles.items() if isinstance(k, int)):
                name = native.entryName
                if category == 1:
                    table, row = 'FrontPage', {'Type': SECTIONS[native.entryID - 1]}
                else:
                    table, row = article_source(db, section, native.entryID)
                entity = row['Type']
                key = f'{section}/{entity}'
                if key not in pages:
                    page = {
                        'key': key, 'section': section, 'id': entity, 'layout': table,
                        'name': name, 'placements': [],
                        'textFields': {field: row[field] for field in TEXT_FIELDS if row.get(field)},
                        'staticFacts': {field: row[field] for field in FACT_FIELDS.get(table, ()) if row.get(field) is not None},
                    }
                    if table == 'Units':
                        page['links'] = {'freePromotions': [
                            record['PromotionType'] for record in db.execute(
                                'SELECT PromotionType FROM Unit_FreePromotions WHERE UnitType = ? ORDER BY PromotionType',
                                (entity,),
                            )
                        ]}
                    if row.get('IconAtlas') and row.get('PortraitIndex') is not None:
                        page['artwork'] = {'atlas': row['IconAtlas'], 'index': row['PortraitIndex']}
                    compose(page, row, db, english)
                    if category == 1:
                        source = panels.capture_homepage(page, SECTIONS.index(entity) + 1)
                        if source:
                            home_portrait_sources[entity] = source
                    panels.capture(page, category, native.entryID, db, article_source, SECTIONS)
                    pages[key] = page
                pages[key]['placements'].append({'group': group, 'index': index})
    for section, source in home_portrait_sources.items():
        table = source.split()[0]
        eligible = {row['Type'] for row in db.execute('SELECT Type FROM ' + source)}
        candidates = [page['key'] for page in pages.values() if page['section'] == section
                      and page['layout'] == table and page['id'] in eligible and page.get('artwork')]
        if not candidates:
            raise ValueError(f'No native V home portrait candidates: {section}')
        pages[f'home/{section}']['portraitCandidates'] = candidates
    return {
        'status': 'native-list-pilot', 'pageCount': len(pages), 'sectionCount': count,
        'sections': dict(Counter(page['section'] for page in pages.values())),
        'groups': groups,
        'pages': list(pages.values()),
        'artworkRequests': [value for key, value in sorted(panels.artwork.items()) if key not in pages],
        'nativeSidebarCapture': {'method': 'shipped-Lua-static-menu-handlers', 'panelsByLayout': dict(panels.counts)},
        'limitations': [
            'Population runs in menu context with the shipped Lua. Within-group alphabetical order uses text keys.',
            'Sidebar panels execute shipped article handlers in static/menu context. Live-player calculations are not simulated.',
        ],
    }


def capture_groups(lua, count):
    """Run shipped list handlers to retain native heading IDs, names and order."""
    groups = {}
    for category in range(1, count + 1):
        rows = []
        for _, heading in sorted(lua.globals().begin_native_list(category).items()):
            name = heading.ListHeadingLabel.text
            match = re.fullmatch(r'\[ICON_(?:PLUS|MINUS)\]\s*\{?(TXT_KEY_\w+)\}?', name)
            if not match:
                raise ValueError(f'Unrecognized native V heading: {name}')
            rows.append({'id': heading.ListHeadingButton.articleID, 'name': match[1]})
        if len({row['id'] for row in rows}) != len(rows):
            raise ValueError('Duplicate native V heading ID')
        groups[SECTIONS[category - 1]] = rows
    return groups


def export_localization(texts, inventory, output):
    keys, report = text_coverage(inventory, texts)
    for language, translations in texts.items():
        write_json(output / f'{language}.json', {key: translations[key] for key in sorted(keys) if key in translations})
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', required=True, type=Path)
    parser.add_argument('--assets', required=True, type=Path, help='Contents/Assets of the installed app')
    parser.add_argument('--profile', required=True, choices=PROFILES)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('--base-localization', type=Path, action='append', default=[], help='Verified Base language archive; repeat for each captured Steam language')
    args = parser.parse_args()
    manifest = verify(args.snapshot)
    if manifest.get('game') != 'civ5':
        parser.error('Expected a Civilization V capture')
    if args.output.exists():
        parser.error('Output directory already exists')

    cache = args.snapshot / 'cache'
    assets = args.assets / 'Assets'
    screen = assets / (PROFILES[args.profile] + 'UI/Civilopedia/CivilopediaScreen.lua')
    icon_support = assets / 'UI/IconSupport.lua'
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.civ5-', dir=args.output.parent) as tmp:
        stage = Path(tmp) / 'candidate'
        stage.mkdir()
        texts, replay = load_text(cache, args.assets)
        supplements = apply_base_localization(texts, cache, args.base_localization, manifest['steamBuildId'])
        with closing(connect(cache / GAMES['civ5']['gameplay'])) as db:
            # Detect mismatched expansion databases using populated gameplay markers.
            marker = db.execute("SELECT 1 FROM Units WHERE Type = 'UNIT_ARCHAEOLOGIST'").fetchone()
            religion_table = db.execute("SELECT 1 FROM sqlite_master WHERE name = 'Religions'").fetchone()
            religion = religion_table and db.execute("SELECT 1 FROM Religions WHERE Type <> 'RELIGION_PANTHEON' LIMIT 1").fetchone()
            observed = 'brave-new-world' if marker else 'gods-and-kings' if religion else 'base'
            if observed != args.profile:
                parser.error(f'Snapshot gameplay markers indicate {observed}, expected {args.profile}')
            inventory = build_inventory(db, screen, icon_support, texts['en_US'])
        locales = stage / 'locales'
        locales.mkdir()
        coverage = export_localization(texts, inventory, locales)
        required_keys, _ = text_coverage(inventory, texts)
        icon_sources = [json.dumps(inventory['pages'])] + [language[key]['text'] for language in texts.values() for key in required_keys if key in language]
        inventory['inlineIcons'] = sorted({name for source in icon_sources for name in re.findall(r'\[(ICON_\w+)\]', source)})
        write_json(stage / 'inventory.json', inventory)
        write_json(stage / 'localization-report.json', coverage)
        write_json(stage / 'manifest.json', {
            'schemaVersion': 1, 'kind': 'private-civ5-pilot', 'game': 'civ5', 'profile': args.profile,
            'steamBuildId': manifest['steamBuildId'],
            'snapshot': file_record(args.snapshot / 'manifest.json', 'manifest.json'),
            'localizationReplay': replay,
            'localizationSupplements': supplements,
            'panelBridge': [file_record(ROOT / name, name) for name in ('tools/data/civ5/panels.py', 'tools/data/civ5/panels.lua')],
            'nativeSources': [file_record(path, str(path.relative_to(assets))) for path in (screen, screen.with_suffix('.xml'), icon_support)],
            'files': [file_record(path, str(path.relative_to(stage))) for path in sorted(stage.rglob('*.json'))],
        })
        stage.rename(args.output)
    print(f"{inventory['pageCount']} articles in {inventory['sectionCount']} categories, {len(coverage['locales'])} locales")


if __name__ == '__main__':
    main()
