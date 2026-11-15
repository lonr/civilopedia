"""Strict XML localization operations shared by native capture adapters."""
import xml.etree.ElementTree as ET

FIELDS = ('Text', 'Gender', 'Plurality')
ENGLISH_TABLES = {'EnglishText', 'BaseGameText', 'FrontEndText'}

def operations(contents, root_tags=('GameData', 'GameInfo'), *, civ7_xml=False):
    root = ET.fromstring(contents)
    if root.tag not in root_tags:
        raise ValueError(f'Unsupported localization root {root.tag}')
    for table in root:
        if table.tag not in ENGLISH_TABLES | {'LocalizedText'}:
            raise ValueError(f'Unsupported localization table {table.tag}')
        for row in table:
            if row.tag not in {'Row', 'Replace', 'Delete'}:
                raise ValueError(f'Unsupported localization operation {row.tag}')
            if civ7_xml and 'Tag' not in row.attrib and 'tag' in row.attrib:
                row.set('Tag', row.attrib.pop('tag'))
            tag = row.get('Tag')
            language = 'en_US' if table.tag in ENGLISH_TABLES else row.get('Language')
            attributes = {'Tag'} | ({'Language'} if table.tag == 'LocalizedText' else set())
            if row.tag != 'Delete':
                attributes.update(FIELDS)
            if not tag or (row.tag != 'Delete' and not language) or set(row.attrib) - attributes:
                raise ValueError(f'Unsupported attributes for {row.tag} in {table.tag}')
            nil_fields = {child.tag for child in row if civ7_xml and
                          child.attrib == {'{xsi}nil': 'true'} and not child.text and not len(child)}
            if any(child.tag not in FIELDS or row.tag == 'Delete' or len(child) or
                   (child.attrib and child.tag not in nil_fields) for child in row):
                raise ValueError(f'Unsupported child fields for {row.tag} in {table.tag}')
            value = None if row.tag == 'Delete' else {
                field: None if field in nil_fields else row.get(field, row.findtext(field))
                for field in FIELDS
            }
            yield row.tag, language, tag, value
