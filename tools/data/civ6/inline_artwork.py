"""Verified, AI-generated VI inline icon artwork shared by every ruleset."""
import struct

from tools.data.bundle import ROOT, read, record

MANIFEST = ROOT / 'tools/data/civ6/manifests/inline-icons.json'


def inline_artwork(builder, keys):
    manifest = read(MANIFEST)
    image = ROOT / manifest['image']['path']
    if record(image, manifest['image']['path']) != manifest['image']:
        raise ValueError('VI inline artwork checksum mismatch')
    header = image.read_bytes()[:33]
    if (header[:8] != b'\x89PNG\r\n\x1a\n' or header[12:16] != b'IHDR' or
            struct.unpack('>II', header[16:24]) != (manifest['width'], manifest['height'])):
        raise ValueError('VI inline artwork dimensions mismatch')
    geometry = {key: manifest[key] for key in ['width', 'height', 'cell']}
    overrides = {key: builder.image(image, {**geometry, **manifest['icons'][key]})
                 for key in keys if key in manifest['icons']}
    provenance = {'kind': manifest['kind'], 'image': manifest['image'],
                  'mapping': record(MANIFEST, MANIFEST.relative_to(ROOT).as_posix())}
    return overrides, provenance
