#!/usr/bin/env python3
"""Complete a normalized VI profile's inline artwork from its captured icon loads."""
import argparse
import hashlib
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from audit_expansion_art import inline_tokens, read_icons, resolve_inline_icon, texture_index
from snapshots import verify
from webp import encode_webp


def complete(profile, assets, extracted, snapshot):
    capture = verify(snapshot)
    content = json.loads((profile / 'content.json').read_text())
    if capture['game'] != 'civ6' or capture['profile']['ruleset'] != content['ruleset']:
        raise ValueError('Snapshot and profile rulesets do not match')
    # Tie the icon replay to this profile's gameplay capture, not another session.
    gameplay_hash = next(row['sha256'] for row in capture['files'] if row['path'] == 'cache/DebugGameplay.sqlite')
    if content['snapshot']['gameplayHash'] != gameplay_hash:
        raise ValueError('Snapshot and normalized profile gameplay captures do not match')
    manifest_path = profile / 'manifest.json'
    manifest = json.loads(manifest_path.read_text()) if manifest_path.exists() else None
    if manifest and manifest['sourceHashes']['cache/DebugGameplay.sqlite'] != gameplay_hash:
        raise ValueError('Snapshot and installed profile gameplay captures do not match')
    expansion = {'standard': None, 'rise-and-fall': 'Expansion1', 'gathering-storm': 'Expansion2'}[content['ruleset']]
    tables, loads, _ = read_icons(assets, (snapshot / 'Modding.log').read_text(errors='replace'), expansion)
    packages = {'Base', *(load['package'] for load in loads if load['status'] == 'replayed')}
    index = texture_index(assets, extracted, packages)
    art_path = profile / 'ui-art.json'
    art = json.loads(art_path.read_text())
    missing = sorted(token for token in inline_tokens(profile)
                     if token not in art['icons'] and 'ICON_FONT_' + token[5:] not in art['icons'])
    report_path = profile / 'inline-artwork.json'
    report = json.loads(report_path.read_text()) if report_path.exists() else {'schemaVersion': 1, 'icons': {}}
    pending = {}
    for token in missing:
        mapping = resolve_inline_icon(tables, index, token)
        if mapping['status'] != 'mapped':
            raise ValueError(f'{token}: {mapping}')
        texture = mapping['texture']
        source = extracted / texture['png']
        if hashlib.sha256(source.read_bytes()).hexdigest() != texture['sha256']:
            raise ValueError(f'Extracted PNG checksum mismatch: {source}')
        encoded = encode_webp(source)
        name = f'{source.stem}-{hashlib.sha256(encoded).hexdigest()[:12]}.webp'
        pending[name] = encoded
        sprite = {'src': '/images/game/' + name,
                  **{key: mapping[key] for key in ('cell', 'x', 'y')},
                  **{key: texture[key] for key in ('width', 'height')}}
        art['icons']['ICON_FONT_' + token[5:]] = {'small': sprite, 'large': sprite}
        report['icons'][token] = {**mapping, 'published': sprite,
            'sourceHashes': {path: hashlib.sha256((assets / path).read_bytes()).hexdigest()
                             for path in {mapping['definition'], mapping['atlas']}}}
    if not missing:
        print(f'{content["ruleset"]}: inline artwork already complete')
        return
    # Resolve and encode everything successfully before writing profile changes.
    for name, encoded in pending.items():
        target = profile / 'artwork' / name
        target.parent.mkdir(exist_ok=True)
        target.write_bytes(encoded)
    art_path.write_text(json.dumps(art, indent=2) + '\n')
    report_path.write_text(json.dumps(report, indent=2) + '\n')
    if manifest:
        for name in ['ui-art.json', 'inline-artwork.json', *('artwork/' + name for name in pending)]:
            manifest['files'][name] = hashlib.sha256((profile / name).read_bytes()).hexdigest()
        manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
    print(f'{content["ruleset"]}: published {", ".join(missing)}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['profile', 'assets', 'extracted', 'snapshot']:
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args()
    complete(args.profile, args.assets.resolve(), args.extracted, args.snapshot)


if __name__ == '__main__':
    main()
