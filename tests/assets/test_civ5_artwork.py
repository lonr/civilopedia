import importlib.util
from pathlib import Path
import struct
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'tools'))
try:
    from PIL import Image
except ImportError:
    Image = None


@unittest.skipIf(Image is None, 'Requires Pillow in the extraction venv')
class Civ5ArtworkTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        spec = importlib.util.spec_from_file_location('civ5_art', Path(__file__).resolve().parents[2] / 'tools/civ5-artwork.py')
        cls.art = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.art)

    def index(self, width, height, values):
        header = bytearray(128)
        struct.pack_into('<II', header, 12, height, width)
        struct.pack_into('<8I', header, 76, 32, 0x20000, 0, 16, 0xffff, 0, 0, 0)
        return bytes(header) + struct.pack('<' + 'H' * len(values), *values)

    def test_four_and_eight_pixel_tiles_and_trimmed_unused_rows(self):
        for tile in (2, 4, 8):
            atlas = Image.new('RGBA', (tile * 2, tile), 'red')
            atlas.paste('blue', (tile, 0, tile * 2, tile))
            index = self.index(2, 1, [1, 0])
            portrait = self.art.unpack_portrait(atlas, index, tile, 2, 4, 0)
            self.assertEqual(portrait.getpixel((0, 0)), (0, 0, 255, 255))
            with self.assertRaises(ValueError):
                self.art.unpack_portrait(atlas, index, tile, 2, 4, 2)

    def test_outside_atlas_tile_and_truncated_index_fail(self):
        atlas = Image.new('RGBA', (8, 8))
        for index in (self.index(1, 1, [2]), self.index(1, 1, [])):
            with self.assertRaises(ValueError):
                self.art.unpack_portrait(atlas, index, 8, 1, 1, 0)
