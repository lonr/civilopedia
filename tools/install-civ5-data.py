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
    parser.add_argument('--artwork', type=Path, action='append', default=[])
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
    artwork = {}
    coverage = {}
    for directory in args.artwork:
        rows = json.loads((directory / 'artwork-report.json').read_text())
        for key, row in rows.items():
            if key in artwork:
                parser.error('Duplicate artwork request: ' + key)
            check(directory, row['image'])
            if row.get('sprite'):
                check(directory, row['sprite']['image'])
            artwork[key] = (directory, row)
        audit = json.loads((directory / 'artwork-coverage.json').read_text())
        candidate = getattr(args, audit['profile'].replace('-', '_'))
        check(candidate, audit['candidate'])
        coverage[audit['profile']] = audit
    with tempfile.TemporaryDirectory(dir=ROOT / 'data', prefix='.civ5-') as temp:
        stage = Path(temp) / 'bundle'
        stage.mkdir()
        for profile in ('base', 'gods-and-kings', 'brave-new-world'):
            shutil.copytree(getattr(args, profile.replace('-', '_')), stage / profile)
        if artwork:
            (stage / 'portraits').mkdir()
            for directory, row in artwork.values():
                target = stage / 'portraits' / row['image']['path']
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(directory / row['image']['path'], target)
                if row.get('sprite'):
                    sprite = row['sprite']['image']['path']
                    target = stage / 'portraits' / sprite
                    target.parent.mkdir(parents=True, exist_ok=True)
                    if not target.exists():
                        shutil.copyfile(directory / sprite, target)
            (stage / 'artwork-report.json').write_text(json.dumps({key: row for key, (_, row) in artwork.items()}, indent=2) + '\n')
            (stage / 'artwork-coverage.json').write_text(json.dumps(coverage, indent=2) + '\n')
        if destination.exists():
            shutil.rmtree(destination)
        stage.rename(destination)
    print('Installed V profile bundles. Data coverage remains a pilot.')

if __name__ == '__main__':
    main()
