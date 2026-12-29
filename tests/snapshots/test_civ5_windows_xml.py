from hashlib import sha256
import json
from pathlib import Path
import tempfile
import unittest
from zipfile import ZipFile

from tools.data.civ5.content import LOCALES
from tools.data.civ5.windows_xml import LANGUAGES, read_windows_xml, supplement


class WindowsXmlTests(unittest.TestCase):
    def setUp(self):
        self.content = {'pages': [], 'groups': {'concepts': [{'name': 'TXT_KEY_TEST'}]}}
        self.captured = {locale: {'TXT_KEY_TEST': {'text': locale, 'gender': 'n', 'plurality': None}}
                         for locale in LOCALES}
        self.layers = {'base': {(locale, 'TXT_KEY_TEST'): {(locale, 'n', None)}
                                for locale in LANGUAGES.values()}, 'dlc': {}, 'Expansion': {}, 'Expansion2': {}}

    def test_expansion_overrides_are_profile_specific(self):
        key = ('ja_JP', 'TXT_KEY_TEST')
        self.layers['dlc'][key] = {('DLC', None, None)}
        self.layers['Expansion'][key] = {('GK', None, None)}
        self.layers['Expansion2'][key] = {('BNW', None, None)}
        for profile, expected in [('base', 'DLC'), ('gods-and-kings', 'GK'), ('brave-new-world', 'BNW')]:
            result, audit = supplement(profile, self.content, self.captured, self.layers)
            self.assertEqual(result['ja_JP']['TXT_KEY_TEST']['text'], expected)
            self.assertEqual(len(audit['locales']), 10)
            self.assertEqual(audit['locales']['ja_JP']['fallbackKeys'], [])

    def test_rejects_incompatible_controls_missing_ambiguous_and_unresolved_text(self):
        for locale, choices, error in [
            ('en_US', {('en_US', None, None)}, 'differs from captured'),
            ('ko_KR', set(), 'missing or ambiguous'),
            ('ko_KR', {('a', None, None), ('b', None, None)}, 'missing or ambiguous'),
            ('ko_KR', {('{TXT_KEY_MORE}', None, None)}, 'references differ'),
        ]:
            self.layers['dlc'] = {(locale, 'TXT_KEY_TEST'): choices}
            with self.assertRaisesRegex(ValueError, error):
                supplement('base', self.content, self.captured, self.layers)

    def test_xml_checksums_and_language_tables(self):
        path = 'dlc/Assets/DLC/Expansion2/Text/ZH_Hant_HK/strings.xml'
        xml = b'<GameData><Language_ZH_HANT_HK><Row Tag="TXT_KEY_TEST"><Text> name </Text><Gender>n</Gender></Row></Language_ZH_HANT_HK></GameData>'
        meta = {'sha256': sha256(xml).hexdigest(), 'steam': [{'depotManifest': 'test'}]}
        manifest = {'app': 8930, 'os': 'windows', 'kind': 'private-xml-only', 'buildId': None, 'sources': {path: meta}}
        with tempfile.TemporaryDirectory() as directory:
            archive = Path(directory) / 'windows-xml.zip'
            for data in (xml, xml + b' '):
                with ZipFile(archive, 'w') as output:
                    output.writestr('manifest.json', json.dumps(manifest))
                    output.writestr(path, data)
                if data != xml:
                    with self.assertRaisesRegex(ValueError, 'checksum mismatch'):
                        read_windows_xml(archive)
                else:
                    layers, info = read_windows_xml(archive)
                    self.assertFalse(info['cacheVerified'])
                    self.assertEqual(layers['Expansion2']['zh_Hant_HK', 'TXT_KEY_TEST'], {('name', 'n', None)})
