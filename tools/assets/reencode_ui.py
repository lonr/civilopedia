#!/usr/bin/env python3
"""Re-encode published artwork from original PNGs without requiring the game."""
import argparse
import hashlib
import json
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from webp import encode_webp

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--source-dir', type=Path, default=Path('artifacts/webp-conversion/png'))
args = parser.parse_args()
output = Path('public/images/game')
report_path = Path('data/ui-art-report.json')
report = json.loads(report_path.read_text())


def convert(item):
    old_name, source_path = item
    # Prefer explicitly supplied originals; published names carry a content hash.
    stem = old_name.rsplit('-', 1)[0]
    candidates = list(args.source_dir.glob(stem + '-*.png'))
    exact = args.source_dir / (stem + '.png')
    source = exact if exact.exists() else candidates[0] if len(candidates) == 1 else Path(source_path)
    if not source.exists():
        raise FileNotFoundError(f'Original PNG missing for {old_name}; supply --source-dir')
    encoded = encode_webp(source, name=stem)
    name = f'{stem}-{hashlib.sha256(encoded).hexdigest()[:12]}.webp'
    # Check dimensions and alpha against the currently published image.
    def pixels(data):
        with tempfile.NamedTemporaryFile(suffix='.webp') as image:
            image.write(data)
            image.flush()
            return subprocess.run(['dwebp', '-quiet', image.name, '-pam', '-o', '-'],
                                  capture_output=True, check=True).stdout.split(b'ENDHDR\n', 1)
    original = (output / old_name).read_bytes()
    old_header, old_pixels = pixels(original)
    new_header, new_pixels = pixels(encoded)
    if old_header != new_header or old_pixels[3::4] != new_pixels[3::4]:
        raise ValueError(f'Dimensions or alpha changed: {old_name}')
    return old_name, name, encoded, len(original)


with ThreadPoolExecutor(max_workers=3) as pool:
    results = []
    for result in pool.map(convert, report['sources'].items()):
        results.append(result)
        if len(results) % 10 == 0:
            print(f'Encoded and verified {len(results)}/{len(report["sources"])}', flush=True)

# Finish all conversions before changing references or removing old files.
for _, name, encoded, _ in results:
    (output / name).write_bytes(encoded)
for filename in ['data/ui-art.json', 'data/native-ui-css-reference.txt']:
    path = Path(filename)
    if filename.endswith('.txt') and not path.exists():
        continue
    text = path.read_text()
    for old_name, name, _, _ in results:
        text = text.replace(old_name, name)
    path.write_text(text)
report['sources'] = {name: report['sources'][old] for old, name, _, _ in results}
report_path.write_text(json.dumps(report, indent=2) + '\n')
published = set(report['sources'])
for old_name, _, _, _ in results:
    if old_name not in published:
        (output / old_name).unlink()
old_bytes = sum(old_size for _, _, _, old_size in results)
new_bytes = sum(len(encoded) for _, _, encoded, _ in results)
print(f'{len(results)} images: {old_bytes:,} -> {new_bytes:,} bytes; saved {100*(1-new_bytes/old_bytes):.2f}%')
