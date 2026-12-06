from hashlib import sha256
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

from tools.data import bundle
from tools.data.shared import webp


class WebPPolicyTests(unittest.TestCase):
    def test_default_encoding_is_lossy_quality_85_with_exact_alpha(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source.png'
            source.write_bytes(b'original PNG')
            with patch.object(webp.subprocess, 'run') as run:
                run.return_value.stdout = b'encoded'
                self.assertEqual(webp.encode_webp(source), b'encoded')
                command = run.call_args.args[0]
                self.assertEqual(command[command.index('-q') + 1], '85')
                self.assertEqual(command[command.index('-alpha_q') + 1], '100')
                self.assertNotIn('-lossless', command)
                self.assertEqual(run.call_count, 1)

    def test_quality_can_only_be_raised_for_a_selected_original_png(self):
        with tempfile.TemporaryDirectory() as directory:
            source = Path(directory) / 'source.png'
            source.write_bytes(b'original PNG')
            digest = sha256(source.read_bytes()).hexdigest()
            with patch.object(webp, 'CONFIG', {'quality': 85, 'qualityOverrides': {digest: 95}}):
                with patch.object(webp.subprocess, 'run') as run:
                    webp.encode_webp(source)
                    command = run.call_args.args[0]
                    self.assertEqual(command[command.index('-q') + 1], '95')
            with patch.object(webp, 'CONFIG', {'quality': 85, 'qualityOverrides': {digest: 75}}):
                with self.assertRaisesRegex(ValueError, 'increase'):
                    webp.encoding_policy()

    def test_bundle_encodes_a_shared_source_once_and_records_its_policy(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            source = root / 'source.png'
            source.write_bytes(b'\x89PNG\r\n\x1a\noriginal pixels')
            builder = bundle.Bundle('5', root / 'dataset')
            encoded = b'RIFF\x0c\x00\x00\x00WEBPVP8 \x00\x00\x00\x00'
            with patch.object(bundle, 'encode_webp', return_value=encoded) as encode:
                first = builder.image(source)
                second = builder.image(source, {'cell': 1, 'x': 0, 'y': 0, 'width': 1, 'height': 1})
                self.assertEqual(encode.call_count, 1)
                self.assertEqual(encode.call_args.kwargs['quality'], 85)
                self.assertEqual(first['src'], second['src'])
                self.assertEqual(first['src'], 'images/' + sha256(encoded).hexdigest() + '.webp')
                self.assertEqual(builder.encoding['sources'][sha256(source.read_bytes()).hexdigest()], {'path': first['src'], 'quality': 85})
            old = root / 'lossy.webp'
            old.write_bytes(encoded)
            with self.assertRaisesRegex(ValueError, 'original PNG'):
                builder.image(old)
