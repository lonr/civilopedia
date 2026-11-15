"""Verified, AI-generated VI navigation artwork shared by every ruleset."""
import struct

from tools.data.bundle import ROOT, read, record

MANIFEST = ROOT / 'tools/data/civ6/manifests/chapter-icons.json'


def chapter_artwork(builder, sections):
    manifest = read(MANIFEST)
    image = ROOT / manifest['image']['path']
    if record(image, manifest['image']['path']) != manifest['image']:
        raise ValueError('VI chapter artwork checksum mismatch')
    header = image.read_bytes()[:33]
    if (header[:8] != b'\x89PNG\r\n\x1a\n' or header[12:16] != b'IHDR' or
            struct.unpack('>II', header[16:24]) != (manifest['width'], manifest['height'])):
        raise ValueError('VI chapter artwork dimensions mismatch')
    ids = [section['id'].lower().replace('_', '-') for section in sections]
    if len(set(ids)) != len(ids) or set(ids) - set(manifest['sections']):
        raise ValueError('Unmapped VI chapter artwork section')
    geometry = {key: manifest[key] for key in ['width', 'height', 'cell']}
    chapters = {key: builder.image(image, {**geometry, **manifest['sections'][key]}) for key in ids}
    provenance = {'kind': manifest['kind'], 'image': manifest['image'],
                  'mapping': record(MANIFEST, MANIFEST.relative_to(ROOT).as_posix())}
    return chapters, provenance
