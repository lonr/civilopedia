#!/usr/bin/env python3
"""Archive one Steam-installed V Base language pack against a verified cache."""
import argparse
from contextlib import closing
from pathlib import Path
import shutil
import tempfile
import xml.etree.ElementTree as ET

from tools.data.civ5.content import LOCALES, read_base_text
from tools.data.capture.snapshots import connect, file_record, verify, write_json


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', type=Path, required=True)
    parser.add_argument('--assets', type=Path, required=True)
    parser.add_argument('--locale', choices=LOCALES, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    snapshot = verify(args.snapshot)
    if snapshot.get('kind') != 'game-cache-capture' or snapshot.get('game') != 'civ5' or not snapshot.get('steamBuildId'):
        parser.error('Expected a verified V capture with a Steam build ID')
    if args.output.exists():
        parser.error('Output directory already exists')
    root = args.assets / 'Assets/Gameplay/XML/NewText'
    folder = next((path for path in root.iterdir() if path.name.casefold() == args.locale.casefold()), None)
    sources = sorted(folder.rglob('*.xml')) if folder else []
    if not sources:
        parser.error('Selected Base language XML is not installed')
    before = {path: file_record(path, str(path.relative_to(args.assets))) for path in sources}
    xml = {}
    for path in sources:
        for table in ET.parse(path).getroot():
            if table.tag.casefold() != ('Language_' + args.locale).casefold():
                continue
            for row in table.findall('Row'):
                tag, text = row.get('Tag'), row.findtext('Text')
                if tag and text and text.strip():
                    value = {'text': text.strip(), 'gender': row.findtext('Gender'), 'plurality': row.findtext('Plurality')}
                    if tag in xml and xml[tag] != value:
                        raise ValueError('Conflicting Base XML rows: ' + tag)
                    xml[tag] = value
    with closing(connect(args.snapshot / 'cache/Localization-BaseGame.db')) as db:
        translations = read_base_text(db, args.locale)
        english = read_base_text(db, 'en_US')
    normalized = {tag: {**value, 'text': value['text'].strip()} for tag, value in translations.items()}
    if not english or xml != normalized:
        raise ValueError('Installed XML and captured Base localization differ')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.civ5-language-', dir=args.output.parent) as temp:
        stage = Path(temp) / 'bundle'
        stage.mkdir()
        write_json(stage / 'base-text.json', translations)
        write_json(stage / 'base-english.json', english)
        for path in sources:
            target = stage / 'sources' / path.relative_to(args.assets)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
            if file_record(target, before[path]['path']) != before[path] or file_record(path, before[path]['path']) != before[path]:
                raise ValueError('Language XML changed while archiving')
        write_json(stage / 'manifest.json', {
            'schemaVersion': 1, 'kind': 'private-civ5-base-localization', 'game': 'civ5',
            'locale': args.locale, 'steamBuildId': snapshot['steamBuildId'],
            'snapshot': file_record(args.snapshot / 'manifest.json', 'manifest.json'),
            'records': len(translations), 'xmlFiles': len(sources),
            'comparison': 'All cached rows match installed XML after outer text whitespace trimming; gender and plurality match exactly.',
            'files': [file_record(path, str(path.relative_to(stage))) for path in sorted(stage.rglob('*')) if path.is_file()],
        })
        stage.rename(args.output)
    print(f'Archived {len(translations)} {args.locale} Base rows and {len(sources)} XML files: {args.output}')


if __name__ == '__main__':
    main()
