#!/usr/bin/env python3
"""Export VII inline icons using native FONTICON definitions where available."""
import argparse
from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET

from PIL import Image
from extract_civ7_portraits import extract_texture


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', required=True, type=Path)
    parser.add_argument('--blp-studio', required=True, type=Path)
    parser.add_argument('--bundle', type=Path, default=Path('data/civ7-preview'))
    parser.add_argument('--output', type=Path, default=Path('.'))
    args = parser.parse_args()
    wanted = {'YIELD_GOLD', 'YIELD_PRODUCTION'}
    for path in args.bundle.rglob('*.json'):
        wanted.update(token.upper() for token in re.findall(r'\[icon:([\w]+)\]', path.read_text(), re.I))
    definitions = defaultdict(list)
    sources = {}
    for path in sorted(args.assets.rglob('*.xml')):
        if 'icons' not in path.parts:
            continue
        for row in ET.parse(path).findall('./IconDefinitions/Row'):
            values = {**row.attrib, **{child.tag: child.text for child in row}}
            key = values.get('ID', '').upper()
            if key in wanted and values.get('Context', '') in ('', 'FONTICON'):
                definitions[key].append((values, path))
                sources[str(path.relative_to(args.assets))] = sha256(path.read_bytes()).hexdigest()
    packages = sorted(path for path in args.assets.rglob('UI*.blp')
                      if path.parent.parts[-3:] == ('Platforms', 'Mac', 'BLPs'))
    index = json.loads(subprocess.check_output([
        'node', str(Path(__file__).with_name('index_civ7_textures.mjs')),
        str(args.blp_studio), *map(str, packages),
    ]))
    textures = defaultdict(list)
    for package, rows in index.items():
        for row in rows:
            textures[row['name']].append((Path(package), row))
    cell, columns = 64, 16
    keys = sorted(wanted & definitions.keys())
    sheet = Image.new('RGBA', (cell * columns, cell * ((len(keys) + columns - 1) // columns)))
    mappings = {}
    with tempfile.TemporaryDirectory(prefix='civ7-inline-') as directory:
        for position, key in enumerate(keys):
            # FONTICON is the context used by the native rich text renderer.
            choices = sorted(definitions[key], key=lambda item: (
                item[0].get('Context') != 'FONTICON', abs(int(item[0].get('IconSize', 64)) - cell)))
            definition, source = choices[0]
            reference = definition['Path']
            name = 'TEXTURE_' + re.sub(r'^(?:blp:|fs://game/(?:core/)?)', '', reference).removesuffix('.png')
            candidates = [(package, row, package.parent / 'SHARED_DATA' / name)
                          for package, row in textures[name]
                          if (package.parent / 'SHARED_DATA' / name).is_file()]
            signatures = {(sha256(payload.read_bytes()).hexdigest(), json.dumps(row, sort_keys=True))
                          for _, row, payload in candidates}
            if len(signatures) != 1:
                raise ValueError(f'Missing or conflicting native texture: {key} ({reference})')
            package, row, payload = candidates[0]
            target = Path(directory) / (key + '.png')
            extract_texture(payload, row, target)
            x, y = position % columns * cell, position // columns * cell
            with Image.open(target) as icon:
                icon = icon.convert('RGBA')
                icon.thumbnail((cell, cell), Image.Resampling.LANCZOS)
                sheet.paste(icon, (x + (cell - icon.width) // 2, y + (cell - icon.height) // 2))
            mappings[key] = {
                'cell': cell, 'x': x, 'y': y, 'width': sheet.width, 'height': sheet.height,
                'definition': str(source.relative_to(args.assets)), 'reference': reference,
                'metadata': row, 'source': str(payload.relative_to(args.assets)),
                'sourceSha256': sha256(payload.read_bytes()).hexdigest(),
                'package': str(package.relative_to(args.assets)),
                'packageSha256': sha256(package.read_bytes()).hexdigest(),
            }
    # Some shipped translations use the old influence token without a definition.
    aliases = {'DIPLOMACY': 'YIELD_DIPLOMACY'}
    for alias, key in aliases.items():
        if alias in wanted and alias not in mappings:
            mappings[alias] = {**mappings[key], 'aliasOf': key}
    output = BytesIO()
    sheet.save(output, format='WEBP', lossless=True, exact=True)
    encoded = output.getvalue()
    digest = sha256(encoded).hexdigest()
    relative = f'/images/game/civ7-inline-{digest[:12]}.webp'
    target = args.output / 'public' / relative.lstrip('/')
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(encoded)
    report = {
        'definitions': sources,
        'parserRevision': subprocess.check_output(['git', '-C', str(args.blp_studio), 'rev-parse', 'HEAD'], text=True).strip(),
        'image': {'path': relative, 'bytes': len(encoded), 'sha256': digest},
        'icons': mappings, 'unresolved': sorted(wanted - mappings.keys()),
    }
    (args.output / 'data').mkdir(parents=True, exist_ok=True)
    (args.output / 'data/civ7-inline-icons.json').write_text(json.dumps(report, indent=2) + '\n')
    print(f'Exported {len(mappings)} icons; no native definition: {report["unresolved"]}')


if __name__ == '__main__':
    main()
