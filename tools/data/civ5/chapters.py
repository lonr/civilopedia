"""Export V's native Civilopedia category buttons as one checked sprite."""
import argparse
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import xml.etree.ElementTree as ET

from PIL import Image

from tools.data.civ5 import artwork


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path, help='Private extraction export directory')
    args = parser.parse_args()
    source = args.assets / 'Assets/DLC/Expansion2/UI/Civilopedia/CivilopediaScreen.xml'
    archives = [(archive, artwork.index_archive(archive)) for archive in
                [args.assets / 'Resource/DX9' / name for name in ['Expansion2UITextures.fpk', 'Expansion1UITextures.fpk', 'UITextures.fpk']]]
    sections = ['home', 'concepts', 'technologies', 'units', 'promotions', 'buildings', 'wonders', 'policies', 'people', 'civilizations', 'city-states', 'terrain', 'resources', 'improvements', 'beliefs', 'world-congress']
    tree = ET.parse(source)
    cell = 50
    sheet = Image.new('RGBA', (cell * len(sections), cell))
    mappings = {}
    for index, section in enumerate(sections):
        button = tree.find(f'.//*[@ID="CategoryButton{index + 1}"]')
        name = button.get('Texture')
        archive = next(archive for archive, entries in archives if name.casefold() in entries)
        data = artwork.extract_dds(archive, name)
        packed = Image.open(BytesIO(data)).convert('RGBA')
        indices = artwork.extract_dds(archive, Path(name).stem + '-index.dds')
        height, width = struct.unpack_from('<II', indices, 12)
        if struct.unpack_from('<8I', indices, 76) != (32, 0x20000, 0, 16, 0xffff, 0, 0, 0) or len(indices) != 128 + width * height * 2:
            raise ValueError('Unsupported category texture index')
        pixels = list(packed.getdata())
        lookup = struct.unpack_from('<' + 'H' * (width * height), indices, 128)
        if max(lookup) >= len(pixels):
            raise ValueError('Category texture index outside packed image')
        logical = Image.new('RGBA', (width, height))
        logical.putdata([pixels[offset] for offset in lookup])
        # Native buttons use the first 50px-tall state. Keep original colors.
        if not 0 < width <= cell or height != 200:
            raise ValueError('Unexpected native category button dimensions')
        sheet.alpha_composite(logical.crop((0, 0, width, cell)), (index * cell + (cell - width) // 2, 0))
        mappings[section] = {'cell': cell, 'x': index * cell, 'y': 0, 'width': sheet.width, 'height': sheet.height,
                             'texture': name, 'archive': str(archive.relative_to(args.assets)), 'ddsSha256': sha256(data).hexdigest(), 'indexSha256': sha256(indices).hexdigest()}
    output = BytesIO()
    sheet.save(output, format='PNG')
    encoded = output.getvalue()
    digest = sha256(encoded).hexdigest()
    relative = f'images/civ5-chapters-{digest[:12]}.png'
    target = args.output / relative
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(encoded)
    report = {'source': str(source.relative_to(args.assets)), 'sourceSha256': sha256(source.read_bytes()).hexdigest(),
              'image': {'path': relative, 'bytes': len(encoded), 'sha256': digest}, 'sections': mappings}
    manifest = args.output / 'chapter-icons.json'
    manifest.parent.mkdir(parents=True, exist_ok=True)
    manifest.write_text(json.dumps(report, indent=2) + '\n')


if __name__ == '__main__':
    main()
