#!/usr/bin/env python3
"""Audit installed V prose, localization and portraits against verified captures."""
import argparse
from collections import Counter
from contextlib import closing
import json
from pathlib import Path

from tools.data.civ5.content import coverage, LOCALES, read_base_text
from tools.data.capture.snapshots import verify, connect, file_record, write_json

PROFILES = {'base': 'civ5-base-2026-11-06', 'gods-and-kings': 'civ5-gods-and-kings-2026-11-06', 'brave-new-world': 'civ5-observed-2026-11-06'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--captures', required=True, type=Path, help='Verified native capture exports and artwork evidence')
    parser.add_argument('--snapshots', type=Path, default=Path('artifacts/snapshots'))
    parser.add_argument('--decode-artwork', action='store_true', help='Verify every sprite crop against its individual portrait; requires Pillow')
    parser.add_argument('--localization-root', type=Path, default=Path('artifacts/localization'))
    parser.add_argument('--assets', type=Path, help='Optional installed Contents/Assets for missing Base locale evidence')
    parser.add_argument('--output', type=Path, default=Path('artifacts/research/civ5-coverage.json'))
    args = parser.parse_args()
    if args.decode_artwork:
        from PIL import Image
        from functools import lru_cache
        @lru_cache(maxsize=8)
        def sheet(path):
            with Image.open(path) as image:
                return image.convert('RGBA')
    artwork = json.loads((args.captures / 'artwork-report.json').read_text())
    artwork_audits = json.loads((args.captures / 'artwork-coverage.json').read_text())
    report = {'status': 'preview', 'publishable': False, 'profiles': {}}
    for profile, capture in PROFILES.items():
        directory = args.captures / profile
        manifest = verify(directory)
        snapshot = args.snapshots / capture
        verify(snapshot)
        assert manifest['snapshot'] == file_record(snapshot / 'manifest.json', 'manifest.json')
        inventory = json.loads((directory / 'inventory.json').read_text())
        assert len(inventory['pages']) == inventory['pageCount']
        texts = {locale: json.loads((directory / 'locales' / (locale + '.json')).read_text()) for locale in LOCALES}
        supplement_checks = []
        for source in manifest.get('localizationSupplements', []):
            archive = args.localization_root / source['archive']
            source_manifest = verify(archive)
            assert file_record(archive / 'manifest.json', 'manifest.json') == source['manifest']
            assert source_manifest['steamBuildId'] == manifest['steamBuildId']
            with closing(connect(snapshot / 'cache/Localization-BaseGame.db')) as db:
                assert read_base_text(db, 'en_US') == json.loads((archive / 'base-english.json').read_text())
            base = json.loads((archive / 'base-text.json').read_text())
            with closing(connect(snapshot / 'cache/Localization-Merged.db')) as db:
                original = read_base_text(db, source['locale'])
            supplemented, retained = 0, 0
            for key, value in texts[source['locale']].items():
                expected = original.get(key, base.get(key))
                assert value == expected, (profile, source['locale'], key)
                if key in original:
                    retained += 1
                else:
                    supplemented += 1
            supplement_checks.append({'archive': source['archive'], 'locale': source['locale'],
                                      'checkedRequiredRows': supplemented + retained,
                                      'baseRowsAdded': supplemented, 'profileRowsPreserved': retained})
        _, text_report = coverage(inventory, texts)
        assert text_report == json.loads((directory / 'localization-report.json').read_text())
        assert not text_report['locales']['en_US']['missingKeys'], 'Unresolved English text'
        numbered, checked_fields, blank = 0, 0, []
        with closing(connect(snapshot / 'cache/Civ5DebugDatabase.db')) as db:
            for page in inventory['pages']:
                if page['layout'] == 'FrontPage':
                    continue
                row = db.execute(f'SELECT * FROM "{page["layout"]}" WHERE Type = ?', (page['id'],)).fetchone()
                assert row is not None, page['key']
                for field, value in {**page['textFields'], **page['staticFacts']}.items():
                    assert row[field] == value, (page['key'], field)
                    checked_fields += 1
                prefix = row['CivilopediaTag'] if 'CivilopediaTag' in row.keys() else None
                if prefix:
                    expected = []
                    index = 1
                    while f'{prefix}_HEADING_{index}' in texts['en_US'] and f'{prefix}_TEXT_{index}' in texts['en_US']:
                        expected.append((f'{prefix}_HEADING_{index}', f'{prefix}_TEXT_{index}'))
                        index += 1
                    actual = [(chapter['title'], paragraph) for chapter in page['chapters'] for paragraph in chapter['paragraphs'] if isinstance(paragraph, str) and paragraph.startswith(prefix + '_TEXT_')]
                    assert actual == expected, page['key']
                    numbered += len(expected)
                if not page['chapters']:
                    blank.append(page['key'])
        checked_sheets = set()
        for key, row in sorted(artwork.items(), key=lambda item: item[1].get('sprite', {}).get('image', {}).get('path', item[0])):
            if not key.startswith(profile + '/'):
                continue
            assert row['profile'] == profile
            image = args.captures / 'portraits' / row['image']['path']
            assert file_record(image, row['image']['path']) == row['image']
            if row.get('sprite'):
                sprite = row['sprite']
                atlas = args.captures / 'portraits' / sprite['image']['path']
                if str(atlas) not in checked_sheets:
                    assert file_record(atlas, sprite['image']['path']) == sprite['image']
                    checked_sheets.add(str(atlas))
                assert 0 <= sprite['x'] <= sprite['width'] - sprite['cell']
                assert 0 <= sprite['y'] <= sprite['height'] - sprite['cell']
                if args.decode_artwork:
                    with Image.open(image) as portrait:
                        crop = sheet(str(atlas)).crop((sprite['x'], sprite['y'], sprite['x'] + sprite['cell'], sprite['y'] + sprite['cell']))
                        assert crop.tobytes() == portrait.convert('RGBA').tobytes(), key
            if not row['key'].startswith('icons/'):
                page = next(page for page in inventory['pages'] + inventory.get('artworkRequests', []) if page['key'] == row['key'])
                assert page['artwork'] == {'atlas': row['atlas'], 'index': row['index']}
            else:
                assert row['key'][6:] in inventory['inlineIcons']
        art = artwork_audits[profile]
        assert art['candidate'] == file_record(directory / 'manifest.json', 'manifest.json')
        assert art['requested'] == sum(bool(page.get('artwork')) for page in inventory['pages'] + inventory.get('artworkRequests', [])) + len(inventory.get('inlineIcons', []))
        assert art['resolved'] == sum(key.startswith(profile + '/') for key in artwork)
        with closing(connect(snapshot / 'cache/Localization-BaseGame.db')) as db:
            base_locales = dict(db.execute('SELECT Language, COUNT(*) FROM LocalizedText GROUP BY Language'))
        report['profiles'][profile] = {'capturedBaseLocales': base_locales, 'supplementChecks': supplement_checks, 'nativeSidebarPanels': sum(len(page.get('nativeSidebar', [])) for page in inventory['pages']), 'nativeSidebarArticles': sum('nativeSidebar' in page for page in inventory['pages']), 'articles': inventory['pageCount'], 'snapshot': manifest['snapshot'],
            'checkedNativeFields': checked_fields, 'numberedHistorySections': numbered,
            'localization': text_report, 'artwork': {key: value for key, value in art.items() if key != 'candidate'},
            'withoutProse': blank, 'withoutProseByLayout': dict(Counter(page['layout'] for page in inventory['pages'] if page['key'] in blank)),
            'unavailableLocalizationFiles': manifest['localizationReplay']['unavailableFiles']}
    if args.assets:
        root = args.assets / 'Assets/Gameplay/XML/NewText'
        directories = {path.name.lower(): path for path in root.iterdir() if path.is_dir()}
        report['installedBaseLocaleXML'] = {locale: len(list(directories[locale.lower()].rglob('*.xml'))) if locale.lower() in directories else 0 for locale in LOCALES}
    report['acceptance'] = {
        'englishTextComplete': True,
        'fiveLocaleTextComplete': all(not locale['missingKeys'] for profile in report['profiles'].values() for locale in profile['localization']['locales'].values()),
        'requestedArtworkComplete': all(not profile['artwork']['missing'] for profile in report['profiles'].values()),
        'nativeStaticSidebarsCaptured': all(profile['nativeSidebarArticles'] == profile['articles'] for profile in report['profiles'].values()),
        'nativePanelAndVisualReviewComplete': False,
    }
    write_json(args.output, report)
    print(json.dumps({'status': report['status'], 'acceptance': report['acceptance'], 'output': str(args.output)}))


if __name__ == '__main__':
    main()
