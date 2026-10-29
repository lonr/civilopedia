"""Read loose localization XML for enabled content missing from the debug cache."""
import json
import sys
from pathlib import Path
import xml.etree.ElementTree as ET
result = {}
for folder in sys.argv[1:]:
    for file in sorted(Path(folder).rglob('*.xml')):
        root = ET.parse(file).getroot()
        for table in root:
            if table.tag not in ('LocalizedText', 'EnglishText'):
                continue
            for row in table:
                tag = row.get('Tag')
                text = row.findtext('Text') or row.get('Text')
                if tag and text:
                    language = row.get('Language', 'en_US')
                    result.setdefault(language, {})[tag] = {
                        'Text': text, 'Gender': row.findtext('Gender'),
                        'Plurality': row.findtext('Plurality')}
print(json.dumps(result, ensure_ascii=False))
