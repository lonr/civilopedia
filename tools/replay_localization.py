"""Replay the installed VI localization files observed in a captured gameplay load."""
import hashlib
import json
import re
import sqlite3
import sys
from collections import Counter, defaultdict
from pathlib import Path, PurePosixPath
import xml.etree.ElementTree as ET

from snapshots import component_evidence

FIELDS = ('Text', 'Gender', 'Plurality')
ENGLISH_TABLES = {'EnglishText', 'BaseGameText', 'FrontEndText'}


def logged_loads(log, action_type="UpdateText", loader="LocalizedText"):
    start = log.rfind('Target Mods (in no particular order):')
    end = log.find('Applied all components of enabled mods.', start)
    if start < 0 or end < 0:
        raise ValueError('Expected a completed gameplay component sequence')
    component = None
    loads = []
    for line in log[start:end].splitlines():
        message = line.partition('] ')[2].strip()
        action = re.fullmatch(r'Applying Component - (.+) \((.+)\)', message)
        if action:
            component = action[1] if action[2] == action_type else None
        elif component and message.startswith(f'{loader} - Loading '):
            loads.append({'component': component, 'file': message.removeprefix(f'{loader} - Loading ')})
        elif component and message.startswith((f'Warning: {loader} - Failed', f'Warning: {loader} - Error')):
            if not loads or loads[-1]['component'] != component:
                raise ValueError(f'Cannot associate {action_type} failure with a file in {component}')
            loads[-1]['status'] = 'failed-in-game-log'
        elif component and ('rollback' in message.lower() or 'rolled back' in message.lower()):
            raise ValueError(f'Cannot replay rolled back {action_type} component {component}')
    if not loads:
        raise ValueError(f'No gameplay {action_type} loads found')
    return loads


def component_sources(assets, targets, action_type="UpdateText"):
    owners = defaultdict(list)
    for manifest in sorted((assets / 'DLC').rglob('*.modinfo')):
        mod = ET.parse(manifest).getroot()
        package = mod.get('id', '').strip('{}').lower()
        if package not in targets:
            continue
        for action in mod.findall(f'./InGameActions/{action_type}'):
            for file in action.findall('File'):
                owners[action.get('id'), (file.text or '').strip()].append((package, manifest))
    return owners


def operations(contents, root_tags=('GameData', 'GameInfo'), *, civ7_xml=False):
    root = ET.fromstring(contents)
    if root.tag not in root_tags:
        raise ValueError(f'Unsupported localization root {root.tag}')
    for table in root:
        if table.tag not in ENGLISH_TABLES | {'LocalizedText'}:
            raise ValueError(f'Unsupported localization table {table.tag}')
        for row in table:
            if row.tag not in {'Row', 'Replace', 'Delete'}:
                raise ValueError(f'Unsupported localization operation {row.tag}')
            if civ7_xml and 'Tag' not in row.attrib and 'tag' in row.attrib:
                row.set('Tag', row.attrib.pop('tag'))
            tag = row.get('Tag')
            language = 'en_US' if table.tag in ENGLISH_TABLES else row.get('Language')
            attributes = {'Tag'} | ({'Language'} if table.tag == 'LocalizedText' else set())
            if row.tag != 'Delete':
                attributes.update(FIELDS)
            if not tag or (row.tag != 'Delete' and not language) or set(row.attrib) - attributes:
                raise ValueError(f'Unsupported attributes for {row.tag} in {table.tag}')
            nil_fields = {child.tag for child in row if civ7_xml and
                          child.attrib == {'{xsi}nil': 'true'} and not child.text and not len(child)}
            if any(child.tag not in FIELDS or row.tag == 'Delete' or len(child) or
                   (child.attrib and child.tag not in nil_fields) for child in row):
                raise ValueError(f'Unsupported child fields for {row.tag} in {table.tag}')
            value = None if row.tag == 'Delete' else {
                field: None if field in nil_fields else row.get(field, row.findtext(field))
                for field in FIELDS
            }
            yield row.tag, language, tag, value


def replay(assets, log, cache):
    loads = logged_loads(log)
    targets = {item['id'].strip('{}').lower() for item in component_evidence(log)['targetPackages']}
    owners = component_sources(assets, targets)
    with sqlite3.connect(cache.resolve().as_uri() + '?mode=ro', uri=True) as db:
        locales = [row[0] for row in db.execute('SELECT Locale FROM Languages ORDER BY Locale')]
        # English aliases in the cache schema insert into LocalizedText. Preserve
        # existing rows on insert collisions and report any conflicting values.
        seed = {(language, tag): dict(zip(FIELDS, fields)) for language, tag, *fields in
                db.execute('SELECT Language, Tag, Text, Gender, Plurality FROM LocalizedText')}
    patch = {locale: {} for locale in locales}
    counts = Counter()
    conflicting_inserts = []
    for load in loads:
        file = PurePosixPath(load['file'])
        candidates = owners[load['component'], load['file']]
        if file.is_absolute() or '..' in file.parts or len(candidates) != 1:
            load.setdefault('status', 'unresolved-owner')
            continue
        package, manifest = candidates[0]
        load.update(package=package, manifest=manifest.relative_to(assets).as_posix())
        if 'status' in load:
            continue
        source = manifest.parent / file
        if not source.is_file() or not source.resolve().is_relative_to(manifest.parent.resolve()):
            load['status'] = 'unavailable-file'
            continue
        contents = source.read_bytes()
        load['sha256'] = hashlib.sha256(contents).hexdigest()
        try:
            # Validate the whole file before applying any mutations.
            changes = list(operations(contents))
        except (ValueError, ET.ParseError) as error:
            load.update(status='unsupported-file', detail=str(error))
            continue
        load['status'] = 'replayed'
        for action, language, tag, value in changes:
            counts[action] += 1
            for locale in (locales if language is None else [language]):
                if locale not in patch:
                    counts['ignoredUnknownLocale'] += 1
                    continue
                existing = patch[locale].get(tag, seed.get((locale, tag)))
                if action == 'Row' and existing is not None:
                    if existing != value:
                        conflicting_inserts.append({'locale': locale, 'tag': tag, 'file': load['file']})
                    continue
                patch[locale][tag] = value

    for locale, changes in patch.items():
        patch[locale] = {tag: value for tag, value in changes.items() if value != seed.get((locale, tag))}
    report = {
        'schemaVersion': 1,
        'strategy': 'Replay logged in-game UpdateText files over the captured localization cache',
        'loads': loads,
        'sourceCounts': dict(Counter(load['status'] for load in loads)),
        'operations': dict(counts),
        'conflictingInserts': conflicting_inserts,
        'changedRowsByLocale': {locale: len(changes) for locale, changes in patch.items()},
    }
    return patch, report


if __name__ == '__main__':
    assets, log, cache, output = map(Path, sys.argv[1:])
    patch, report = replay(assets, log.read_text(errors='replace'), cache)
    (output / 'localization-replay.json').write_text(json.dumps(report, indent=2) + '\n')
    print(json.dumps(patch, ensure_ascii=False))
