#!/usr/bin/env python3
"""Install checksummed Civilization V exports without requiring the game."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import tempfile

ROOT = Path(__file__).resolve().parents[1]

def check(directory, record):
    path = (directory / record['path']).resolve()
    if directory.resolve() not in path.parents or not path.is_file():
        raise ValueError('Invalid bundle path: ' + record['path'])
    data = path.read_bytes()
    if len(data) != record['bytes'] or hashlib.sha256(data).hexdigest() != record['sha256']:
        raise ValueError('Checksum mismatch: ' + record['path'])

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('base', 'gods-and-kings', 'brave-new-world'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--artwork', type=Path)
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    destination = ROOT / 'data/civ5'
    if destination.exists() and not args.replace:
        parser.error('Bundle already exists; use --replace to replace installed build inputs.')
    for profile in ('base', 'gods-and-kings', 'brave-new-world'):
        source = getattr(args, profile.replace('-', '_'))
        manifest = json.loads((source / 'manifest.json').read_text())
        if manifest.get('kind') != 'private-civ5-pilot' or manifest.get('profile') != profile:
            parser.error('Wrong candidate for ' + profile)
        for record in manifest['files']:
            check(source, record)
    artwork = json.loads((args.artwork / 'artwork-report.json').read_text()) if args.artwork else {}
    for row in artwork.values():
        check(args.artwork, row['image'])
    with tempfile.TemporaryDirectory(dir=ROOT / 'data', prefix='.civ5-') as temp:
        stage = Path(temp) / 'bundle'
        stage.mkdir()
        for profile in ('base', 'gods-and-kings', 'brave-new-world'):
            shutil.copytree(getattr(args, profile.replace('-', '_')), stage / profile)
        if artwork:
            (stage / 'portraits').mkdir()
            for row in artwork.values():
                shutil.copyfile(args.artwork / row['image']['path'], stage / 'portraits' / row['image']['path'])
            shutil.copyfile(args.artwork / 'artwork-report.json', stage / 'artwork-report.json')
        if destination.exists():
            shutil.rmtree(destination)
        stage.rename(destination)
    print('Installed V profile bundles. Data coverage remains a pilot.')

if __name__ == '__main__':
    main()
