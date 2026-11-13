#!/usr/bin/env python3
"""Extract the Brave New World pilot portraits from a local FPK atlas."""
import argparse
from contextlib import closing
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct

from PIL import Image

from snapshots import connect, file_record, verify, write_json

SAMPLES = ('units/UNIT_CARAVAN', 'units/UNIT_ARCHAEOLOGIST')


def extract_dds(archive, wanted):
    with archive.open('rb') as stream:
        if stream.read(10) != b'\x06\0\0\0FPK_\0\0':
            raise ValueError(f'Unsupported FPK header: {archive}')
        count, = struct.unpack('<I', stream.read(4))
        file_size = archive.stat().st_size
        matches = []
        for _ in range(count):
            length, = struct.unpack('<I', stream.read(4))
            if not 0 < length <= 4096:
                raise ValueError(f'Invalid FPK filename length: {length}')
            name = stream.read(length).decode('ascii')
            padding, = struct.unpack('<I', stream.read(4))
            if padding > 3:
                raise ValueError(f'Invalid FPK entry padding: {padding}')
            stream.read(4 + padding)
            size, offset = struct.unpack('<II', stream.read(8))
            if name.casefold() == wanted.casefold():
                matches.append((size, offset))
        if len(matches) != 1:
            raise ValueError(f'Expected one FPK entry for {wanted}, found {len(matches)}')
        size, offset = matches[0]
        if offset < stream.tell() or offset + size > file_size:
            raise ValueError(f'FPK entry outside data bounds: {wanted}')
        stream.seek(offset)
        data = stream.read(size)
        if not data.startswith(b'DDS '):
            raise ValueError(f'FPK entry is not a DDS: {wanted}')
        return data


def unpack_portrait(atlas, index_dds, size, columns, rows, index):
    tile = 4
    index_width, index_height = columns * size // tile, rows * size // tile
    height, width = struct.unpack_from('<II', index_dds, 12)
    header = struct.unpack_from('<8I', index_dds, 76)
    if ((width, height) != (index_width, index_height)
            or header != (32, 0x20000, 0, 16, 0xffff, 0, 0, 0)
            or len(index_dds) != 128 + 2 * width * height
            or atlas.width % tile or atlas.height % tile):
        raise ValueError('Unsupported packed atlas dimensions or format')
    tiles_per_cell = size // tile
    start_x = (index % columns) * tiles_per_cell
    start_y = (index // columns) * tiles_per_cell
    atlas_columns, atlas_rows = atlas.width // tile, atlas.height // tile
    portrait = Image.new('RGBA', (size, size))
    for y in range(tiles_per_cell):
        for x in range(tiles_per_cell):
            offset = 128 + 2 * ((start_y + y) * width + start_x + x)
            tile_index, = struct.unpack_from('<H', index_dds, offset)
            if tile_index >= atlas_columns * atlas_rows:
                raise ValueError('Packed portrait references a tile outside the atlas')
            left = (tile_index % atlas_columns) * tile
            top = (tile_index // atlas_columns) * tile
            portrait.paste(atlas.crop((left, top, left + tile, top + tile)), (x * tile, y * tile))
    return portrait


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', required=True, type=Path)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--assets', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    verify(args.snapshot)
    manifest = verify(args.candidate)
    if manifest.get('profile') != 'brave-new-world' or manifest['snapshot'] != file_record(args.snapshot / 'manifest.json', 'manifest.json'):
        parser.error('Expected the Brave New World candidate from this capture')
    inventory = json.loads((args.candidate / 'inventory.json').read_text())
    pages = {page['key']: page for page in inventory['pages']}
    archive = args.assets / 'Resource/DX9/Expansion2UITextures.fpk'
    args.output.mkdir(parents=True)
    report = {}
    with closing(connect(args.snapshot / 'cache/Civ5DebugDatabase.db')) as db:
        for key in SAMPLES:
            portrait = pages[key]['artwork']
            size = 256
            row = db.execute('SELECT * FROM IconTextureAtlases WHERE Atlas = ? AND IconSize = ?',
                             (portrait['atlas'], size)).fetchone()
            index = portrait['index']
            columns, rows = int(row['IconsPerRow']), int(row['IconsPerColumn'])
            if not 0 <= index < columns * rows:
                raise ValueError(f'Portrait cell outside atlas grid: {key}')
            data = extract_dds(archive, row['Filename'])
            index_name = Path(row['Filename']).stem + '-index.dds'
            index_dds = extract_dds(archive, index_name)
            with Image.open(BytesIO(data)) as atlas:
                target = args.output / f"{pages[key]['id']}.png"
                unpack_portrait(atlas, index_dds, size, columns, rows, index).save(target)
            report[key] = {
                **portrait, 'size': size, 'archive': str(archive.relative_to(args.assets)),
                'texture': row['Filename'], 'ddsSha256': sha256(data).hexdigest(),
                'indexTexture': index_name, 'indexSha256': sha256(index_dds).hexdigest(),
                'image': file_record(target, target.name),
            }
    write_json(args.output / 'artwork-report.json', report)


if __name__ == '__main__':
    main()
