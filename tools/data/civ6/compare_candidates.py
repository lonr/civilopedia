"""Compare exported Civilopedia fields from two captured Civ VI profiles."""
import argparse
from collections import Counter
import json
from pathlib import Path

from tools.data.capture.snapshots import compare

ARTICLE_FIELDS = ('name', 'group', 'layout', 'chapters', 'quotes', 'nativeSidebar')


def read(path):
    return json.loads(path.read_text())


def compare_candidates(before, after):
    old_data, new_data = before / 'data', after / 'data'
    old_capture = read(old_data / 'capture-provenance.json')['capture']
    new_capture = read(new_data / 'capture-provenance.json')['capture']
    build = old_capture['steamBuildId']
    if old_capture['game'] != 'civ6' or new_capture['game'] != 'civ6' or not build or build != new_capture['steamBuildId']:
        raise ValueError('Comparison requires two Civ VI candidates from the same recorded Steam build')

    old_content = read(old_data / 'content.json')
    new_content = read(new_data / 'content.json')
    old_entries = {entry['key']: entry for entry in old_content['entries']}
    new_entries = {entry['key']: entry for entry in new_content['entries']}
    routes = compare(old_data / 'content.json', new_data / 'content.json')
    pairs = {key: key for key in old_entries.keys() & new_entries.keys()}
    pairs.update((move['from'], move['to']) for move in routes['movedEntities'])
    changed = []
    for old, new in sorted(pairs.items()):
        fields = [field for field in ARTICLE_FIELDS if old_entries[old].get(field) != new_entries[new].get(field)]
        if fields:
            changed.append({'before': old, 'after': new, 'changedFields': fields})

    common_keys = set(read(old_data / 'localization-coverage.json')['referencedKeys'])
    common_keys.intersection_update(read(new_data / 'localization-coverage.json')['referencedKeys'])
    common_locales = {locale['id'] for locale in old_content['locales']} & {locale['id'] for locale in new_content['locales']}
    locale_comparison = {}
    for locale in sorted(common_locales):
        old_rows = read(old_data / 'translations' / f'{locale}.json')['entries']
        new_rows = read(new_data / 'translations' / f'{locale}.json')['entries']
        locale_comparison[locale] = sorted(key for key in common_keys
                                           if old_rows.get(key, {}).get('Text') != new_rows.get(key, {}).get('Text'))
    routes.pop('limitations')
    return {
        'steamBuildId': build,
        'before': {'candidate': before.name, 'ruleset': old_content['ruleset']},
        'after': {'candidate': after.name, 'ruleset': new_content['ruleset']},
        **routes,
        'matchedEntries': len(pairs),
        'changedEntries': changed,
        'changedFieldCounts': dict(Counter(field for row in changed for field in row['changedFields'])),
        'localization': {'sharedKeyCount': len(common_keys), 'changedTextKeysByLocale': locale_comparison},
        'limitations': [
            'Field changes can include route references and differences between native layout implementations.',
            'Text comparison covers shared audited keys. Results do not assign changes to individual packs or validate the live UI.',
        ],
    }


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('before', 'after', 'output'):
        parser.add_argument(f'--{name}', type=Path, required=True)
    args = parser.parse_args()
    result = compare_candidates(args.before, args.after)
    with args.output.open('x') as file:
        json.dump(result, file, indent=2)
        file.write('\n')
    print(f"{result['beforePages']} → {result['afterPages']} pages. "
          f"{len(result['changedEntries'])} of {result['matchedEntries']} matched articles changed.")
