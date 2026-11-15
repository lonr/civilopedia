"""Final, lossy WebP encoding policy shared by every normalized game import."""
from __future__ import annotations

from hashlib import sha256
import json
from pathlib import Path
import re
import subprocess

CONFIG = json.loads(Path(__file__).with_name('artwork-encoding.json').read_text())


def encoding_policy():
    quality = CONFIG['quality']
    overrides = CONFIG['qualityOverrides']
    if type(quality) is not int or not 1 <= quality <= 100 or not isinstance(overrides, dict):
        raise ValueError('Invalid image encoding policy')
    for digest, value in overrides.items():
        if not re.fullmatch('[0-9a-f]{64}', digest) or type(value) is not int or not quality <= value <= 100:
            raise ValueError('Image quality overrides must identify a source PNG and increase its quality')
    return {'format': 'webp', 'mode': 'lossy', 'quality': quality, 'qualityOverrides': dict(overrides)}


def encode_webp(source: Path, *, quality: int | None = None) -> bytes:
    if quality is None:
        policy = encoding_policy()
        quality = policy['qualityOverrides'].get(sha256(source.read_bytes()).hexdigest(), policy['quality'])
    if type(quality) is not int or not 1 <= quality <= 100:
        raise ValueError('WebP quality must be an integer from 1 to 100')
    try:
        result = subprocess.run(
            ['cwebp', '-quiet', '-q', str(quality), '-alpha_q', '100', '-m', '6', '-exact', str(source), '-o', '-'],
            check=True, capture_output=True,
        )
    except FileNotFoundError as error:
        raise RuntimeError('Dataset import requires cwebp; ordinary site builds use prepared WebP files.') from error
    return result.stdout
