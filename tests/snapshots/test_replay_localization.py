from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).parents[2] / 'tools'))
from replay_localization import replay


class ReplayLocalizationTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.assets = Path(folder.name)
        self.cache = self.assets / 'localization.sqlite'
        with sqlite3.connect(self.cache) as db:
            db.executescript("""
                CREATE TABLE Languages (Locale TEXT);
                INSERT INTO Languages VALUES ('en_US'), ('fr_FR');
                CREATE TABLE LocalizedText (Language TEXT, Tag TEXT, Text TEXT, Gender TEXT, Plurality TEXT);
                INSERT INTO LocalizedText VALUES
                  ('en_US', 'LOC_REMOVE', 'Old', NULL, NULL),
                  ('fr_FR', 'LOC_REMOVE', 'Vieux', NULL, NULL),
                  ('en_US', 'LOC_KEEP', 'Cache', NULL, NULL);
            """)

    def write_source(self, folder, mod_id, action, files):
        root = self.assets / 'DLC' / folder
        (root / 'Text').mkdir(parents=True)
        declarations = ''.join(f'<File>Text/{name}</File>' for name in files)
        (root / 'package.modinfo').write_text(
            f'<Mod id="{mod_id}"><InGameActions><UpdateText id="{action}">'
            f'{declarations}</UpdateText></InGameActions></Mod>'
        )
        for name, contents in files.items():
            if contents is not None:
                (root / 'Text' / name).write_text(contents)

    def replay(self, log):
        return replay(self.assets, '\n'.join(f'[1.0] {line}' for line in log.strip().splitlines()), self.cache)

    def test_applied_owner_and_log_order_control_rows_replacements_and_deletions(self):
        self.write_source('Expansion1', 'xp1', 'Expansion1Text', {
            'Shared.xml': '<GameData><EnglishText><Row Tag="LOC_TITLE" Text="XP1"/></EnglishText></GameData>',
        })
        self.write_source('Expansion2', 'xp2', 'Expansion2Text', {
            'Replace.xml': '''<GameData><LocalizedText>
                <Replace Language="en_US" Tag="LOC_TITLE" Text="Replaced" Gender="F"/>
                <Replace Language="fr_FR" Tag="LOC_TITLE"><Text>Remplacé</Text><Plurality>2</Plurality></Replace>
              </LocalizedText></GameData>''',
            'Shared.xml': '''<GameInfo><BaseGameText>
                <Row Tag="LOC_TITLE" Text="Inherited"/>
                <Row Tag="LOC_KEEP" Text="Collision"/>
              </BaseGameText><LocalizedText><Delete Tag="LOC_REMOVE"/></LocalizedText></GameInfo>''',
            'China.xml': '<GameData><EnglishText><Row Tag="LOC_FAILED" Text="Skip"/></EnglishText></GameData>',
        })
        patch, report = self.replay("""
Target Mods (in no particular order):
xp1 (Rise and Fall)
xp2 (Gathering Storm)
LocalizedText - Loading Text/NotAnAppliedComponent.xml
Applying Component - Expansion2Text (UpdateText)
LocalizedText - Loading Text/Shared.xml
LocalizedText - Loading Text/China.xml
Warning: LocalizedText - Failed loading XML.
LocalizedText - Loading Text/Replace.xml
Applied all components of enabled mods.
""")
        self.assertEqual(patch['en_US'], {
            'LOC_REMOVE': None, 'LOC_TITLE': {'Text': 'Replaced', 'Gender': 'F', 'Plurality': None},
        })
        self.assertEqual(patch['fr_FR'], {
            'LOC_REMOVE': None, 'LOC_TITLE': {'Text': 'Remplacé', 'Gender': None, 'Plurality': '2'},
        })
        self.assertEqual(report['sourceCounts'], {'replayed': 2, 'failed-in-game-log': 1})
        self.assertEqual(report['loads'][0]['manifest'], 'DLC/Expansion2/package.modinfo')
        self.assertEqual(report['conflictingInserts'][0]['tag'], 'LOC_KEEP')

    def test_ambiguous_and_unsupported_sources_cannot_contribute_rows(self):
        for mod in ('one', 'two'):
            self.write_source(mod, mod, 'SharedAction', {'Shared.xml': '<GameData/>'})
        self.write_source('three', 'three', 'OtherAction', {
            'Unsupported.xml': '''<GameData><EnglishText>
                <Row Tag="LOC_PARTIAL" Text="Do not apply"/><Update/>
              </EnglishText></GameData>''',
            'Missing.xml': None,
        })
        patch, report = self.replay("""
Target Mods (in no particular order):
one (One)
two (Two)
three (Three)
Applying Component - SharedAction (UpdateText)
LocalizedText - Loading Text/Shared.xml
Applying Component - OtherAction (UpdateText)
LocalizedText - Loading Text/Unsupported.xml
LocalizedText - Loading Text/Missing.xml
Applied all components of enabled mods.
""")
        self.assertEqual(patch, {'en_US': {}, 'fr_FR': {}})
        self.assertEqual(report['sourceCounts'], {
            'unresolved-owner': 1, 'unsupported-file': 1, 'unavailable-file': 1,
        })

    def test_rejects_unfinished_final_session(self):
        with self.assertRaisesRegex(ValueError, 'completed gameplay component sequence'):
            self.replay("""
Target Mods (in no particular order):
Applied all components of enabled mods.
Target Mods (in no particular order):
Applying Component - Expansion2Text (UpdateText)
""")
