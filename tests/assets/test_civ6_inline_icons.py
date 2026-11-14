from pathlib import Path
import importlib.util
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
from audit_expansion_art import resolve_inline_icon


class InlineIconTests(unittest.TestCase):
    def test_publisher_rejects_a_different_capture_before_writing_files(self):
        assets_tools = Path(__file__).resolve().parents[2] / 'tools/assets'
        sys.path.insert(0, str(assets_tools))
        spec = importlib.util.spec_from_file_location('civ6_inline_publisher', assets_tools / 'prepare_civ6_inline_icons.py')
        publisher = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(publisher)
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
