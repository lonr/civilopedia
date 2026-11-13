#!/usr/bin/env python3
"""Extract verified, uncompressed CIVBIG portrait payloads from a local VII BLP."""
import argparse
from collections import Counter, defaultdict
from io import BytesIO
import json
from pathlib import Path
import re
import struct
import subprocess
import tempfile

from PIL import Image

BLOCK_BYTES = {71: 8, 72: 8, 74: 16, 75: 16, 77: 16, 78: 16, 98: 16, 99: 16}


def extract_texture(source, row, target):
    width, height = row['width'], row['height']
    levels, pixel_format = row['mipCount'], row['format']
    if (pixel_format not in BLOCK_BYTES or row['depth'] != 1 or row['arraySize'] != 1
            or row['swizzle'] != 0 or not 0 < width <= 8192 or not 0 < height <= 8192
            or not 0 < levels <= max(width, height).bit_length()):
        raise ValueError('Unsupported texture layout')
    block_size = BLOCK_BYTES[pixel_format]
    mip_sizes = [((max(1, width >> level) + 3) // 4) * ((max(1, height >> level) + 3) // 4)
                 * block_size for level in range(levels)]
    data = source.read_bytes()
    if len(data) < 16 or data[:8] != b'CIVBIG\0\0':
        raise ValueError('Invalid CIVBIG header')
    size, offset, kind = struct.unpack_from('<IHH', data, 8)
    if kind != 1 or offset < 16 or offset + size > len(data):
        raise ValueError('Invalid CIVBIG texture extent')
    if size != sum(mip_sizes):
        raise ValueError('Payload is compressed or has a different mip layout')
    # Expose the top mip as a DX10 DDS in memory for Pillow's decoder.
    header = bytearray(148)
    header[:4] = b'DDS '
    struct.pack_into('<5I', header, 4, 124, 0x81007, height, width, mip_sizes[0])
    struct.pack_into('<II4s', header, 76, 32, 4, b'DX10')
    struct.pack_into('<I', header, 108, 0x1000)
    struct.pack_into('<5I', header, 128, pixel_format, 3, 0, 1, 0)
    with Image.open(BytesIO(header + data[offset:offset + mip_sizes[0]])) as image:
        image.convert('RGBA').save(target)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--blp-studio', required=True, type=Path)
    parser.add_argument('--assets', required=True, type=Path, help='Contents/Resources of the installed app')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()

    from sys import path
    path.insert(0, str(Path(__file__).resolve().parents[1]))
    from snapshots import file_record, verify, write_json

    manifest = verify(args.candidate)
    if manifest.get('kind') != 'private-civ7-pilot' or args.output.exists():
        parser.error('Expected a verified VII candidate and a new output directory')
    wanted = set()
    for age in manifest['snapshots']:
        inventory = json.loads((args.candidate / age / 'inventory.json').read_text())
        for setting in ('withSSO', 'withoutSSO'):
            for page in inventory[setting]['pages']:
                portrait = page['portrait'] or {}
                wanted.update(row['Path'] for row in portrait.get('definitions', []))
                if portrait.get('path'):
                    wanted.add(portrait['path'])

    assets = args.assets.resolve()
    packages = sorted(path for prefix in (assets / 'Base', assets / 'DLC') for path in
                      prefix.rglob('UI*.blp') if path.parent.parts[-3:] == ('Platforms', 'Mac', 'BLPs'))
    if not packages:
        parser.error('No Mac UI packages found')
    index = json.loads(subprocess.check_output([
        'node', str(Path(__file__).with_name('index_civ7_textures.mjs')),
        str(args.blp_studio), *map(str, packages),
    ]))
    textures = defaultdict(list)
    for package, rows in index.items():
        for row in rows:
            if row['name']:
                textures[row['name']].append((Path(package), row))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.civ7-portraits-', dir=args.output.parent) as directory:
        stage = Path(directory) / 'artwork'
        stage.mkdir()
        entries = {}
        for reference in sorted(wanted):
            match = re.fullmatch(r'(?:blp:|fs://game/(?:core/)?)([A-Za-z0-9_.-]+)', reference)
            if not match:
                entries[reference] = {'status': 'unsupported-reference'}
                continue
            name = 'TEXTURE_' + match[1].removesuffix('.png')
            candidates = []
            for package, row in textures[name]:
                source = package.parent / 'SHARED_DATA' / name
                if source.is_file():
                    candidates.append((package, row, source, file_record(source, str(source.relative_to(assets)))))
            if not candidates:
                entries[reference] = {'status': 'no-texture-found'}
                continue
            signatures = {(record['sha256'], json.dumps(row, sort_keys=True)) for _, row, _, record in candidates}
            if len(signatures) != 1:
                entries[reference] = {'status': 'ambiguous-texture', 'sources': [record for _, _, _, record in candidates]}
                continue
            package, row, source, record = candidates[0]
            target = stage / (name + '.png')
            try:
                extract_texture(source, row, target)
            except (ValueError, OSError) as error:
                target.unlink(missing_ok=True)
                entries[reference] = {'status': 'unsupported', 'reason': str(error)}
                continue
            entries[reference] = {
                'status': 'extracted', 'metadata': row,
                'source': record,
                'package': str(package.relative_to(assets)),
                'image': file_record(target, target.name),
            }
        write_json(stage / 'artwork-report.json', {
            'packages': [file_record(package, str(package.relative_to(assets))) for package in packages],
            'parserRevision': subprocess.check_output(['git', '-C', str(args.blp_studio), 'rev-parse', 'HEAD'], text=True).strip(),
            'candidate': file_record(args.candidate / 'manifest.json', 'manifest.json'),
            'counts': Counter(row['status'] for row in entries.values()),
            'portraits': entries,
        })
        stage.rename(args.output)


if __name__ == '__main__':
    main()
