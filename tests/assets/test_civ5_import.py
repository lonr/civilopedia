import base64
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

from tools.data.bundle import REQUIRED_LOCALES, PROFILES, read, record
from tools.data.civ5.import_data import main


def write(path, value):
    path.write_text(json.dumps(value))


class Civ5ImportTests(unittest.TestCase):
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
            artwork = []
            request = {'atlas': 'TEST', 'index': 0}
            inventory = {'pages': [{'key': 'unit', 'artwork': request}, {'key': 'concept'}],
                         'artworkRequests': [{'key': 'panel', 'artwork': request}], 'inlineIcons': ['ICON_TEST']}
            for profile, _ in PROFILES['5']:
                source = root / profile
                (source / 'locales').mkdir(parents=True)
                args.extend(['--' + profile, str(source)])
                for locale in REQUIRED_LOCALES['5']:
                    write(source / 'locales' / (locale + '.json'), {})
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
