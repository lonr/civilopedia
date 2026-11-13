#!/usr/bin/env python3
"""Replay native static sidebar handlers and independently audit resource panels."""
import argparse
from contextlib import closing
import importlib.util
import json
from pathlib import Path

from civ5_content import load_text, apply_base_localization
from civ5_panels import NativePanels
from snapshots import ROOT, connect, verify, write_json

spec = importlib.util.spec_from_file_location('civ5_pilot', ROOT / 'tools/civ5-pilot.py')
pilot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pilot)
CAPTURES = {'base': 'civ5-base-2026-11-06', 'gods-and-kings': 'civ5-gods-and-kings-2026-11-06', 'brave-new-world': 'civ5-observed-2026-11-06'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', type=Path, required=True)
    parser.add_argument('--bundle', type=Path, default=ROOT / 'data/civ5')
    parser.add_argument('--output', type=Path, default=ROOT / 'artifacts/research/civ5-native-panels.json')
    args = parser.parse_args()
    report = {}
    for profile, capture_name in CAPTURES.items():
        snapshot = ROOT / 'artifacts/snapshots' / capture_name
        verify(snapshot)
        manifest = verify(args.bundle / profile)
        inventory = json.loads((args.bundle / profile / 'inventory.json').read_text())
        texts, _ = load_text(snapshot / 'cache', args.assets)
        apply_base_localization(texts, snapshot / 'cache', [ROOT / 'artifacts/localization' / row['archive'] for row in manifest.get('localizationSupplements', [])], manifest['steamBuildId'])
        panels = NativePanels(texts['en_US'])
        screen = args.assets / 'Assets' / (pilot.PROFILES[profile] + 'UI/Civilopedia/CivilopediaScreen.lua')
        exported = {page['key']: page for page in inventory['pages']}
        seen, groups, resource_count, link_count = set(), 0, 0, 0
        with closing(connect(snapshot / 'cache/Civ5DebugDatabase.db')) as db:
            lua, (count, lists, categories) = pilot.run_native(db, screen, args.assets / 'Assets/UI/IconSupport.lua', panels.configure)
            panels.install(categories, screen.with_suffix('.xml'))
            for category in range(2, count + 1):
                section = pilot.SECTIONS[category - 1]
                for group, articles in sorted(lists[category].items()):
                    for index, native in sorted((key, value) for key, value in articles.items() if isinstance(key, int)):
                        table, row = pilot.article_source(db, section, native.entryID)
                        key = section + '/' + row['Type']
                        if key in seen:
                            continue
                        seen.add(key)
                        page = {'layout': table}
                        panels.capture(page, category, native.entryID, db, pilot.article_source, pilot.SECTIONS)
                        assert page['nativeSidebar'] == exported[key]['nativeSidebar'], key
                        assert page['nativeExpressions'] == exported[key]['nativeExpressions'], key
                        groups += len(page['nativeSidebar'])
                        link_count += sum(len(item.get('links', [])) for box in page['nativeSidebar'] for item in box['rows'])
                        if table != 'Resources':
                            continue
                        resource_count += 1
                        boxes = {box['id']: box for box in page['nativeSidebar']}
                        yields = list(db.execute('SELECT Resource_YieldChanges.Yield, Yields.IconString FROM Resource_YieldChanges JOIN Yields ON Yields.Type = YieldType WHERE ResourceType = ? ORDER BY Resource_YieldChanges.rowid', (row['Type'],)))
                        expected = ''.join(('+' if value['Yield'] > 0 else '') + str(value['Yield']) + value['IconString'] + ' ' for value in yields) if yields else '{TXT_KEY_PEDIA_NO_YIELD}'
                        assert boxes['YieldFrame']['rows'] == [{'text': expected}], key
                        terrains = ['terrain/' + value[0] for value in db.execute('SELECT FeatureType FROM Resource_FeatureBooleans WHERE ResourceType=? ORDER BY rowid', (row['Type'],))]
                        terrains += ['terrain/' + value[0] for value in db.execute('SELECT TerrainType FROM Resource_TerrainBooleans WHERE ResourceType=? ORDER BY rowid', (row['Type'],))]
                        if row['Hills'] and 'terrain/TERRAIN_HILL' not in terrains:
                            terrains.append('terrain/TERRAIN_HILL')
                        actual = [link['target'] for item in boxes.get('ResourcesFoundFrame', {}).get('rows', []) for link in item.get('links', [])]
                        assert actual == terrains, key
                        improvements = ['improvements/' + value[0] for value in db.execute('SELECT ImprovementType FROM Improvement_ResourceTypes WHERE ResourceType=? ORDER BY rowid', (row['Type'],))]
                        actual = [link['target'] for item in boxes.get('ImprovementsFrame', {}).get('rows', []) for link in item.get('links', [])]
                        assert actual == improvements, key
                        if row['Type'] == 'RESOURCE_GEMS':
                            assert expected == '+3[ICON_GOLD] '
                            assert len(terrains) == 6
                            assert improvements == ['improvements/IMPROVEMENT_MINE']
            assert seen == {page['key'] for page in inventory['pages'] if page['layout'] != 'FrontPage'}
        report[profile] = {'articlesReplayed': len(seen), 'visiblePanels': groups, 'linkedEntries': link_count, 'resourcesComparedWithSQL': resource_count, 'gems': {'gold': 3, 'environments': 6, 'improvedBy': 'IMPROVEMENT_MINE'}}
    write_json(args.output, report)
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
