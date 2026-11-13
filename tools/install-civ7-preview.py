#!/usr/bin/env python3
"""Install a verified Civilization VII export as optional Astro build input."""
import argparse
import json
from pathlib import Path
import shutil
import tempfile

from snapshots import ROOT, file_record, verify, write_json

AGES = ('AGE_ANTIQUITY', 'AGE_EXPLORATION', 'AGE_MODERN')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--artwork', required=True, type=Path)
    args = parser.parse_args()
    source = verify(args.candidate)
    if source.get('kind') != 'private-civ7-pilot':
        parser.error('Expected a verified Civilization VII candidate')
    report_path = args.artwork / 'artwork-report.json'
    report = json.loads(report_path.read_text())
    if report['candidate'] != file_record(args.candidate / 'manifest.json', 'manifest.json'):
        parser.error('Artwork was generated for a different candidate')

    destination = ROOT / 'data/civ7-preview'
    if destination.exists():
        parser.error(f'Move the previous preview bundle before installing: {destination}')
    with tempfile.TemporaryDirectory(prefix='.civ7-preview-', dir=destination.parent) as temp:
        stage = Path(temp) / 'bundle'
        (stage / 'portraits').mkdir(parents=True)
        images = {}
        for reference, portrait in report['portraits'].items():
            if portrait['status'] != 'extracted':
                continue
            image = portrait['image']
            name = image['path']
            if Path(name).name != name or not name.endswith('.png'):
                raise ValueError(f'Unexpected portrait filename: {name}')
            path = args.artwork / name
            if file_record(path, name) != image:
                raise ValueError(f'Artwork checksum mismatch: {name}')
            shutil.copyfile(path, stage / 'portraits' / name)
            images[reference] = name

        for age in AGES:
            age_path = args.candidate / age
            model = json.loads((age_path / 'inventory.json').read_text())['withSSO']
            for page in model['pages']:
                portrait = page['portrait'] or {}
                references = ([portrait['path']] if 'path' in portrait else
                              [row['Path'] for row in sorted(portrait.get('definitions', []),
                                                           key=lambda row: row['IconSize'], reverse=True)])
                if any(reference not in images for reference in references):
                    raise ValueError(f'Missing verified portrait for {age}/{page["key"]}')
                page['portrait'] = images[references[0]] if references else None
            target = stage / age
            target.mkdir()
            write_json(target / 'content.json', {
                'sections': model['sections'], 'groups': model['groups'], 'pages': model['pages'],
            })
            shutil.copytree(age_path / 'locales', target / 'locales')
        write_json(stage / 'manifest.json', {
            'schemaVersion': 1, 'steamBuildId': source['steamBuildId'], 'setting': 'withSSO',
            'candidate': report['candidate'], 'artwork': file_record(report_path, report_path.name),
            'files': [file_record(path, str(path.relative_to(stage))) for path in sorted(stage.rglob('*'))
                      if path.is_file()],
        })
        stage.rename(destination)
    print(f'Installed Civilization VII preview bundle with {len(images)} portrait references')


if __name__ == '__main__':
    main()
