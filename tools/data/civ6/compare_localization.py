"""Compare a replayed VI candidate's referenced text against a new game cache."""
import argparse
import json
from pathlib import Path
import sqlite3

from tools.data.capture.snapshots import verify

FIELDS = ('Text', 'Gender', 'Plurality')
DATABASE = 'DebugLocalization.sqlite'


def compare(candidate, snapshot_path):
    snapshot = verify(snapshot_path)
    original = json.loads((candidate / 'capture-provenance.json').read_text())['capture']
    if snapshot['game'] != 'civ6' or snapshot['profile']['ruleset'] != original['profile']['ruleset']:
        raise ValueError('Comparison requires a Civ VI capture of the same ruleset')
    if not snapshot['steamBuildId'] or snapshot['steamBuildId'] != original['steamBuildId']:
        raise ValueError('Comparison requires the same recorded Steam build')
    if snapshot['capturedAt'] <= original['capturedAt']:
        raise ValueError('Comparison requires a newer capture')

    content = json.loads((candidate / 'content.json').read_text())
    inventory = json.loads((snapshot_path / 'inventory.json').read_text())
    previous_pages = {entry['key'] for entry in content['entries']}
    fresh_pages = {entry['key'] for entry in inventory['pages']}
    previous_loads = json.loads((candidate / 'localization-replay.json').read_text())['loads']
    previous_components = {load['component'] for load in previous_loads}
    fresh_evidence = json.loads((snapshot_path / 'component-evidence.json').read_text())
    fresh_components = {value.removesuffix(' (UpdateText)') for value in fresh_evidence['appliedComponents']
                        if value.endswith(' (UpdateText)')}
    keys = json.loads((candidate / 'localization-coverage.json').read_text())['referencedKeys']
    result = {
        'ruleset': content['ruleset'],
        'steamBuildId': snapshot['steamBuildId'],
        'capturedAt': snapshot['capturedAt'],
        'cacheBytesChanged': snapshot['sourceHashes'][DATABASE] != original['sourceHashes'][DATABASE],
        'localizationComponents': {'added': sorted(fresh_components - previous_components),
                                   'removed': sorted(previous_components - fresh_components)},
        'sourceModifiedAt': snapshot.get('sourceModifiedAt'),
        'pageInventory': {'added': sorted(fresh_pages - previous_pages), 'removed': sorted(previous_pages - fresh_pages)},
        'locales': {},
    }
    db_path = snapshot_path / 'cache' / DATABASE
    with sqlite3.connect(db_path.resolve().as_uri() + '?mode=ro', uri=True) as db:
        for locale in content['locales']:
            language = locale['id']
            replay = json.loads((candidate / 'translations' / f'{language}.json').read_text())['entries']
            native = {tag: dict(zip(FIELDS, values)) for tag, *values in db.execute(
                'SELECT Tag, Text, Gender, Plurality FROM LocalizedText WHERE Language = ?', (language,))}
            missing = []
            differences = {}
            for key in keys:
                if not (native.get(key, {}).get('Text') or '').strip():
                    missing.append(key)
                    continue
                fields = [field for field in FIELDS if replay.get(key, {}).get(field) != native[key][field]]
                if fields:
                    differences[key] = fields
            result['locales'][language] = {'equal': len(keys) - len(missing) - len(differences),
                                           'missingFromGameCache': missing, 'differentFields': differences}
    return result


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('candidate', 'snapshot', 'output'):
        parser.add_argument(f'--{name}', type=Path, required=True)
    args = parser.parse_args()
    result = compare(args.candidate / 'data', args.snapshot)
    with args.output.open('x') as file:
        json.dump(result, file, indent=2)
        file.write('\n')
    print('Compared', len(result['locales']), 'locales. Game cache bytes changed:', result['cacheBytesChanged'])
