from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

from tools.data.civ6.audit_artwork import resolve_inline_icon


class InlineIconTests(unittest.TestCase):
    def test_publisher_rejects_a_different_capture_before_writing_files(self):

        from tools.data.civ6 import inline_icons as publisher
        capture = {'game': 'civ6', 'profile': {'ruleset': 'gathering-storm'},
                   'files': [{'path': 'cache/DebugGameplay.sqlite', 'sha256': 'captured'}]}
        with tempfile.TemporaryDirectory() as directory:
            profile = Path(directory)
            (profile / 'content.json').write_text(json.dumps({'ruleset': 'gathering-storm', 'snapshot': {'gameplayHash': 'different'}}))
            with patch.object(publisher, 'verify', return_value=capture):
                with self.assertRaisesRegex(ValueError, 'gameplay captures do not match'):
                    publisher.complete(profile, profile, profile, profile)
            self.assertEqual([path.name for path in profile.iterdir()], ['content.json'])

    def test_unprefixed_yield_definitions_are_inline_icons_even_outside_font_files(self):
        tables = {
            'IconDefinitions': {('FAVOR', 'FAVOR_SMALL'): {'source': 'Expansion2_Icons_Yields.xml', 'package': 'Expansion2',
                'fields': {'index': '0'}}},
            'IconTextureAtlases': {('FAVOR_SMALL', '16'): {'source': 'Expansion2_Icons_Yields.xml', 'package': 'Expansion2',
                'fields': {'baseline': '4', 'iconsize': '16', 'iconsperrow': '1', 'filename': 'XP2_Yields16'}}},
            'IconAliases': {},
        }
        index = {'xp2_yields16': [{'package': 'Expansion2', 'sha256': 'texture', 'width': 16, 'height': 16}]}
        mapping = resolve_inline_icon(tables, index, 'ICON_FAVOR')
        self.assertEqual(mapping['status'], 'mapped')
        self.assertEqual(mapping['resolvedIcon'], 'FAVOR')
        self.assertEqual((mapping['cell'], mapping['x'], mapping['y']), (16, 0, 0))

    def test_baseline_glyph_wins_over_a_colliding_general_definition(self):
        tables = {
            'IconDefinitions': {('Turn', 'FONT'): {'source': 'FontIcons.xml', 'package': 'Base', 'fields': {'index': '21'}},
                ('ICON_TURN', 'GENERAL'): {'source': 'Icons.xml', 'package': 'Base', 'fields': {'index': '0'}}},
            'IconTextureAtlases': {
                ('FONT', '22'): {'source': 'FontIcons.xml', 'package': 'Base', 'fields': {'baseline': '6', 'iconsize': '22', 'iconsperrow': '11', 'filename': 'FontIcons'}},
                ('GENERAL', '64'): {'source': 'Icons.xml', 'package': 'Base', 'fields': {'iconsize': '64', 'iconsperrow': '1', 'filename': 'General'}},
            },
            'IconAliases': {},
        }
        index = {'fonticons': [{'package': 'Base', 'sha256': 'font', 'width': 242, 'height': 550}],
                 'general': [{'package': 'Base', 'sha256': 'general', 'width': 64, 'height': 64}]}
        mapping = resolve_inline_icon(tables, index, 'ICON_TURN')
        self.assertEqual((mapping['cell'], mapping['x'], mapping['y']), (22, 220, 22))

    def test_token_audit_follows_only_captured_localization_dependencies(self):
        from tools.data.civ6.audit_artwork import inline_tokens
        with tempfile.TemporaryDirectory() as directory:
            data = Path(directory)
            (data / 'translations').mkdir()
            (data / 'content.json').write_text(json.dumps({'name': 'LOC_TITLE', 'literal': '[ICON_Food]'}))
            (data / 'native-fact-expressions.json').write_text('{}')
            (data / 'translations/en_US.json').write_text(json.dumps({'entries': {
                'LOC_TITLE': {'Text': '{LOC_NESTED}'},
                'LOC_NESTED': {'Text': '[ICON_Gold]'},
                'LOC_UNRELATED': {'Text': '[ICON_UNAVAILABLE]'},
            }}))
            self.assertEqual(inline_tokens(data), {'ICON_FOOD', 'ICON_GOLD'})

    def test_candidate_artwork_publisher_needs_no_preview_and_rejects_stale_audits(self):
        from hashlib import sha256

        from tools.data.civ6 import artwork as publisher
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            data = root / 'candidate/data'
            data.mkdir(parents=True)
            source = json.dumps({'ruleset': 'standard', 'entries': [{'key': 'UNITS/A', 'id': 'A'}]}).encode()
            (data / 'content.json').write_bytes(source)
            (root / 'tile.png').write_bytes(b'captured image')
            mapping = {'status': 'mapped', 'cell': 1, 'x': 0, 'y': 0,
                       'texture': {'png': 'tile.png', 'sha256': sha256(b'captured image').hexdigest(), 'width': 1, 'height': 1}}
            audit = {'ruleset': 'standard', 'candidateContentSha256': sha256(source).hexdigest(),
                     'portraitAndSidebarIcons': {'ICON_A': mapping},
                     'chapterIcons': {'UNITS': dict(mapping, name='ICON_CIVILOPEDIA_UNITS')},
                     'inlineIcons': {'ICON_GOLD': mapping}, 'portraits': {'UNITS/A': mapping}}
            (data / 'artwork-audit.json').write_text(json.dumps(audit))
            publisher.publish(root / 'candidate', root)
            self.assertTrue((data / 'ui-art.json').is_file())
            self.assertTrue((data / 'artwork-publication.json').is_file())
            self.assertEqual(len(list((data / 'artwork').iterdir())), 1)
            from tools.data.civ6.import_data import candidate_image
            art = json.loads((data / 'ui-art.json').read_text())
            reference = art['icons']['ICON_FONT_GOLD']['small']['src']
            self.assertTrue(reference.startswith('artwork/'))
            self.assertEqual(candidate_image(data, reference).read_bytes(), b'captured image')
            for invalid in ['/images/game/retired.webp', 'artwork/../../private.webp']:
                with self.assertRaisesRegex(ValueError, 'candidate-relative'):
                    candidate_image(data, invalid)
            with self.assertRaisesRegex(ValueError, 'does not match'):
                publisher.publish(root / 'candidate', root)
