from pathlib import Path
from types import SimpleNamespace
import unittest

from tools.data.civ5.panels import NativePanels, localization_sources


class NativePanelTests(unittest.TestCase):
    def test_chapter_introductions_retain_all_native_explanatory_blocks(self):
        panels = NativePanels({})
        capture = SimpleNamespace(controls=SimpleNamespace(HomePageBlurbLabel=SimpleNamespace(text='{TXT_KEY_OPENING}')),
                                  portraitSource=None, portrait={'atlas': 'TECH_ATLAS_1', 'index': 47},
                                  homepageBlocks={1: SimpleNamespace(BBTextHeader=SimpleNamespace(text='{TXT_KEY_HEADING}'),
                                                                   BBTextLabel=SimpleNamespace(text='{TXT_KEY_BODY}'))})
        panels.lua = SimpleNamespace(globals=lambda: SimpleNamespace(begin_native_homepage=lambda category: capture))
        page = {'textFields': {}}
        panels.capture_homepage(page, 3)
        self.assertEqual(page['textFields']['Quote'], 'TXT_KEY_OPENING')
        self.assertEqual(page['artwork'], capture.portrait)
        self.assertEqual(page['chapters'], [
            {'title': 'TXT_KEY_HEADING', 'paragraphs': ['TXT_KEY_BODY']},
        ])

    def test_visible_panels_keep_xml_order_dynamic_headings_and_native_targets(self):
        panels = NativePanels({})
        panels.frames = [
            ('YieldFrame', 'TXT_KEY_YIELDS', None, ['YieldLabel'], {'YieldFrame'}),
            ('HiddenFrame', 'TXT_KEY_HIDDEN', None, ['HiddenLabel'], {'HiddenFrame'}),
            ('ResourcesFoundFrame', 'TXT_KEY_DEFAULT', 'ResourcesFoundLabel', [], {'ResourcesFoundInnerFrame'}),
        ]
        capture = SimpleNamespace(controls={
            'YieldFrame': {'hidden': False}, 'YieldLabel': {'text': '+3[ICON_GOLD] '},
            'HiddenFrame': {'hidden': True}, 'HiddenLabel': {'text': 'placeholder must not leak'},
            'ResourcesFoundFrame': {'hidden': False}, 'ResourcesFoundLabel': {'text': '{TXT_KEY_TERRAINS}'},
        }, buttons={1: {'panel': 'ResourcesFoundInnerFrame', 'category': 12, 'id': 1000, 'name': '{TXT_KEY_JUNGLE}'},
                    2: {'panel': 'AnotherFrame', 'category': 12, 'id': 1, 'name': 'unrelated'}})
        panels.lua = SimpleNamespace(globals=lambda: SimpleNamespace(begin_native_article=lambda category, native_id: capture))
        page = {'layout': 'Resources'}
        def source(db, section, native_id):
            self.assertEqual((section, native_id), ('terrain', 1000))
            return 'Features', {'Type': 'FEATURE_JUNGLE', 'Description': 'TXT_KEY_JUNGLE', 'IconAtlas': 'TERRAIN_ATLAS', 'PortraitIndex': 0}
        panels.capture(page, 13, 17, None, source, [''] * 11 + ['terrain'])
        self.assertEqual([box['id'] for box in page['nativeSidebar']], ['YieldFrame', 'ResourcesFoundFrame'])
        self.assertEqual(page['nativeSidebar'][0]['rows'], [{'text': '+3[ICON_GOLD] '}])
        self.assertEqual(page['nativeSidebar'][1]['title'], '{TXT_KEY_TERRAINS}')
        self.assertEqual(page['nativeSidebar'][1]['rows'][0]['links'][0]['target'], 'terrain/FEATURE_JUNGLE')
        self.assertEqual(panels.artwork['terrain/FEATURE_JUNGLE']['artwork']['index'], 0)

    def test_template_keys_and_arguments_are_audited_without_synthetic_markers(self):
        page = {'nativeSidebar': [{'title': '{TXT_KEY_CAPTION}', 'rows': [
            {'text': '{TXT_KEY_NATIVE_EXPR_0}'}, {'links': [{'text': '{TXT_KEY_MINE}', 'target': 'improvements/IMPROVEMENT_MINE'}]}]}],
            'nativeExpressions': {'TXT_KEY_NATIVE_EXPR_0': {'key': 'TXT_KEY_TEMPLATE', 'args': ['TXT_KEY_GOLD', 3]}}}
        self.assertEqual(localization_sources(page), {'TXT_KEY_CAPTION', 'TXT_KEY_MINE', 'TXT_KEY_TEMPLATE', 'TXT_KEY_GOLD'})


if __name__ == '__main__':
    unittest.main()
