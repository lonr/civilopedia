#!/usr/bin/env python3
"""Build a private Civilization VII pilot from three verified Age captures."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
import json
from pathlib import Path
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from tools.data.shared.localization_xml import FIELDS, operations
from tools.data.capture.snapshots import ROOT, connect, file_record, verify, write_json

AGES = ('AGE_ANTIQUITY', 'AGE_EXPLORATION', 'AGE_MODERN')
MODEL = 'Base/modules/base-standard/ui/civilopedia/model-civilopedia.js'
SIDEBAR = 'Base/modules/base-standard/ui/civilopedia/civilopedia-sidebar-panels.js'
SCREEN = 'Base/modules/base-standard/ui/civilopedia/screen-civilopedia.js'
TEXT_PROVIDER = 'Base/modules/core/ui/utilities/utilities-core-textprovider.js'
NAMESPACE = {'m': 'ModInfo'}


def action_order(log, age):
    load = log[log.rfind('Start Age: '):]
    if not load.startswith(f'Start Age: {age} ('):
        raise ValueError(f'Last logged Age does not match {age}')
    lines = [line.partition(']\t')[2] for line in load.splitlines()[1:]]
    start = lines.index('Target in-game actions (in order of application):')
    end = lines.index('Game content needs to change to match target config.', start)
    lines.index('Applied all components of enabled mods.', end)
    module = None
    for line in lines[start + 1:end]:
        action = re.fullmatch(r' \* (\S+)', line)
        if action and module:
            yield module, action[1]
        else:
            owner = re.fullmatch(r'(\S+) \(.*\)', line)
            if owner is None:
                raise ValueError(f'Unrecognized action sequence line: {line}')
            module = owner[1]


def replay(assets, actions, cache):
    manifests = {}
    for path in sorted(assets.rglob('*.modinfo')):
        root = ET.parse(path).getroot()
        if root.tag != '{ModInfo}Mod':
            continue
        module = root.attrib['id']
        if module in manifests:
            raise ValueError(f'Duplicate installed module {module}')
        groups = {group.attrib['id']: group for group in
                  root.findall('m:ActionGroups/m:ActionGroup', NAMESPACE) if group.get('scope') == 'game'}
        manifests[module] = path, groups
    translations = defaultdict(dict)
    sources, skipped = [], []
    operations_count = Counter()
    for module, action in actions:
        path, groups = manifests[module]
        group = groups[action]
        for item in group.findall('m:Actions/m:UpdateText/m:Item', NAMESPACE):
            relative = (item.text or '').strip()
            source = (path.parent / relative).resolve()
            if not source.is_relative_to(assets):
                raise ValueError(f'Localization source escapes installation: {relative}')
            record = {'module': module, 'action': action, 'path': source.relative_to(assets).as_posix()}
            if set(item.attrib) - {'locale'}:
                skipped.append({**record, 'reason': 'platform-or-ecosystem-condition', 'conditions': item.attrib})
                continue
            if not source.is_file():
                skipped.append({**record, 'reason': 'file-unavailable'})
                continue
            try:
                changes = list(operations(source.read_bytes(), root_tags=('Database',), civ7_xml=True))
            except (ValueError, ET.ParseError) as error:
                skipped.append({**record, 'reason': str(error)})
                continue
            sources.append({**record, **file_record(source, record['path'])})
            for kind, language, tag, value in changes:
                operations_count[kind] += 1
                if kind == 'Delete':
                    for dictionary in ([translations[language]] if language else translations.values()):
                        dictionary.pop(tag, None)
                elif kind == 'Replace':
                    translations[language][tag] = value
                else:
                    translations[language].setdefault(tag, value)
    cache_comparison = defaultdict(Counter)
    with closing(connect(cache)) as db:
        for language, tag, *fields in db.execute('SELECT Language, Tag, Text, Gender, Plurality FROM LocalizedText'):
            value = dict(zip(FIELDS, fields))
            replayed = translations[language].get(tag)
            status = 'cacheOnly' if replayed is None else 'match' if value['Text'] == replayed['Text'] else 'textDiffers'
            cache_comparison[language][status] += 1
            # Preserve the engine's observed values in the languages it populated.
            translations[language][tag] = value
    return translations, {
        'actionOrder': actions, 'sources': sources, 'skipped': skipped,
        'moduleManifests': [file_record(manifests[module][0], str(manifests[module][0].relative_to(assets)))
                            for module in dict.fromkeys(module for module, _ in actions)],
        'operations': operations_count, 'cacheComparison': cache_comparison,
    }


def text_keys(model):
    keys = {section['name'] for section in model['sections']}
    keys.update(group['name'] for group in model['groups'])
    def expression_keys(value):
        if isinstance(value, dict):
            return {value['key'], *(arg for arg in value['args'] if isinstance(arg, str))}
        return {value} if isinstance(value, str) else set()

    for page in model['pages']:
        for box in page['sidebar']:
            keys.add(box.get('title'))
            for row in box['rows']:
                keys.update(expression_keys(row.get('label')))
                keys.update(expression_keys(row.get('value')))
        if page['unitFacts']:
            keys.update(('LOC_PEDIA_SIDEBAR_TRAITS', 'LOC_UNIT_INFO_RANGE',
                         'LOC_COMBAT_PREVIEW_MELEE_STRENGTH', 'LOC_COMBAT_PREVIEW_RANGED_STRENGTH',
                         'LOC_COMBAT_PREVIEW_BOMBARD_STRENGTH', 'LOC_PEDIA_SIDEBAR_UNIT_MOVE_RANGE',
                         'LOC_PEDIA_SIDEBAR_UNIT_SIGHT_RANGE', 'LOC_UI_TECH_TREE_HEX_COST', 'LOC_TERM_BASE_COST',
                         'LOC_UI_PRODUCTION_MAINTENANCE', 'LOC_PEDIA_SIDEBAR_REQUIRES',
                         'LOC_PEDIA_SIDEBAR_UPGRADES_TO', 'LOC_PEDIA_SIDEBAR_UPGRADE_FROM'))
        keys.update(page[field] for field in ('title', 'tab', 'subtitle'))
        if page['tier'] is not None:
            keys.add('LOC_CIVILOPEDIA_UNIT_NAME_WITH_TIER')
        if page['quote']:
            keys.update((page['quote']['text'], page['quote']['author']))
        if page['unitFacts']:
            keys.update(row['name'] for row in page['unitFacts']['requirements'])
        for chapter in page['chapters']:
            keys.add(chapter['title'])
            keys.update(chapter['text'])
    return {key for key in keys if key and key.startswith('LOC_')}


def expand_text_keys(required, translations):
    keys = set(required)
    pending = list(keys)
    while pending:
        key = pending.pop()
        for strings in translations.values():
            text = strings.get(key, {}).get('Text') or ''
            for nested in re.findall(r'\{(LOC_[A-Za-z0-9_]+)(?=[}:\s])', text):
                if nested not in keys:
                    keys.add(nested)
                    pending.append(nested)
    return keys


def export_age(snapshot, stage, assets, manifest):
    age = manifest['profile']['age']
    cache = snapshot / 'cache'
    log = (snapshot / 'Modding.log').read_text()
    translations, replay_report = replay(assets, list(action_order(log, age)), cache / 'localization-copy.sqlite')
    stage.mkdir()
    write_json(stage / 'localization-replay.json', replay_report)
    english = stage / 'english-input.json'
    write_json(english, translations['en_US'])
    native = json.loads(subprocess.check_output([
        'node', str(ROOT / 'tools/data/civ7/native.mjs'), str(cache), str(assets / MODEL), str(english), age,
    ]))
    english.unlink()

    raw_keys = {page['key'] for page in json.loads((snapshot / 'inventory.json').read_text())['pages']}
    models = {setting: native[setting] for setting in ('withSSO', 'withoutSSO')}
    for setting, model in models.items():
        keys = {page['key'] for page in model['pages']}
        model['excludedFromDatabaseInventory'] = sorted(raw_keys - keys)
        model['addedToDatabaseInventory'] = sorted(keys - raw_keys)
    required = expand_text_keys(set.union(*(text_keys(model) for model in models.values())), translations)
    locales = stage / 'locales'
    locales.mkdir()
    coverage = {}
    for locale, strings in sorted(translations.items()):
        dictionary = {key: strings[key] for key in sorted(required) if (strings.get(key, {}).get('Text') or '').strip()}
        write_json(locales / f'{locale}.json', dictionary)
        coverage[locale] = {'resolved': len(dictionary), 'missingKeys': sorted(required - dictionary.keys())}
    write_json(stage / 'localization-report.json', {'requiredKeys': len(required), 'locales': coverage})
    write_json(stage / 'inventory.json', native)
    return native


def combined(exports, setting):
    variants = defaultdict(dict)
    for age, export in exports.items():
        for page in export[setting]['pages']:
            variants[page['key']][age] = page
    return {
        'countsByAge': {age: len(export[setting]['pages']) for age, export in exports.items()},
        'distinctArticles': len(variants),
        'sharedAcrossAllAges': sum(len(value) == len(AGES) for value in variants.values()),
        'sharedWithDifferentExportedFields': sum(
            len({json.dumps(page, sort_keys=True) for page in value.values()}) > 1 for value in variants.values()
        ),
        'articles': {key: list(value) for key, value in sorted(variants.items())},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    parser.add_argument('snapshots', nargs=3, type=Path)
    args = parser.parse_args()
    assets = args.assets.resolve()
    snapshots = {}
    for snapshot in args.snapshots:
        manifest = verify(snapshot)
        if manifest.get('game') != 'civ7':
            parser.error(f'Expected a Civilization VII capture: {snapshot}')
        snapshots[manifest['profile']['age']] = snapshot, manifest
    builds = {manifest['steamBuildId'] for _, manifest in snapshots.values()}
    if set(snapshots) != set(AGES) or len(builds) != 1 or None in builds:
        parser.error('Expected one verified snapshot for each Age on the same Steam build')
    if args.output.exists():
        parser.error('Output directory already exists')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.civ7-', dir=args.output.parent) as tmp:
        stage = Path(tmp) / 'candidate'
        stage.mkdir()
        exports = {age: export_age(snapshots[age][0], stage / age, assets, snapshots[age][1]) for age in AGES}
        report = {setting: combined(exports, setting) for setting in ('withSSO', 'withoutSSO')}
        write_json(stage / 'combined-inventory.json', report)
        write_json(stage / 'manifest.json', {
            'schemaVersion': 1, 'kind': 'private-civ7-pilot', 'game': 'civ7', 'steamBuildId': builds.pop(),
            'snapshots': {age: file_record(snapshots[age][0] / 'manifest.json', 'manifest.json') for age in AGES},
            'nativeModel': file_record(assets / MODEL, MODEL),
            'nativeSidebarSources': [file_record(assets / path, path) for path in (SCREEN, SIDEBAR, TEXT_PROVIDER)],
            'files': [file_record(path, str(path.relative_to(stage))) for path in sorted(stage.rglob('*.json'))],
        })
        stage.rename(args.output)
    for setting, result in report.items():
        print(setting, result['countsByAge'], result['distinctArticles'], 'distinct articles')


if __name__ == '__main__':
    main()
