#!/usr/bin/env python3
"""Extract profile-specific Civilization V portraits from verified atlas requests."""
import argparse
from contextlib import closing
from hashlib import sha256
from io import BytesIO
from functools import lru_cache
import json
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

from PIL import Image

from tools.data.capture.snapshots import connect, file_record, verify, write_json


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
    height, width = struct.unpack_from('<II', index_dds, 12)
    header = struct.unpack_from('<8I', index_dds, 76)
    if (header != (32, 0x20000, 0, 16, 0xffff, 0, 0, 0)
            or len(index_dds) != 128 + 2 * width * height or not width or not height):
        raise ValueError('Unsupported packed atlas dimensions or format')
    maximum = max(struct.unpack_from('<' + 'H' * (width * height), index_dds, 128))
    # The packed texture includes a partially filled final row. The index can
    # trim unused rows AND columns from the declared native grid. Select only
    # an unambiguous tile geometry whose referenced range reaches that row.
    candidates = [tile for tile in (2, 4, 8)
                  if atlas.width % tile == 0 and atlas.height % tile == 0
                  and width * tile <= columns * size and height * tile <= rows * size
                  and maximum // (atlas.width // tile) == atlas.height // tile - 1]
    if len(candidates) != 1:
        raise ValueError('Ambiguous packed atlas tile geometry')
    tile = candidates[0]
    tiles_per_cell = size // tile
    start_x = (index % columns) * tiles_per_cell
    start_y = (index // columns) * tiles_per_cell
    if start_x + tiles_per_cell > width or start_y + tiles_per_cell > height:
        raise ValueError('Portrait cell outside packed index bounds')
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


def index_archive(archive):
    entries = {}
    with archive.open('rb') as stream:
        if stream.read(10) != b'\x06\0\0\0FPK_\0\0':
            raise ValueError(f'Unsupported FPK header: {archive}')
        count, = struct.unpack('<I', stream.read(4))
        for _ in range(count):
            length, = struct.unpack('<I', stream.read(4))
            if not 0 < length <= 4096:
                raise ValueError('Invalid FPK name length')
            name = stream.read(length).decode('ascii')
            padding, = struct.unpack('<I', stream.read(4))
            if padding > 3:
                raise ValueError('Invalid FPK padding')
            stream.read(4 + padding)
            size, offset = struct.unpack('<II', stream.read(8))
            entries[name.casefold()] = (size, offset)
        boundary = stream.tell()
        file_size = archive.stat().st_size
        if any(offset < boundary or offset + size > file_size for size, offset in entries.values()):
            raise ValueError('FPK entry outside archive bounds')
    return entries


def pack_portraits(output, report):
    """Reuse the application's existing sprite geometry and keep asset headroom."""
    unique = {}
    for row in report.values():
        if row['key'].startswith('home/') or 'atlas' not in row:
            continue
        unique.setdefault(row['image']['sha256'], []).append(row)
    entries = sorted(unique.items())
    for start in range(0, len(entries), 64):
        batch = entries[start:start + 64]
        columns, cell = 8, 256
        height = ((len(batch) + columns - 1) // columns) * cell
        sheet = Image.new('RGBA', (columns * cell, height))
        profile = batch[0][1][0]['profile']
        target = output / profile / 'sheets' / f'portraits-{start // 64}.png'
        target.parent.mkdir(parents=True, exist_ok=True)
        for index, (_, rows) in enumerate(batch):
            x, y = index % columns * cell, index // columns * cell
            with Image.open(output / rows[0]['image']['path']) as portrait:
                sheet.paste(portrait, (x, y))
        sheet.save(target)
        record = file_record(target, str(target.relative_to(output)))
        for index, (_, rows) in enumerate(batch):
            for row in rows:
                row['sprite'] = {'image': record, 'cell': row['size'], 'x': index % columns * cell,
                                 'y': index // columns * cell, 'width': sheet.width, 'height': sheet.height}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--snapshot', required=True, type=Path)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--assets', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    verify(args.snapshot)
    manifest = verify(args.candidate)
    if manifest.get('game') != 'civ5' or manifest['snapshot'] != file_record(args.snapshot / 'manifest.json', 'manifest.json'):
        parser.error('Expected a V candidate from this capture')
    inventory = json.loads((args.candidate / 'inventory.json').read_text())
    archives = {archive: index_archive(archive) for archive in sorted((args.assets / 'Resource/DX9').glob('*.fpk'))}
    loose = {}
    for path in sorted((args.assets / 'Assets').rglob('*')):
        if path.suffix.casefold() == '.dds':
            loose.setdefault(path.name.casefold(), []).append(path)
    cache = {}
    def texture(name):
        key = name.casefold()
        if key in cache:
            return cache[key]
        matches = []
        for path in loose.get(key, []):
            matches.append((path.read_bytes(), str(path.relative_to(args.assets))))
        for archive, entries in archives.items():
            if key in entries:
                size, offset = entries[key]
                with archive.open('rb') as stream:
                    stream.seek(offset)
                    matches.append((stream.read(size), str(archive.relative_to(args.assets))))
        if not matches:
            raise ValueError('Texture unavailable: ' + name)
        if key in ('fonticons.dds', 'fonticons-index.dds'):
            # V's shared UI patch overrides the Base font; expansion UI may
            # override it again. Keep the DDS/index pair in the same layer.
            priority = (["Resource/DX9/Expansion2UITextures.fpk"] if manifest['profile'] == 'brave-new-world' else [])
            if manifest['profile'] != 'base':
                priority.append('Resource/DX9/Expansion1UITextures.fpk')
            with closing(connect(args.snapshot / 'cache/Localization-Merged.db')) as merged:
                shared = any('Localization-Upgrade 1.db' in row['Path'] for row in merged.execute('SELECT Path FROM ScannedFiles'))
            if shared:
                priority.append('Resource/DX9/Upgrade1Textures.fpk')
            priority.append('Resource/DX9/UITextures.fpk')
            matches = next(([match for match in matches if match[1] == owner] for owner in priority if any(match[1] == owner for match in matches)), [])
            if not matches:
                raise ValueError('Native font overlay unavailable: ' + name)
        if len({sha256(data).hexdigest() for data, _ in matches}) != 1:
            raise ValueError('Conflicting texture sources: ' + name)
        cache[key] = matches[0]
        return matches[0]
    @lru_cache(maxsize=8)
    def decoded(name):
        data, _ = texture(name)
        with Image.open(BytesIO(data)) as atlas:
            return atlas.convert('RGBA')

    args.output.mkdir(parents=True)
    report, gaps = {}, {}
    profile = manifest['profile']
    with closing(connect(args.snapshot / 'cache/Civ5DebugDatabase.db')) as db:
        for page in inventory['pages'] + inventory.get('artworkRequests', []):
            if not page.get('artwork'):
                continue
            request = page['artwork']
            try:
                filename = request.get('texture')
                if filename:
                    size, index, columns, rows = 256, 0, 1, 1
                else:
                    row = db.execute('SELECT * FROM IconTextureAtlases WHERE Atlas = ? AND IconSize <= 256 ORDER BY IconSize DESC LIMIT 1', (request['atlas'],)).fetchone()
                    if row is None:
                        raise ValueError('Atlas unavailable')
                    filename = row['Filename']
                    size, index = int(row['IconSize']), request['index']
                    columns, rows = int(row['IconsPerRow']), int(row['IconsPerColumn'])
                if not 0 <= index < columns * rows:
                    raise ValueError('Portrait cell outside atlas grid')
                data, source = texture(filename)
                index_name = Path(filename).stem + '-index.dds'
                atlas = decoded(filename)
                if atlas.size == (columns * size, rows * size):
                    left, top = index % columns * size, index // columns * size
                    portrait = atlas.convert('RGBA').crop((left, top, left + size, top + size))
                    index_record = {}
                else:
                    index_dds, index_source = texture(index_name)
                    portrait = unpack_portrait(atlas.convert('RGBA'), index_dds, size, columns, rows, index)
                    index_record = {'indexTexture': index_name, 'indexSource': index_source, 'indexSha256': sha256(index_dds).hexdigest()}
                target = args.output / profile / (page['id'] + '.png')
                target.parent.mkdir(exist_ok=True)
                portrait.save(target)
                report[profile + '/' + page['key']] = {
                    **request, 'profile': profile, 'key': page['key'], 'size': size, 'archive': source,
                    'texture': filename, 'ddsSha256': sha256(data).hexdigest(), **index_record,
                    'image': file_record(target, str(target.relative_to(args.output))),
                }
            except (ValueError, OSError, NotImplementedError) as error:
                gaps[page['key']] = str(error)
        for name in inventory.get('inlineIcons', []):
            key = 'icons/' + name
            try:
                alias = {'ICON_FAITH': 'ICON_PEACE', 'ICON_SCIENCE': 'ICON_RESEARCH', 'ICON_OIL': 'ICON_RES_OIL', 'ICON_HAPPINESS': 'ICON_HAPPINESS_1', 'ICON_RES_HORSES': 'ICON_RES_HORSE'}.get(name, name)
                mapping = db.execute('SELECT IconFontMapping.*, IconFontTextures.IconFontTextureFile FROM IconFontMapping JOIN IconFontTextures USING(IconFontTexture) WHERE IconName = ?', (alias,)).fetchone()
                if mapping is None:
                    raise ValueError('Native font mapping unavailable')
                definitions = sorted((args.assets / 'Assets').rglob(mapping['IconFontTextureFile'] + '.ggxml'))
                if not definitions:
                    raise ValueError('Native glyph definition unavailable')
                selections = []
                for definition in definitions:
                    root = ET.parse(definition).getroot()
                    glyph = root.find(f'./glyphs/glyph[@ch="{mapping["IconMapping"]}"]')
                    if glyph is not None:
                        selections.append((definition, root.find('./textures/texture').get('src'), tuple(int(glyph.get(field)) for field in ('u', 'v', 'width', 'height'))))
                if not selections or len({(texture_name, geometry) for _, texture_name, geometry in selections}) != 1:
                    raise ValueError('Missing or conflicting native glyph geometry')
                definition, texture_name, (x, y, width, height) = selections[0]
                data, source = texture(texture_name)
                atlas = decoded(texture_name)
                root = ET.parse(definition).getroot()
                expected = (int(root.find('textures').get('width')), int(root.find('textures').get('height')))
                index_record = {}
                if atlas.size != expected:
                    if expected[0] != expected[1]:
                        raise ValueError('Unsupported rectangular packed font texture')
                    index_name = Path(texture_name).stem + '-index.dds'
                    index_dds, index_source = texture(index_name)
                    atlas = unpack_portrait(atlas, index_dds, expected[0], 1, 1, 0)
                    index_record = {'indexTexture': index_name, 'indexSource': index_source, 'indexSha256': sha256(index_dds).hexdigest()}
                if x < 0 or y < 0 or x + width > atlas.width or y + height > atlas.height:
                    raise ValueError('Native glyph outside texture bounds')
                size = max(width, height)
                portrait = Image.new('RGBA', (size, size))
                portrait.paste(atlas.crop((x, y, x + width, y + height)), (0, 0))
                target = args.output / profile / (name + '.png')
                portrait.save(target)
                report[profile + '/' + key] = {
                    'profile': profile, 'key': key, 'size': size, 'atlas': mapping['IconFontTexture'], 'index': mapping['IconMapping'],
                    'archive': source, 'texture': texture_name, 'ddsSha256': sha256(data).hexdigest(), **index_record,
                    'glyphDefinition': file_record(definition, str(definition.relative_to(args.assets))),
                    'nativeIcon': alias, 'glyph': {'x': x, 'y': y, 'width': width, 'height': height}, 'image': file_record(target, str(target.relative_to(args.output))),
                }
            except (ValueError, OSError, NotImplementedError) as error:
                gaps[key] = str(error)
    pack_portraits(args.output, report)
    write_json(args.output / 'artwork-report.json', report)
    write_json(args.output / 'artwork-coverage.json', {
        'profile': profile, 'candidate': file_record(args.candidate / 'manifest.json', 'manifest.json'),
        'requested': len(report) + len(gaps), 'resolved': len(report), 'missing': gaps,
        'withoutRequest': [page['key'] for page in inventory['pages'] if not page.get('artwork')],
    })
    print(f'{profile}: {len(report)} portraits, {len(gaps)} gaps')


if __name__ == '__main__':
    main()
