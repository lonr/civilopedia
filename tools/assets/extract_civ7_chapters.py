#!/usr/bin/env python3
"""Export VII's native Civilopedia section textures as a lossless sprite."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from PIL import Image
from extract_civ7_portraits import extract_texture


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', required=True, type=Path, help='Installed app Contents/Resources')
    parser.add_argument('--blp-studio', required=True, type=Path)
    parser.add_argument('--output', type=Path, default=Path('.'))
    args = parser.parse_args()
    source = args.assets / 'Base/modules/base-standard/data/civilopedia.xml'
    sections = ET.parse(source).findall('./CivilopediaSections/Row')
    if not sections or len({row.attrib['SectionID'] for row in sections}) != len(sections):
        raise ValueError('Expected unique native Civilopedia sections')
    sections.sort(key=lambda row: int(row.attrib['SortIndex']))
    package = args.assets / 'DLC/boot-shell/Platforms/Mac/BLPs/UI.blp'
    index = json.loads(subprocess.check_output([
        'node', str(Path(__file__).with_name('index_civ7_textures.mjs')),
        str(args.blp_studio), str(package),
    ]))[str(package)]
    cell = 64
    sheet = Image.new('RGBA', (cell * len(sections), cell))
    mappings = {}
    with tempfile.TemporaryDirectory(prefix='civ7-chapters-') as directory:
        for position, section in enumerate(sections):
            texture = 'TEXTURE_' + section.attrib['Icon']
            matches = [row for row in index if row['name'] == texture]
            if len(matches) != 1 or (matches[0]['width'], matches[0]['height']) != (cell, cell):
                raise ValueError(f'Expected one native 64px texture for {texture}')
            payload = package.parent / 'SHARED_DATA' / texture
            target = Path(directory) / (texture + '.png')
            extract_texture(payload, matches[0], target)
            with Image.open(target) as image:
                sheet.paste(image.convert('RGBA'), (position * cell, 0))
            mappings[section.attrib['SectionID'].lower().replace('_', '-')] = {
                'cell': cell, 'x': position * cell, 'y': 0, 'width': sheet.width, 'height': sheet.height,
                'icon': section.attrib['Icon'], 'metadata': matches[0],
                'source': str(payload.relative_to(args.assets)),
                'sourceSha256': sha256(payload.read_bytes()).hexdigest(),
            }
    output = BytesIO()
    sheet.save(output, format='WEBP', lossless=True, exact=True)
    encoded = output.getvalue()
    digest = sha256(encoded).hexdigest()
    relative = f'/images/game/civ7-chapters-{digest[:12]}.webp'
    target = args.output / 'public' / relative.lstrip('/')
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(encoded)
    report = {
        'source': str(source.relative_to(args.assets)), 'sourceSha256': sha256(source.read_bytes()).hexdigest(),
        'package': str(package.relative_to(args.assets)), 'packageSha256': sha256(package.read_bytes()).hexdigest(),
        'parserRevision': subprocess.check_output(['git', '-C', str(args.blp_studio), 'rev-parse', 'HEAD'], text=True).strip(),
        'image': {'path': relative, 'bytes': len(encoded), 'sha256': digest}, 'sections': mappings,
    }
    (args.output / 'data').mkdir(parents=True, exist_ok=True)
    (args.output / 'data/civ7-chapter-icons.json').write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
