"""Choose the smaller lossless or lossy WebP, preserving dimensions and alpha."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

CONFIG = json.loads((Path(__file__).resolve().parents[2] / 'data/artwork-encoding.json').read_text())


def encode(source: Path, options: list[str]) -> bytes:
    try:
        result = subprocess.run(
            ['cwebp', '-quiet', *options, '-m', '6', '-exact', str(source), '-o', '-'],
            check=True, capture_output=True,
        )
    except FileNotFoundError as error:
        raise RuntimeError('Artwork generation requires cwebp (install the WebP tools).') from error
    return result.stdout


def encode_webp(source: Path, *, name: str | None = None) -> bytes:
    lossless = encode(source, ['-lossless'])
    if (name or source.stem) in CONFIG['forceLossless']:
        return lossless
    lossy = encode(source, ['-q', str(CONFIG['quality']), '-alpha_q', '100'])
    return lossy if len(lossy) < len(lossless) else lossless
