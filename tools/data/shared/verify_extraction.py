#!/usr/bin/env python3
"""Verify package hashes, exported PNG hashes, dimensions, chunks, and scanlines."""
import argparse
import hashlib
import json
import struct
import zlib
from pathlib import Path


def verify_png(file: Path, texture: dict):
    data = file.read_bytes()
    if hashlib.sha256(data).hexdigest() != texture['sha256']:
        raise ValueError(f'Image hash mismatch: {file}')
    if data[:8] != b'\x89PNG\r\n\x1a\n':
        raise ValueError(f'Not PNG: {file}')
    at, compressed, dimensions = 8, [], None
    while at < len(data):
        length = struct.unpack_from('>I', data, at)[0]
        kind = data[at + 4:at + 8]
        payload = data[at + 8:at + 8 + length]
        if at + 12 + length > len(data):
            raise ValueError(f'Truncated PNG chunk: {file}')
        crc = struct.unpack_from('>I', data, at + 8 + length)[0]
        if zlib.crc32(kind + payload) & 0xffffffff != crc:
            raise ValueError(f'PNG CRC mismatch: {file}')
        if kind == b'IHDR':
            width, height, depth, color, compression, filtering, interlace = struct.unpack('>2I5B', payload)
            if (width, height, depth, color, compression, filtering, interlace) != (texture['width'], texture['height'], 8, 6, 0, 0, 0):
                raise ValueError(f'Unexpected PNG geometry/encoding: {file}')
            dimensions = width, height
        elif kind == b'IDAT':
            compressed.append(payload)
        at += length + 12
        if kind == b'IEND':
            if at != len(data):
                raise ValueError(f'Trailing PNG bytes: {file}')
            break
    if dimensions is None or not compressed or kind != b'IEND':
        raise ValueError(f'Incomplete PNG: {file}')
    width, height = dimensions
    decoded = zlib.decompress(b''.join(compressed))
    stride = width * 4 + 1
    if len(decoded) != stride * height or any(decoded[y * stride] != 0 for y in range(height)):
        raise ValueError(f'Invalid RGBA PNG scanlines: {file}')
    return len(data)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('root', type=Path)
    args = parser.parse_args()
    summary = json.loads((args.root / 'summary.json').read_text())
    count, total = 0, 0
    for package in summary['packages']:
        report_file = Path(package['report'])
        report = json.loads(report_file.read_text())
        source = Path(report['package'])
        digest = hashlib.sha256()
        with source.open('rb') as file:
            for chunk in iter(lambda: file.read(1024 * 1024), b''):
                digest.update(chunk)
        if digest.hexdigest() != report['sha256']:
            raise ValueError(f'Source package changed: {source}')
        for texture in report['textures']:
            total += verify_png(report_file.parent / texture['file'], texture)
            count += 1
    if count != summary['textureCount']:
        raise ValueError('Export count differs from batch summary')
    audit = {'packagesVerified': len(summary['packages']), 'pngsVerified': count, 'pngBytes': total, 'unsupportedRecords': summary['unsupportedCount'], 'packageErrors': len(summary['errors']), 'checks': ['source SHA-256', 'PNG SHA-256', 'PNG chunk CRCs', 'dimensions', 'RGBA scanline lengths']}
    (args.root / 'verification.json').write_text(json.dumps(audit, indent=2) + '\n')
    print(json.dumps(audit, indent=2))


if __name__ == '__main__':
    main()
