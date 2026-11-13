import json
from pathlib import Path
import sqlite3
import subprocess
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
from civ5_content import merge_base_language, apply_base_localization
from snapshots import file_record, verify, write_json

ROOT = Path(__file__).resolve().parents[2]


class Civ5LocalizationTests(unittest.TestCase):
    def test_base_fills_holes_and_preserves_profile_overrides_and_grammar(self):
        old = {'text': 'Expansion text', 'gender': 'feminine', 'plurality': '2'}
        base = {'text': 'Base text', 'gender': 'masculine', 'plurality': '1'}
        texts = {'fr_FR': {'TXT_KEY_SHARED': old}}
        result = merge_base_language(texts, 'fr_FR', {'TXT_KEY_SHARED': base, 'TXT_KEY_NEW': base}, {'english': 'same'}, {'english': 'same'})
        self.assertEqual(result, {'filledKeys': 1, 'profileValuesRetained': 1})
        self.assertEqual(texts['fr_FR'], {'TXT_KEY_SHARED': old, 'TXT_KEY_NEW': base})

    def test_incompatible_base_does_not_mutate_profile(self):
        texts = {'fr_FR': {}}
        with self.assertRaisesRegex(ValueError, 'incompatible'):
            merge_base_language(texts, 'fr_FR', {'key': {'text': 'texte'}}, {'key': 'old'}, {'key': 'changed'})
        self.assertEqual(texts, {'fr_FR': {}})

    def test_archive_matches_xml_cache_and_rejects_tampering_or_wrong_build(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            snapshot = root / 'snapshot'
            cache = snapshot / 'cache'
            cache.mkdir(parents=True)
            database = cache / 'Localization-BaseGame.db'
            with sqlite3.connect(database) as db:
                db.executescript('CREATE TABLE LocalizedText(Language, Tag, Text, Gender, Plurality);')
                db.executemany('INSERT INTO LocalizedText VALUES (?, ?, ?, ?, ?)', [
                    ('en_US', 'TXT_KEY_TEST', 'Test', None, None),
                    ('fr_FR', 'TXT_KEY_TEST', 'Essai|Essais', 'masculine', '1')])
            write_json(snapshot / 'manifest.json', {'schemaVersion': 1, 'kind': 'game-cache-capture', 'game': 'civ5', 'steamBuildId': '123', 'files': [file_record(database, 'cache/' + database.name)]})
            folder = root / 'assets/Assets/Gameplay/XML/NewText/FR_FR'
            folder.mkdir(parents=True)
            xml = folder / 'test.xml'
            xml.write_text('<GameData><Language_FR_FR><Row Tag="TXT_KEY_TEST"><Text>\n Essai|Essais \n</Text><Gender>masculine</Gender><Plurality>1</Plurality></Row></Language_FR_FR></GameData>')
            archive = root / 'french'
            result = subprocess.run([sys.executable, str(ROOT / 'tools/civ5-localization.py'), '--snapshot', str(snapshot), '--assets', str(root / 'assets'), '--locale', 'fr_FR', '--output', str(archive)], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual(verify(archive)['records'], 1)
            texts = {'fr_FR': {}}
            with self.assertRaisesRegex(ValueError, 'same Steam build'):
                apply_base_localization(texts, cache, [archive], 'different')
            applied = apply_base_localization(texts, cache, [archive], '123')
            self.assertEqual(applied[0]['filledKeys'], 1)
            self.assertEqual(texts['fr_FR']['TXT_KEY_TEST']['text'], 'Essai|Essais')
            (archive / 'base-text.json').write_text('{}')
            with self.assertRaisesRegex(ValueError, 'checksum'):
                apply_base_localization(texts, cache, [archive], '123')
            xml.write_text('<GameData><Language_FR_FR><Row Tag="TXT_KEY_TEST"><Text>Different</Text></Row></Language_FR_FR></GameData>')
            result = subprocess.run([sys.executable, str(ROOT / 'tools/civ5-localization.py'), '--snapshot', str(snapshot), '--assets', str(root / 'assets'), '--locale', 'fr_FR', '--output', str(root / 'mismatch')], capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertFalse((root / 'mismatch').exists())


if __name__ == '__main__':
    unittest.main()
