import base64
import json
from hashlib import sha256
from zipfile import ZipFile
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools.data.bundle import REQUIRED_LOCALES, PROFILES, read, record
from tools.data.civ5.content import LOCALES
from tools.data.civ5.import_data import load_artwork, main

try:
    from PIL import Image
except ImportError:
    Image = None


def write(path, value):
    path.write_text(json.dumps(value))


class Civ5ImportTests(unittest.TestCase):
    @unittest.skipIf(Image is None, 'Requires Pillow in the extraction venv')
    def test_sprite_crop_must_match_recorded_portrait(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            write(root / 'manifest.json', {})
            sheet = Image.new('RGBA', (4, 2), 'blue')
            sheet.paste('red', (0, 0, 2, 2))
            sheet.save(root / 'sheet.png')
            sheet.crop((0, 0, 2, 2)).save(root / 'portrait.png')
            request = {'atlas': 'TEST', 'index': 0}
            inventory = {'pages': [{'key': 'unit', 'artwork': request}]}
            coverage = {'candidate': record(root / 'manifest.json', 'manifest.json'),
                        'requested': 1, 'resolved': 1, 'missing': {}, 'withoutRequest': []}
            sprite = {'image': record(root / 'sheet.png', 'sheet.png'),
                      'cell': 2, 'x': 0, 'y': 0, 'width': 4, 'height': 2}
            row = {'profile': 'base', 'key': 'unit', **request, 'sprite': sprite,
                   'image': record(root / 'portrait.png', 'portrait.png')}
            report = root / 'artwork-report.json'
            write(report, {'base/unit': row})
            self.assertEqual(load_artwork(root, coverage, 'base', root, inventory)['unit'][0],
                             (root / 'sheet.png').resolve())

            for change, error in [({'x': 2}, 'crop differs'), ({'width': 5}, 'sprite geometry')]:
                with self.subTest(change=change):
                    write(report, {'base/unit': {**row, 'sprite': {**sprite, **change}}})
                    with self.assertRaisesRegex(ValueError, error + '.*base/unit'):
                        load_artwork(root, coverage, 'base', root, inventory)

    def test_incomplete_replacements_preserve_published_artwork(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            image = root / 'pixel.png'
            image.write_bytes(base64.b64decode(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'))
            png = record(image, image.name)
            write(root / 'chapters.json', {'image': png, 'sections': {}})
            output = root / 'civ5'
            args = ['import', '--chapters', str(root / 'chapters.json'), '--chapter-image', str(image),
                    '--output', str(output)]
            sources = {}
            args.extend(['--windows-xml', str(root / 'windows-xml.zip')])
            with ZipFile(root / 'windows-xml.zip', 'w') as archive:
                for language in REQUIRED_LOCALES['5']:
                    locale = language.replace('-', '_')
                    name = f'base/Assets/Gameplay/XML/NewText/{locale}/text.xml'
                    xml = (f'<GameData><Language_{locale}><Row Tag="TXT_KEY_UNIT"><Text>{locale}</Text>'
                           f'</Row></Language_{locale}></GameData>').encode()
                    archive.writestr(name, xml)
                    sources[name] = {'sha256': sha256(xml).hexdigest(), 'steam': [{'depotManifest': 'test'}]}
                archive.writestr('manifest.json', json.dumps({'app': 8930, 'os': 'windows', 'kind': 'private-xml-only',
                                                             'buildId': None, 'sources': sources}))
            artwork = []
            request = {'atlas': 'TEST', 'index': 0}
            inventory = {'pages': [{'key': 'unit', 'artwork': request}, {'key': 'concept'}],
                         'artworkRequests': [{'key': 'panel', 'artwork': request}], 'inlineIcons': ['ICON_TEST']}
            for page in inventory['pages']:
                page.update(name='TXT_KEY_UNIT', textFields={}, chapters=[])
            for profile, _ in PROFILES['5']:
                source = root / profile
                (source / 'locales').mkdir(parents=True)
                args.extend(['--' + profile, str(source)])
                for locale in LOCALES:
                    write(source / 'locales' / (locale + '.json'),
                          {'TXT_KEY_UNIT': {'text': locale, 'gender': None, 'plurality': None}})
                write(source / 'inventory.json', inventory)
                write(source / 'localization-report.json', {})
                write(source / 'manifest.json', {'kind': 'private-civ5-pilot', 'profile': profile,
                                                 'files': [record(source / 'inventory.json', 'inventory.json')]})
                art = source / 'art'
                art.mkdir()
                (art / image.name).write_bytes(image.read_bytes())
                artwork.extend(['--artwork', str(art)])
                rows = {profile + '/' + key: {'profile': profile, 'key': key, **request, 'image': png}
                        for key in ['unit', 'panel', 'icons/ICON_TEST']}
                coverage = {'profile': profile, 'candidate': record(source / 'manifest.json', 'manifest.json'),
                            'requested': 3, 'resolved': 3, 'missing': {}, 'withoutRequest': ['concept']}
                write(art / 'artwork-report.json', rows)
                write(art / 'artwork-coverage.json', coverage)

            with patch.object(sys, 'argv', args + artwork):
                main()
            manifest = (output / 'manifest.json').read_bytes()
            mapped = read(output / 'profiles' / profile / 'artwork.json')
            self.assertEqual(set(mapped['portraits']), {'unit', 'panel'})
            self.assertEqual(set(mapped['icons']), {'ICON_TEST'})

            def reject(options, error):
                with patch.object(sys, 'argv', args + ['--replace'] + options), self.assertRaisesRegex(ValueError, error):
                    main()
                self.assertEqual((output / 'manifest.json').read_bytes(), manifest)
                for entry in read(output / 'manifest.json')['files']:
                    self.assertEqual(record(output / entry['path'], entry['path']), entry)

            reject(artwork[:-2], 'every profile')
            reject(artwork + artwork[-2:], 'Duplicate')
            for change in [{'missing': {'unit': 'unavailable'}}, {'withoutRequest': ['unit']},
                           {'resolved': 2}, {'requested': 2}]:
                with self.subTest(change=change):
                    write(art / 'artwork-coverage.json', {**coverage, **change})
                    reject(artwork, 'coverage')
            write(art / 'artwork-coverage.json', coverage)
            for key in rows:
                with self.subTest(key=key):
                    write(art / 'artwork-report.json', {k: v for k, v in rows.items() if k != key})
                    reject(artwork, 'captured requests')
            rows[profile + '/panel']['index'] = 1
            write(art / 'artwork-report.json', rows)
            reject(artwork, 'reference')
