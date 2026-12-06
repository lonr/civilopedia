import base64
from pathlib import Path
import tempfile
import unittest

from tools.data.bundle import Bundle, PROFILES, REQUIRED_LOCALES, read, publish


class GameBundleTests(unittest.TestCase):
    def populate(self, game, builder):
        locales = dict.fromkeys(REQUIRED_LOCALES[game], {})
        for identifier, _ in PROFILES[game]:
            builder.profile(identifier, {'native': game}, locales, {'chapters': {}, 'icons': {}, 'portraits': {}},
                            {'capture': 'test'}, 1, {'expressions.json': {}} if game == '6' else {})

    def test_all_games_emit_one_contract_with_canonical_locale_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            for game in ['5', '6', '7']:
                destination = Path(directory) / ('civ' + game)
                publish(game, destination, False, lambda builder: self.populate(game, builder))
                manifest = read(destination / 'manifest.json')
                self.assertEqual(manifest['game'], game)
                self.assertEqual([p['id'] for p in manifest['profiles']], [p[0] for p in PROFILES[game]])
                for profile in manifest['profiles']:
                    self.assertEqual(profile['status'], 'verified')
                    root = destination / 'profiles' / profile['id']
                    self.assertTrue((root / 'locales/en-US.json').is_file())
                    self.assertTrue((root / 'artwork.json').is_file())
                    self.assertTrue((root / 'provenance.json').is_file())
                    self.assertFalse((root / 'manifest.json').exists())

    def test_failed_replacement_leaves_the_previous_dataset_intact(self):
        with tempfile.TemporaryDirectory() as directory:
            destination = Path(directory) / 'civ7'
            publish('7', destination, False, lambda builder: self.populate('7', builder))
            original = (destination / 'manifest.json').read_bytes()
            with self.assertRaisesRegex(ValueError, 'complete ordered'):
                publish('7', destination, True, lambda builder: None)
            self.assertEqual((destination / 'manifest.json').read_bytes(), original)
            with self.assertRaisesRegex(ValueError, 'use --replace'):
                publish('7', destination, False, lambda builder: self.populate('7', builder))

    def test_missing_languages_and_invalid_sprite_cells_abort_import(self):
        with tempfile.TemporaryDirectory() as directory:
            builder = Bundle('6', Path(directory) / 'game')
            with self.assertRaisesRegex(ValueError, 'locales'):
                builder.profile('standard', {}, {'en-US': {}}, {}, {}, 1)
            image = Path(directory) / 'pixel.png'
            image.write_bytes(base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j4V8AAAAASUVORK5CYII='))
            with self.assertRaisesRegex(ValueError, 'outside'):
                builder.image(image, {'cell': 2, 'x': 0, 'y': 0, 'width': 1, 'height': 1})
