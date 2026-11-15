#!/usr/bin/env python3
"""Extract verified Firaxis CIVBLP v2 block-indexed UI textures to PNG.

Python 3 standard library only. This is not a Warcraft BLP decoder or a general
Civ VI model/material unpacker. Unsupported layouts are reported, never guessed.
Inputs are opened read-only. Output records retain package hashes and offsets.
"""
from __future__ import annotations
import argparse
import hashlib
import json
import mmap
import re
import struct
import zlib
from pathlib import Path

PNG_SIGNATURE = b'\x89PNG\r\n\x1a\n'


def fnv1a(name: str) -> int:
    value = 2166136261
    for byte in name.encode('ascii'):
        value = ((value ^ byte) * 16777619) & 0xffffffff
    return value


def named_strings(metadata: bytes):
    """Find serialized ASCII Storage{capacity,length,text} records."""
    names = {}
    for match in re.finditer(rb'[A-Za-z_][A-Za-z_0-9. -]{1,254}\x00', metadata):
        at = match.start()
        if at < 8:
            continue
        name = match.group()[:-1].decode('ascii')
        capacity, length = struct.unpack_from('<II', metadata, at - 8)
        if length == len(name) and length < capacity <= length + 16:
            names[name] = at
    return names


def descriptors(metadata: bytes, name: str, payload_size: int, resources=None, raw_count=0):
    """Join BCTexturePackageEntry and R32_UINT TBufferEntry by exact name hash.

    Field locations are verified against the local v2 serialized UI packages.
    Texture blocks and index offsets count uint32 words. Each buffer is embedded
    at its declared byte offset from bigDataOffset (not concatenated by guess).
    """
    occurrences = [m.start() for m in re.finditer(re.escape(struct.pack('<I', fnv1a(name))), metadata)]
    buffers, textures = [], []
    for at in occurrences:
        if at >= 48 and at + 24 <= len(metadata):
            offset, size, flags = struct.unpack_from('<QII', metadata, at - 16)
            elements, fmt = struct.unpack_from('<II', metadata, at + 16)
            if flags == 0 and size > 0 and fmt == 42 and elements * 4 == size and offset % 512 == 0 and offset + size <= payload_size:
                buffers.append({'offset': offset, 'size': size, 'recordOffset': at - 48})
        if at + 44 > len(metadata):
            continue
        flags, page = struct.unpack_from('<II', metadata, at + 8)
        x, y, width, height = struct.unpack_from('<4H', metadata, at + 16)
        block_offset = struct.unpack_from('<Q', metadata, at + 28)[0]
        index_offset = struct.unpack_from('<I', metadata, at + 36)[0]
        block, index_bytes = struct.unpack_from('<HH', metadata, at + 40)
        if flags == 2 and x == y == 0 and 0 < width <= 16384 and 0 < height <= 16384 and block in (1, 2, 4, 8, 16) and index_bytes in (1, 2, 4):
            textures.append({'width': width, 'height': height, 'blockSize': block, 'indexBytes': index_bytes, 'blockOffset': block_offset * 4, 'indexOffset': index_offset * 4, 'page': page, 'recordOffset': at - 64})
    matches = []
    for texture in textures:
        count = ((texture['width'] + texture['blockSize'] - 1) // texture['blockSize']) * ((texture['height'] + texture['blockSize'] - 1) // texture['blockSize'])
        candidates = [resources[texture['page'] - raw_count]] if resources is not None and 0 <= texture['page'] - raw_count < len(resources) else buffers
        for buffer in candidates:
            tile_bytes = texture['blockSize'] ** 2 * 4
            pool_size = texture['indexOffset'] - texture['blockOffset']
            if pool_size <= 0 or pool_size % tile_bytes:
                continue
            # This variant stores exactly the tile dictionary followed by indices.
            if (texture['indexOffset'] + count * texture['indexBytes'] + 3) // 4 * 4 != buffer['size']:
                continue
            matches.append({'texture': texture, 'buffer': buffer})
    if len(matches) != 1:
        raise ValueError(f'{name}: expected one validated texture/buffer pair, found {len(matches)}')
    return matches[0]


def raw_page(metadata: bytes, name: str, payload_size: int):
    """Read an embedded DXGI_FORMAT_R8G8B8A8_UNORM page with mipmaps."""
    matches = []
    for match in re.finditer(re.escape(struct.pack('<I', fnv1a(name))), metadata):
        at = match.start()
        if at < 48 or at + 52 > len(metadata):
            continue
        offset, size, flags = struct.unpack_from('<QII', metadata, at - 16)
        fmt, width, height, depth, array = struct.unpack_from('<5H', metadata, at + 40)
        mips = metadata[at + 50]
        if flags != 0 or fmt != 28 or not (0 < width <= 16384 and 0 < height <= 16384) or depth != 1 or array != 1 or not (0 < mips <= 16):
            continue
        expected = sum(max(1, width >> level) * max(1, height >> level) * 4 for level in range(mips))
        if offset % 512 or expected != size or offset + size > payload_size:
            continue
        matches.append({'offset': offset, 'size': size, 'width': width, 'height': height, 'mips': mips, 'format': fmt, 'recordOffset': at - 48})
    if len(matches) != 1:
        raise ValueError(f'{name}: expected one validated RGBA page, found {len(matches)}')
    return matches[0]


def buffer_table(metadata: bytes, names: dict, payload_size: int):
    buffers = {}
    raw_count = 0
    for name in names:
        if re.fullmatch(r'Page_\d+', name):
            raw_count = max(raw_count, int(name[5:]) + 1)
        for match in re.finditer(re.escape(struct.pack('<I', fnv1a(name))), metadata):
            at = match.start()
            if at < 48 or at + 24 > len(metadata):
                continue
            offset, size, flags = struct.unpack_from('<QII', metadata, at - 16)
            elements, fmt = struct.unpack_from('<II', metadata, at + 16)
            if flags == 0 and size > 0 and fmt == 42 and elements * 4 == size and offset % 512 == 0 and offset + size <= payload_size:
                buffers[at] = {'offset': offset, 'size': size, 'recordOffset': at - 48, 'name': name}
    return [buffers[key] for key in sorted(buffers)], raw_count


def texture_descriptor(metadata: bytes, name: str, payload_size: int, resources=None, raw_count=0):
    try:
        return {'kind': 'indexed-rgba-blocks', **descriptors(metadata, name, payload_size, resources, raw_count)}
    except ValueError:
        pass
    candidates = []
    for match in re.finditer(re.escape(struct.pack('<I', fnv1a(name))), metadata):
        at = match.start()
        if at < 64 or at + 28 > len(metadata):
            continue
        flags, page_index = struct.unpack_from('<II', metadata, at + 8)
        x, y, width, height = struct.unpack_from('<4H', metadata, at + 16)
        if flags != 2 or page_index > 1024 or width == 0 or height == 0:
            continue
        try:
            page = raw_page(metadata, f'Page_{page_index}', payload_size)
        except ValueError:
            continue
        if x + width <= page['width'] and y + height <= page['height']:
            candidates.append({'kind': 'rgba-page-region', 'texture': {'width': width, 'height': height, 'x': x, 'y': y, 'page': page_index, 'recordOffset': at - 64}, 'buffer': page})
    if len(candidates) != 1:
        raise ValueError(f'{name}: no unambiguous supported texture descriptor')
    return candidates[0]


def decode_texture(payload, record: dict) -> bytes:
    if record['kind'] == 'indexed-rgba-blocks':
        return decode_rgba(payload, record['texture'])
    texture, page = record['texture'], record['buffer']
    width, height, x, y = (texture[key] for key in ('width', 'height', 'x', 'y'))
    return b''.join(payload[((y + row) * page['width'] + x) * 4:((y + row) * page['width'] + x + width) * 4] for row in range(height))


def decode_rgba(payload, texture: dict) -> bytes:
    width, height, block = texture['width'], texture['height'], texture['blockSize']
    index_bytes, index_start, block_start = texture['indexBytes'], texture['indexOffset'], texture['blockOffset']
    tile_bytes = block * block * 4
    pool_count = (index_start - block_start) // tile_bytes
    blocks_wide, blocks_high = (width + block - 1) // block, (height + block - 1) // block
    required = index_start + blocks_wide * blocks_high * index_bytes
    if len(payload) != (required + 3) // 4 * 4 or any(payload[required:]):
        raise ValueError('Index stream length does not match texture dimensions')
    result = bytearray(width * height * 4)
    for by in range(blocks_high):
        for bx in range(blocks_wide):
            index_at = index_start + (by * blocks_wide + bx) * index_bytes
            index = int.from_bytes(payload[index_at:index_at + index_bytes], 'little')
            if index >= pool_count:
                raise ValueError(f'Tile index {index} exceeds dictionary size {pool_count}')
            tile_at = block_start + index * tile_bytes
            for dy in range(min(block, height - by * block)):
                row_bytes = min(block, width - bx * block) * 4
                dest = ((by * block + dy) * width + bx * block) * 4
                source = tile_at + dy * block * 4
                result[dest:dest + row_bytes] = payload[source:source + row_bytes]
    return bytes(result)


def png_bytes(width: int, height: int, rgba: bytes) -> bytes:
    if len(rgba) != width * height * 4:
        raise ValueError('Incorrect RGBA length')
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind + data) & 0xffffffff)
    rows = b''.join(b'\0' + rgba[y * width * 4:(y + 1) * width * 4] for y in range(height))
    return PNG_SIGNATURE + chunk(b'IHDR', struct.pack('>2I5B', width, height, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


def extract(package: Path, output: Path, only: set[str] | None = None):
    report = {'package': str(package.resolve()), 'selection': sorted(only) if only else None, 'textures': [], 'unsupported': []}
    with package.open('rb') as file, mmap.mmap(file.fileno(), 0, access=mmap.ACCESS_READ) as data:
        if len(data) < 28:
            raise ValueError('Truncated BLP header')
        magic, version, metadata_start, metadata_size, payload_start, count, size = struct.unpack_from('<6sH5I', data)
        if magic != b'CIVBLP' or version != 2:
            raise ValueError('Only Firaxis CIVBLP version 2 is supported')
        if size != len(data) or metadata_start + metadata_size != payload_start or payload_start > size:
            raise ValueError('BLP offsets or declared file size are inconsistent')
        report.update({'sha256': hashlib.sha256(data).hexdigest(), 'version': version, 'bigDataCount': count})
        metadata = data[:payload_start]
        names = named_strings(metadata)
        resources, raw_count = buffer_table(metadata, names, size - payload_start)
        for name in sorted(names):
            if name == 'ForgeUIAtlas' or re.fullmatch(r'Page_\d+', name):
                continue
            if only and name.casefold() not in only:
                continue
            try:
                record = texture_descriptor(metadata, name, size - payload_start, resources, raw_count)
            except ValueError as error:
                # Type names and other strings have no matching texture records.
                if only or not ('::' in name or name in ('char', 'uint32', 'uint16', 'uint64', 'int32', 'uint8')):
                    report['unsupported'].append({'name': name, 'reason': str(error)})
                continue
            texture, buffer = record['texture'], record['buffer']
            start = payload_start + buffer['offset']
            rgba = decode_texture(data[start:start + buffer['size']], record)
            image = png_bytes(texture['width'], texture['height'], rgba)
            output.mkdir(parents=True, exist_ok=True)
            # Restrict output basenames even when processing an untrusted package.
            basename = re.sub(r'[^A-Za-z0-9_.-]', '_', name) + '.png'
            target = output / basename
            if target.exists() and target.read_bytes() != image:
                raise ValueError(f'Refusing to overwrite a different texture: {target}')
            target.write_bytes(image)
            report['textures'].append({'name': name, 'file': basename, 'width': texture['width'], 'height': texture['height'], 'sha256': hashlib.sha256(image).hexdigest(), **record})
    output.mkdir(parents=True, exist_ok=True)
    (output / ('extraction-selected.json' if only else 'extraction.json')).write_text(json.dumps(report, indent=2) + '\n')
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('package', type=Path)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--only', action='append', help='Exact texture name; can be repeated')
    args = parser.parse_args()
    report = extract(args.package, args.out, {s.casefold() for s in args.only} if args.only else None)
    report_file = args.out / ('extraction-selected.json' if args.only else 'extraction.json')
    print(f"{args.package.name}: extracted {len(report['textures'])} PNGs; {len(report['unsupported'])} strings without a supported texture. Report: {report_file}", flush=True)
    if not report['textures']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
