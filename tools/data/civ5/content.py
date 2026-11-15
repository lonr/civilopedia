"""Static prose composition from the shipped V Civilopedia handlers.

Keep structural prefixes out of localization requirements. Never infer translations
from English equality: provenance, missing keys and fallback are separate counts.
"""
import re
import json
from contextlib import closing
import xml.etree.ElementTree as ET
from tools.data.capture.snapshots import connect, file_record, verify

LOCALES = ('en_US', 'de_DE', 'es_ES', 'fr_FR', 'it_IT')
REFERENCES = re.compile(r'\{(TXT_KEY_\w+)(?::[^}]+)?\}')
HEADINGS = {
    'Help': 'TXT_KEY_PEDIA_GAME_INFO_LABEL', 'Strategy': 'TXT_KEY_PEDIA_STRATEGY_LABEL',
    'Civilopedia': 'TXT_KEY_PEDIA_HISTORICAL_LABEL', 'Summary': 'TXT_KEY_PEDIA_SUMMARY_LABEL',
    'Extended': 'TXT_KEY_PEDIA_EXTENDED_LABEL', 'DesignNotes': 'TXT_KEY_PEDIA_DNOTES_LABEL',
}


def load_text(cache, assets):
    texts = {language: {} for language in LOCALES}
    with closing(connect(cache / 'Localization-Merged.db')) as db:
        for language, tag, text, gender, plurality in db.execute('SELECT Language, Tag, Text, Gender, Plurality FROM LocalizedText'):
            if language in texts and text and text.strip():
                texts[language][tag] = {'text': text, 'gender': gender, 'plurality': plurality}
        components = [row[0].replace('\\', '/').split('/')[-1] for row in db.execute('SELECT Path FROM ScannedFiles ORDER BY rowid')]
    sources, unavailable = [], []
    # Only replay files named by components in this captured merged database.
    # Captured values win; replay fills holes and records every contributing file.
    for component in components:
        with closing(connect(cache / component)) as db:
            if not db.execute("SELECT 1 FROM sqlite_master WHERE name = 'ScannedFiles'").fetchone():
                continue
            for row in db.execute('SELECT Path FROM ScannedFiles ORDER BY rowid'):
                relative = row[0].replace('\\', '/')
                if not relative.lower().endswith('.xml'):
                    continue
                path = assets / relative
                if not path.is_file():
                    unavailable.append(relative)
                    continue
                root = ET.parse(path).getroot()
                supplied = 0
                for table in root:
                    language = next((lang for lang in LOCALES if table.tag.lower() == ('Language_' + lang).lower()), None)
                    if not language:
                        continue
                    for entry in table.findall('Row'):
                        tag, text = entry.get('Tag'), entry.findtext('Text')
                        if tag and text and text.strip() and tag not in texts[language]:
                            texts[language][tag] = {'text': text, 'gender': entry.findtext('Gender'), 'plurality': entry.findtext('Plurality')}
                            supplied += 1
                sources.append({**file_record(path, relative), 'filledKeys': supplied})
    return texts, {'sources': sources, 'unavailableFiles': sorted(set(unavailable)),
                   'policy': 'Captured merged values win; only captured component file lists may fill missing keys.'}


def read_base_text(db, locale):
    return {tag: {'text': text, 'gender': gender, 'plurality': plurality}
            for tag, text, gender, plurality in db.execute(
                'SELECT Tag, Text, Gender, Plurality FROM LocalizedText WHERE Language = ? ORDER BY Tag', (locale,))
            if text and text.strip()}


def merge_base_language(texts, locale, translations, expected_english, captured_english):
    if locale not in LOCALES or not expected_english or expected_english != captured_english:
        raise ValueError('Base localization is incompatible with the original profile capture')
    filled, retained = 0, 0
    for tag, value in translations.items():
        if not value.get('text') or not value['text'].strip():
            raise ValueError('Empty supplemental localization: ' + tag)
        if tag not in texts[locale]:
            texts[locale][tag] = value
            filled += 1
        elif texts[locale][tag] != value:
            # The captured profile owns its expansion/DLC replacements.
            retained += 1
    return {'filledKeys': filled, 'profileValuesRetained': retained}


def apply_base_localization(texts, cache, directories, steam_build):
    applied = []
    with closing(connect(cache / 'Localization-BaseGame.db')) as db:
        english = read_base_text(db, 'en_US')
    for directory in directories:
        manifest = verify(directory)
        if manifest.get('kind') != 'private-civ5-base-localization' or manifest.get('game') != 'civ5' or manifest.get('steamBuildId') != steam_build:
            raise ValueError('Expected a V Base language archive from the same Steam build')
        translations = json.loads((directory / 'base-text.json').read_text())
        captured_english = json.loads((directory / 'base-english.json').read_text())
        result = merge_base_language(texts, manifest['locale'], translations, english, captured_english)
        applied.append({'archive': directory.name, 'manifest': file_record(directory / 'manifest.json', 'manifest.json'),
                        'locale': manifest['locale'], 'snapshot': manifest['snapshot'], **result})
    return applied


def compose(page, row, db, english):
    page['referenceNames'] = {}
    tables = {'Era': 'Eras', 'Class': 'UnitClasses', 'BuildingClass': 'BuildingClasses',
              'PrereqTech': 'Technologies', 'TechPrereq': 'Technologies', 'TechReveal': 'Technologies',
              'TechCityTrade': 'Technologies', 'SpecialistType': 'Specialists', 'PolicyBranchType': 'PolicyBranchTypes',
              'ResourceClassType': 'ResourceClasses', 'CivilizationType': 'Civilizations',
              'ImprovementPillage': 'Improvements', 'ImprovementUpgrade': 'Improvements'}
    for field, table in tables.items():
        value = page['staticFacts'].get(field)
        if value:
            record = db.execute(f'SELECT * FROM "{table}" WHERE Type = ?', (value,)).fetchone()
            if record and table in ('UnitClasses', 'BuildingClasses'):
                concrete, default = ('Units', 'DefaultUnit') if table == 'UnitClasses' else ('Buildings', 'DefaultBuilding')
                record = db.execute(f'SELECT Description FROM "{concrete}" WHERE Type = ?', (record[default],)).fetchone()
            if record and 'Description' in record.keys() and record['Description'] in english:
                page['referenceNames'][value] = record['Description']
    page['related'] = []
    for promotion in page.get('links', {}).get('freePromotions', []):
        record = db.execute('SELECT Description FROM UnitPromotions WHERE Type = ?', (promotion,)).fetchone()
        if record:
            page['related'].append({'title': 'TXT_KEY_PEDIA_FREEPROMOTIONS_LABEL', 'name': record['Description'], 'key': 'promotions/' + promotion})
    chapters = []
    def add(title, *keys):
        keys = [key for key in keys if key]
        if keys:
            chapters.append({'title': title, 'paragraphs': keys})
    layout = page['layout']
    if layout == 'FrontPage':
        suffix = {'concepts': 'GCONCEPTS', 'technologies': 'TECHS', 'civilizations': 'CIVS', 'city-states': 'CITYSTATES'}.get(row['Type'], row['Type'].upper())
        key = ('TXT_KEY_PEDIA_HOME_PAGE_BLURB_TEXT' if row['Type'] == 'home' else
               'TXT_KEY_PEDIA_BELIEFS_HOMEPAGE_BLURB' if row['Type'] == 'beliefs' else
               'TXT_KEY_PEDIA_WORLD_CONGRESS_HOMEPAGE_BLURB' if row['Type'] == 'world-congress' else
               'TXT_KEY_PEDIA_QUOTE_BLOCK_' + suffix)
        add('', key)
    elif layout in ('Civilizations', 'Leaders'):
        prefix = row.get('CivilopediaTag')
        if layout == 'Leaders':
            if prefix:
                page['name'] = prefix + '_NAME'
                add('', prefix + '_SUBTITLE')
            trait = db.execute('SELECT Traits.* FROM Leader_Traits JOIN Traits ON Traits.Type = Leader_Traits.TraitType WHERE LeaderType = ? ORDER BY Leader_Traits.rowid LIMIT 1', (row['Type'],)).fetchone()
            if trait:
                add(HEADINGS['Help'], trait['ShortDescription'], trait['Description'])
        if prefix:
            i = 1
            while f'{prefix}_HEADING_{i}' in english and f'{prefix}_TEXT_{i}' in english:
                add(f'{prefix}_HEADING_{i}', f'{prefix}_TEXT_{i}'); i += 1
            if layout == 'Civilizations':
                if prefix + '_FACTOID_HEADING' in english and prefix + '_FACTOID_TEXT' in english:
                    add(prefix + '_FACTOID_HEADING', prefix + '_FACTOID_TEXT')
            else:
                i = 1
                while f'{prefix}_FACT_{i}' in english:
                    add('TXT_KEY_PEDIA_FACTOID', f'{prefix}_FACT_{i}'); i += 1
    elif layout == 'Concepts':
        for field in ('Summary', 'Extended', 'DesignNotes'):
            add(HEADINGS[field], row.get(field))
    elif layout == 'Beliefs':
        add(HEADINGS['Summary'], row.get('Description'))
    elif layout == 'Religions':
        add(HEADINGS['Summary'], row.get('Civilopedia'))
    elif layout == 'LeagueProjects':
        for tier in (3, 2, 1):
            reward = db.execute('SELECT * FROM LeagueProjectRewards WHERE Type = ?', (row.get(f'RewardTier{tier}'),)).fetchone()
            if reward:
                add(reward['Description'], reward['Help'])
    else:
        fields = ('Help', 'Strategy', 'Civilopedia')
        if layout == 'UnitPromotions': fields = ('Help',)
        if layout == 'Policies': fields = ('Help', 'Civilopedia')
        if layout in ('Terrains', 'Routes'): fields = ('Civilopedia',)
        if layout == 'MinorCivilizations': fields = ('Civilopedia',)
        if layout == 'Resolutions': fields = ('Help',)
        for field in fields:
            if layout == 'Buildings' and field == 'Help' and row.get('Help') == row.get('Strategy'):
                continue
            title = HEADINGS[field]
            if layout in ('Terrains', 'Improvements', 'Routes') or (layout == 'FakeFeatures' and field == 'Civilopedia'):
                title = HEADINGS['Help']
            add(title, row.get(field))
        if layout == 'Technologies':
            abilities = []
            for table, suffix in (('Route_TechMovementChanges', 'MOVEMENT'), ('Improvement_TechYieldChanges', 'YIELDCHANGES'), ('Improvement_TechNoFreshWaterYieldChanges', 'NOFRESHWATERYIELDCHANGES'), ('Improvement_TechFreshWaterYieldChanges', 'FRESHWATERYIELDCHANGES')):
                for change in db.execute(f'SELECT * FROM "{table}" WHERE TechType = ? ORDER BY rowid', (row['Type'],)):
                    if suffix == 'MOVEMENT':
                        args = [db.execute('SELECT Description FROM Routes WHERE Type = ?', (change['RouteType'],)).fetchone()[0]]
                    else:
                        args = [db.execute('SELECT Description FROM Improvements WHERE Type = ?', (change['ImprovementType'],)).fetchone()[0], db.execute('SELECT Description FROM Yields WHERE Type = ?', (change['YieldType'],)).fetchone()[0], change['Yield']]
                    abilities.append({'key': 'TXT_KEY_CIVILOPEDIA_SPECIALABILITIES_' + suffix, 'args': args})
            for field, key in (
                ('EmbarkedMoveChange', 'TXT_KEY_ABLTY_FAST_EMBARK_STRING'), ('AllowsEmbarking', 'TXT_KEY_ALLOWS_EMBARKING'),
                ('AllowsDefensiveEmbarking', 'TXT_KEY_ABLTY_DEFENSIVE_EMBARK_STRING'), ('EmbarkedAllWaterPassage', 'TXT_KEY_ABLTY_OCEAN_EMBARK_STRING'),
                ('AllowEmbassyTradingAllowed', 'TXT_KEY_ABLTY_ALLOW_EMBASSY_STRING'), ('OpenBordersTradingAllowed', 'TXT_KEY_ABLTY_OPEN_BORDER_STRING'),
                ('DefensivePactTradingAllowed', 'TXT_KEY_ABLTY_D_PACT_STRING'), ('ResearchAgreementTradingAllowed', 'TXT_KEY_ABLTY_R_PACT_STRING'),
                ('TradeAgreementTradingAllowed', 'TXT_KEY_ABLTY_T_PACT_STRING'), ('BridgeBuilding', 'TXT_KEY_ABLTY_BRIDGE_STRING')):
                if row.get(field, 0) > 0:
                    abilities.append(key)
            if abilities:
                # The native abilities panel precedes historical information.
                position = next((i for i, chapter in enumerate(chapters) if chapter['title'] == HEADINGS['Civilopedia']), len(chapters))
                chapters.insert(position, {'title': 'TXT_KEY_PEDIA_ABILITIES_LABEL', 'paragraphs': abilities})
    page['chapters'] = chapters


def coverage(inventory, texts):
    from tools.data.civ5.panels import localization_sources
    direct = {group['name'] for groups in inventory.get('groups', {}).values() for group in groups}
    for page in inventory['pages']:
        direct.add(page['name'])
        direct.update(localization_sources(page))
        direct.update(page.get('referenceNames', {}).values())
        for related in page.get('related', []):
            direct.update((related['name'], related['title']))
        if page['textFields'].get('Quote'):
            direct.add(page['textFields']['Quote'])
        for chapter in page['chapters']:
            direct.add(chapter['title'])
            for paragraph in chapter['paragraphs']:
                if isinstance(paragraph, dict):
                    direct.add(paragraph['key'])
                    direct.update(value for value in paragraph['args'] if isinstance(value, str))
                else:
                    direct.add(paragraph)
    direct = {key for key in direct if key.startswith('TXT_KEY_')}
    required = set(direct)
    pending = list(direct)
    while pending:
        key = pending.pop()
        for translations in texts.values():
            for nested in REFERENCES.findall(translations.get(key, {}).get('text', '')):
                if nested not in required:
                    required.add(nested); pending.append(nested)
    report = {'directKeys': len(direct), 'nestedKeys': len(required - direct), 'requiredKeys': len(required), 'locales': {}}
    for language, translations in texts.items():
        missing = required - translations.keys()
        report['locales'][language] = {'resolved': len(required - missing), 'missingKeys': sorted(missing),
            'fallbackKeys': sorted(key for key in missing if key in texts['en_US']),
            'unavailableKeys': sorted(key for key in missing if key not in texts['en_US'])}
    return required, report
