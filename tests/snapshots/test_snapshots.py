import importlib.util
import json
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location('snapshots', Path(__file__).parents[2] / 'tools/snapshots.py')
snapshots = importlib.util.module_from_spec(spec)
spec.loader.exec_module(snapshots)


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.cache = self.root / 'cache'
        self.cache.mkdir()
        self.game = self.cache / 'DebugGameplay.sqlite'
        with sqlite3.connect(self.game) as db:
            db.executescript('''
                CREATE TABLE CivilopediaSections(SectionId TEXT);
                INSERT INTO CivilopediaSections VALUES ('CIVILIZATIONS'), ('UNITS'), ('HIDDEN');
                CREATE TABLE CivilopediaSectionExcludes(SectionId TEXT);
                INSERT INTO CivilopediaSectionExcludes VALUES ('HIDDEN');
                CREATE TABLE CivilopediaPageExcludes(SectionId TEXT, PageId TEXT);
                INSERT INTO CivilopediaPageExcludes VALUES ('UNITS', 'UNIT_EXCLUDED');
                CREATE TABLE CivilopediaPageGroupExcludes(SectionId TEXT, PageGroupId TEXT);
                INSERT INTO CivilopediaPageGroupExcludes VALUES ('UNITS', 'HIDDEN_GROUP');
                CREATE TABLE CivilopediaPages(SectionId TEXT, PageId TEXT, PageGroupId TEXT, PageLayoutId TEXT, Name TEXT);
                INSERT INTO CivilopediaPages VALUES ('UNITS','UNIT_WARRIOR',NULL,'Unit','LOC_WARRIOR'),
                    ('UNITS','UNIT_EXCLUDED',NULL,'Unit','LOC_EXCLUDED'),
                    ('UNITS','UNIT_GROUP','HIDDEN_GROUP','Unit','LOC_GROUP'),
                    ('HIDDEN','INTRO',NULL,'Simple','LOC_INTRO');
                CREATE TABLE CivilopediaPageQueries(SectionId TEXT, SQL TEXT, PageIdColumn TEXT, PageGroupIdColumn TEXT, PageLayoutIdColumn TEXT, NameColumn TEXT);
                INSERT INTO CivilopediaPageQueries VALUES
                    ('LEADERS', 'SELECT "LEADER_TEST" AS PageId, "Leader" AS Layout, "LOC_LEADER" AS Name', 'PageId', NULL, 'Layout', 'Name'),
                    ('CIVILIZATIONS', 'SELECT "LEADER_TEST" AS PageId, "Leader" AS Layout, "LOC_LEADER" AS Name', 'PageId', NULL, 'Layout', 'Name');
            ''')
        with sqlite3.connect(self.cache / 'DebugLocalization.sqlite') as db:
            db.executescript('''CREATE TABLE LocalizedText(Language TEXT, Tag TEXT, Text TEXT);
                INSERT INTO LocalizedText VALUES ('en_US','LOC_WARRIOR','Warrior'),
                ('en_US','LOC_LEADER','Leader'), ('fr_FR','LOC_WARRIOR','');''')

    def test_inventory_excludes_orphans_and_hidden_pages(self):
        result = snapshots.inventory(self.game, 'civ6')
        self.assertEqual(result['pageCount'], 2)
        self.assertEqual(result['sectionCount'], 2)
        self.assertEqual(result['rejectedRows'], {'inactiveSection': 2, 'pageOrGroupExclusion': 2})
        self.assertEqual(result['pages'][0]['key'], 'CIVILIZATIONS/LEADER_TEST')

    def test_duplicate_identity_fails_instead_of_silently_losing_a_page(self):
        with sqlite3.connect(self.game) as db:
            db.execute("INSERT INTO CivilopediaPages VALUES ('UNITS','UNIT_WARRIOR',NULL,'Unit','LOC_OTHER')")
        with self.assertRaisesRegex(ValueError, 'Duplicate page'):
            snapshots.inventory(self.game, 'civ6')

    def test_stored_query_cannot_mutate_database(self):
        original = snapshots.sha256(self.game)
        with sqlite3.connect(self.game) as db:
            db.execute("UPDATE CivilopediaPageQueries SET SQL='DELETE FROM CivilopediaPages'")
        before = snapshots.sha256(self.game)
        with self.assertRaises(sqlite3.OperationalError):
            snapshots.inventory(self.game, 'civ6')
        self.assertEqual(snapshots.sha256(self.game), before)
        self.assertNotEqual(before, original)

    def test_capture_is_verified_and_does_not_overwrite(self):
        output = self.root / 'capture'
        source_hash = snapshots.sha256(self.game)
        snapshots.capture('civ6', self.cache, output)
        result = snapshots.verify(output)
        self.assertEqual(result['profile']['verification'], 'observed-not-certified')
        self.assertIsNone(result['profile']['ruleset'])
        self.assertEqual(snapshots.sha256(self.game), source_hash)
        with self.assertRaisesRegex(ValueError, 'already exists'):
            snapshots.capture('civ6', self.cache, output)
        with (output / 'inventory.json').open('a') as stream:
            stream.write(' ')
        with self.assertRaisesRegex(ValueError, 'checksum'):
            snapshots.verify(output)

    def test_capture_rejects_source_changes_and_removes_staging_output(self):
        original = snapshots.snapshot_database
        def changed(source, target):
            original(source, target)
            if source == self.game.resolve():
                with sqlite3.connect(source) as db:
                    db.execute("INSERT INTO CivilopediaSections VALUES ('NEW')")
        output = self.root / 'capture'
        with patch.object(snapshots, 'snapshot_database', changed):
            with self.assertRaisesRegex(ValueError, 'changed during capture'):
                snapshots.capture('civ6', self.cache, output)
        self.assertFalse(output.exists())
        self.assertFalse(list(self.root.glob('.capture-*')))

    def test_localization_does_not_treat_empty_text_as_coverage(self):
        pages = snapshots.inventory(self.game, 'civ6')['pages']
        report = snapshots.localization(self.cache / 'DebugLocalization.sqlite', pages)
        self.assertEqual(report['locales']['en_US']['missingArticleNameKeys'], [])
        self.assertEqual(len(report['locales']['fr_FR']['missingArticleNameKeys']), 2)

    def test_log_uses_last_target_sequence_and_requires_completion(self):
        text = '''Target Mods (in no particular order):
[1] old-id (Old)
Applying Component - Expansion2 (UpdateDatabase)
Applied all components of enabled mods.
Target Mods (in no particular order):
[2] new-id (New)
Applying Component - Expansion1 (UpdateDatabase)
'''
        result = snapshots.component_evidence(text)
        self.assertFalse(result['completed'])
        self.assertEqual(result['targetPackages'], [{'id': 'new-id', 'name': 'New'}])
        self.assertNotIn('Expansion2', str(result['appliedComponents']))

    def test_standard_capture_ignores_packages_listed_for_an_earlier_game(self):
        with sqlite3.connect(self.cache / 'DebugConfiguration.sqlite') as db:
            db.executescript("""
                CREATE TABLE Rulesets(RulesetType TEXT);
                INSERT INTO Rulesets VALUES ('RULESET_STANDARD');
            """)
        evidence = snapshots.component_evidence("""[1] Target Mods (in no particular order):
[1] No active mods.
[2] Enabled in-game actions (in order of application):
[2] earlier-pack (Earlier pack)
[2] Target in-game actions (in order of application):
[2] No active mods.
[2] Applied all components of enabled mods.
""")
        self.assertEqual(evidence['targetPackages'], [])
        self.assertTrue(evidence['noActiveGameplayMods'])
        profile = snapshots.observed_profile(self.game, 'civ6', evidence, None)
        self.assertEqual(profile['ruleset'], 'standard')

    def test_vii_queries_bind_active_age(self):
        game = self.root / 'vii.sqlite'
        with sqlite3.connect(game) as db:
            db.executescript('''CREATE TABLE Ages(AgeType TEXT, Active INTEGER);
                INSERT INTO Ages VALUES ('AGE_ANTIQUITY',1),('AGE_MODERN',0);
                CREATE TABLE CivilopediaSections(SectionID TEXT);
                INSERT INTO CivilopediaSections VALUES ('AGES');
                CREATE TABLE CivilopediaPageQueries(SectionID TEXT, SQL TEXT);
                INSERT INTO CivilopediaPageQueries VALUES ('AGES', 'SELECT ? AS PageID, "LOC_AGE" AS Name, "Gameplay" AS PageLayoutID'),
                    ('AGES', 'SELECT "INTRO" AS PageID, "LOC_INTRO" AS Name, "Simple" AS PageLayoutID');''')
        result = snapshots.inventory(game, 'civ7')
        self.assertEqual(result['pageCount'], 2)
        self.assertEqual(result['pages'][0]['id'], 'AGE_ANTIQUITY')
        with sqlite3.connect(game) as db:
            db.execute('UPDATE Ages SET Active=1')
        with self.assertRaisesRegex(ValueError, 'exactly one active Age'):
            snapshots.inventory(game, 'civ7')

    def test_compare_identifies_moves_but_not_generic_intro_pages(self):
        before, after = self.root / 'before.json', self.root / 'after.json'
        def page(section, entry, layout):
            return {'key': section + '/' + entry, 'section': section, 'id': entry, 'layout': layout}
        before.write_text(json.dumps({'entries': [page('LEADERS','LEADER_TEST','Leader'), page('LEADERS','INTRO','Simple')]}))
        after.write_text(json.dumps({'pages': [page('CIVILIZATIONS','LEADER_TEST','Leader'), page('CIVILIZATIONS','INTRO','Simple')]}))
        result = snapshots.compare(before, after)
        self.assertEqual(result['netIncrement'], 0)
        self.assertEqual(result['movedEntities'], [{'from': 'LEADERS/LEADER_TEST', 'to': 'CIVILIZATIONS/LEADER_TEST'}])


if __name__ == '__main__':
    unittest.main()
