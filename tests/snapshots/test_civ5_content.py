import sqlite3
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
from civ5_content import compose, coverage, LOCALES


class Civ5ContentTests(unittest.TestCase):
    def test_nested_dependencies_are_closed_across_locales(self):
        texts = {locale: {} for locale in LOCALES}
        texts['en_US'] = {'TXT_KEY_A': {'text': '{TXT_KEY_B}'}, 'TXT_KEY_B': {'text': '{TXT_KEY_A}'}}
        texts['fr_FR'] = {'TXT_KEY_A': {'text': '{TXT_KEY_C:plural} '}, 'TXT_KEY_C': {'text': 'texte'}}
        page = {'name': 'TXT_KEY_A', 'textFields': {}, 'chapters': []}
        keys, report = coverage({'pages': [page]}, texts)
        self.assertEqual(keys, {'TXT_KEY_A', 'TXT_KEY_B', 'TXT_KEY_C'})
        self.assertEqual(report['locales']['fr_FR']['fallbackKeys'], ['TXT_KEY_B'])
        self.assertEqual(report['locales']['en_US']['unavailableKeys'], ['TXT_KEY_C'])

    def test_numbered_history_stops_at_first_missing_pair(self):
        page = {'layout': 'Civilizations', 'staticFacts': {}}
        english = {key: {} for key in ('PREFIX_HEADING_1', 'PREFIX_TEXT_1', 'PREFIX_HEADING_3', 'PREFIX_TEXT_3', 'PREFIX_FACTOID_HEADING', 'PREFIX_FACTOID_TEXT')}
        compose(page, {'CivilopediaTag': 'PREFIX'}, sqlite3.connect(':memory:'), english)
        self.assertEqual(page['chapters'], [
            {'title': 'PREFIX_HEADING_1', 'paragraphs': ['PREFIX_TEXT_1']},
            {'title': 'PREFIX_FACTOID_HEADING', 'paragraphs': ['PREFIX_FACTOID_TEXT']},
        ])

    def test_concept_prose_and_duplicate_building_help(self):
        page = {'layout': 'Concepts', 'staticFacts': {}}
        compose(page, {'Summary': 'summary', 'Extended': 'extended', 'DesignNotes': 'notes'}, sqlite3.connect(':memory:'), {})
        self.assertEqual([box['paragraphs'] for box in page['chapters']], [['summary'], ['extended'], ['notes']])
        page = {'layout': 'Buildings', 'staticFacts': {}}
        compose(page, {'Help': 'same', 'Strategy': 'same', 'Civilopedia': 'history'}, sqlite3.connect(':memory:'), {})
        self.assertEqual([box['paragraphs'] for box in page['chapters']], [['same'], ['history']])


if __name__ == '__main__':
    unittest.main()
