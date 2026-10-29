import importlib.util
import struct
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location('extract_blp', Path(__file__).parents[2] / 'tools/assets/extract_blp.py')
blp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(blp)


class ExtractionTests(unittest.TestCase):
    def test_name_hash_matches_real_package_identifiers(self):
        self.assertEqual(blp.fnv1a('Civilopedia_Banner'), 0x8eb0cccb)
        self.assertEqual(blp.fnv1a('XP1_CivilopediaChapter32'), 0xd1c829b0)

    def test_two_dimensional_tile_placement(self):
        red, green = bytes([255, 0, 0, 255]), bytes([0, 255, 0, 255])
        payload = red * 4 + green * 4 + bytes([0, 1, 1, 0])
        record = {'width': 4, 'height': 4, 'blockSize': 2, 'indexBytes': 1, 'indexOffset': 32, 'blockOffset': 0}
        pixels = blp.decode_rgba(payload, record)
        self.assertEqual(pixels, (red * 2 + green * 2) * 2 + (green * 2 + red * 2) * 2)

    def test_partial_edge_tiles_and_uint16_indices(self):
        colors = [bytes([n, 0, 0, 255]) for n in range(1, 5)]
        payload = b''.join(color * 4 for color in colors) + struct.pack('<4H', 0, 1, 2, 3)
        record = {'width': 3, 'height': 3, 'blockSize': 2, 'indexBytes': 2, 'indexOffset': 64, 'blockOffset': 0}
        pixels = blp.decode_rgba(payload, record)
        self.assertEqual(pixels, colors[0] * 2 + colors[1] + colors[0] * 2 + colors[1] + colors[2] * 2 + colors[3])

    def test_invalid_indices_and_alignment_are_rejected(self):
        record = {'width': 1, 'height': 1, 'blockSize': 1, 'indexBytes': 1, 'indexOffset': 4, 'blockOffset': 0}
        with self.assertRaises(ValueError):
            blp.decode_rgba(bytes([0, 0, 0, 255, 1, 0, 0, 0]), record)
        with self.assertRaises(ValueError):
            blp.decode_rgba(bytes([0, 0, 0, 255, 0, 0, 0, 1]), record)

    def test_alias_uses_page_index_instead_of_its_own_name_hash(self):
        metadata = bytearray(256)
        at = 64
        struct.pack_into('<I', metadata, at, blp.fnv1a('Alias'))
        struct.pack_into('<II4HIQIHH', metadata, at + 8, 2, 3, 0, 0, 2, 2, 0, 0, 4, 2, 1)
        resources = [{'offset': 0, 'size': 20, 'recordOffset': 0, 'name': 'Original'}]
        record = blp.texture_descriptor(metadata, 'Alias', 20, resources, raw_count=3)
        self.assertEqual(record['buffer']['name'], 'Original')
        self.assertEqual(blp.decode_texture(bytes([255, 0, 0, 255]) * 4 + bytes(4), record), bytes([255, 0, 0, 255]) * 4)

    def test_rgba_page_regions_and_mipmap_size_validation(self):
        metadata = bytearray(2048)
        page_hash, image_hash = blp.fnv1a('Page_0'), blp.fnv1a('Region')
        struct.pack_into('<QII', metadata, 1184, 0, 84, 0)
        struct.pack_into('<I', metadata, 1200, page_hash)
        struct.pack_into('<5HB', metadata, 1240, 28, 4, 4, 1, 1, 3)
        struct.pack_into('<I', metadata, 1408, image_hash)
        struct.pack_into('<II4H', metadata, 1416, 2, 0, 1, 1, 2, 2)
        record = blp.texture_descriptor(metadata, 'Region', 84)
        self.assertEqual(record['kind'], 'rgba-page-region')
        pixels = [bytes([n, 0, 0, 255]) for n in range(16)]
        payload = b''.join(pixels) + bytes(20)
        self.assertEqual(blp.decode_texture(payload, record), b''.join(pixels[n] for n in [5, 6, 9, 10]))
        struct.pack_into('<H', metadata, 1240, 71)
        with self.assertRaises(ValueError):
            blp.raw_page(metadata, 'Page_0', 84)

    def test_synthetic_package_exports_and_validates_header(self):
        name = 'Test_Texture'
        raw = bytearray(2068)
        struct.pack_into('<6sH5I', raw, 0, b'CIVBLP', 2, 1024, 1024, 2048, 1, len(raw))
        struct.pack_into('<II', raw, 1100, len(name) + 1, len(name))
        raw[1108:1108 + len(name)] = name.encode()
        name_hash = blp.fnv1a(name)
        struct.pack_into('<QII', raw, 1312, 0, 20, 0)
        struct.pack_into('<I', raw, 1328, name_hash)
        struct.pack_into('<II', raw, 1344, 5, 42)
        struct.pack_into('<I', raw, 1472, name_hash)
        struct.pack_into('<II4HIQIHH', raw, 1480, 2, 0, 0, 0, 2, 2, 0, 0, 4, 2, 1)
        raw[2048:2064] = bytes([255, 0, 0, 255]) * 4
        with tempfile.TemporaryDirectory() as directory:
            source, output = Path(directory) / 'test.blp', Path(directory) / 'out'
            source.write_bytes(raw)
            report = blp.extract(source, output)
            self.assertEqual(len(report['textures']), 1)
            png = (output / 'Test_Texture.png').read_bytes()
            self.assertTrue(png.startswith(blp.PNG_SIGNATURE))
            self.assertEqual(struct.unpack_from('>II', png, 16), (2, 2))
            raw[6:8] = struct.pack('<H', 1)
            source.write_bytes(raw)
            with self.assertRaises(ValueError):
                blp.extract(source, output)


if __name__ == '__main__':
    unittest.main()
