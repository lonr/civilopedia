"""Normalize verified V captures into the common game dataset contract."""
import argparse
from functools import lru_cache
from pathlib import Path
from tools.data.bundle import ROOT, PROFILES, read, check, publish, record
from tools.data.civ5.inline_artwork import inline_artwork
from tools.data.civ5.portrait_audit import check_crop, matches_artwork, read_rgba


def normalize(builder, identifier, content, locales, portraits, chapter, provenance, audit):
    chapter_file, chapter_report = chapter
    chapters = {key: builder.image(chapter_file, cell) for key, cell in chapter_report['sections'].items()}
    mapped = {key: builder.image(source, row.get('sprite'))
              for key, (source, row) in portraits.items() if not key.startswith('icons/')}
    inline_overrides, inline_provenance = inline_artwork(
        builder, [key[6:] for key in portraits if key.startswith('icons/')])
    icons = {}
    for key, (source, row) in portraits.items():
        if not key.startswith('icons/'):
            continue
        name = key[6:]
        if name in inline_overrides:
            sprite = inline_overrides[name]
        elif name.startswith('ICON_RES_') or name == 'ICON_OIL':
            suffix = 'HORSE' if name == 'ICON_RES_HORSES' else name.removeprefix('ICON_RES_').removeprefix('ICON_')
            sprite = mapped.get('resources/RESOURCE_' + suffix) or builder.image(source, row.get('sprite'))
        else:
            sprite = builder.image(source, row.get('sprite'))
        icons[name] = {'small': sprite, 'large': sprite}
    builder.profile(identifier, content, locales, {'chapters': chapters, 'icons': icons, 'portraits': mapped},
                    {**provenance, 'inlineArtwork': inline_provenance}, len(content['pages']), {'audit.json': audit})


def load_artwork(directory, audit, profile, source, content):
    if audit['candidate'] != record(source / 'manifest.json', 'manifest.json'):
        raise ValueError('Wrong V artwork candidate: ' + profile)

    pages = content['pages']
    absent = [page['key'] for page in pages if not page.get('artwork')]
    requests = {page['key']: page['artwork'] for page in pages + content.get('artworkRequests', [])
                if page.get('artwork')}
    expected = set(requests) | {'icons/' + name for name in content.get('inlineIcons', [])}
    if (audit['missing'] != {} or audit['requested'] != len(expected)
            or audit['resolved'] != len(expected) or sorted(audit['withoutRequest']) != sorted(absent)):
        raise ValueError('Incomplete V artwork coverage: ' + profile)

    rows = read(directory / 'artwork-report.json')
    if set(rows) != {profile + '/' + key for key in expected}:
        raise ValueError('V artwork report differs from captured requests: ' + profile)
    portraits = {}
    sheet = lru_cache(maxsize=8)(read_rgba)
    for key in sorted(expected):
        row = rows[profile + '/' + key]
        if (row['profile'] != profile or row['key'] != key
                or (key in requests and not matches_artwork(requests[key], row))):
            raise ValueError(f'Wrong V artwork reference: {profile}/{key}')
        portrait = check(directory, row['image'])
        sprite = row.get('sprite')
        if sprite:
            atlas = check(directory, sprite['image'])
            check_crop(sheet(atlas), portrait, sprite, f'{profile}/{key}')
            portraits[key] = (atlas, row)
        else:
            portraits[key] = (portrait, row)
    return portraits


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for identifier, _ in PROFILES['5']:
        parser.add_argument('--' + identifier, required=True, type=Path)
    parser.add_argument('--artwork', required=True, type=Path, action='append')
    parser.add_argument('--chapters', required=True, type=Path, help='Chapter sprite manifest')
    parser.add_argument('--chapter-image', required=True, type=Path)
    parser.add_argument('--output', type=Path, default=ROOT / 'data/civ5')
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    directories = {}
    for directory in args.artwork:
        audit = read(directory / 'artwork-coverage.json')
        profile = audit['profile']
        if profile in directories:
            raise ValueError('Duplicate V artwork coverage: ' + profile)
        directories[profile] = (directory, audit)
    if set(directories) != set(dict(PROFILES['5'])):
        raise ValueError('Expected V artwork coverage for every profile')
    chapters = read(args.chapters)
    if record(args.chapter_image, chapters['image']['path']) != chapters['image']:
        raise ValueError('Invalid V chapter sprite')
    def populate(builder):
        for identifier, _ in PROFILES['5']:
            source = getattr(args, identifier.replace('-', '_'))
            manifest = read(source / 'manifest.json')
            if manifest.get('kind') != 'private-civ5-pilot' or manifest['profile'] != identifier:
                raise ValueError('Wrong V candidate: ' + identifier)
            for file in manifest['files']:
                check(source, file)
            content = read(source / 'inventory.json')
            locales = {file.stem: read(file) for file in sorted((source / 'locales').glob('*.json'))}
            selected = load_artwork(*directories[identifier], identifier, source, content)
            normalize(builder, identifier, content, locales, selected, (args.chapter_image, chapters),
                      {'capture': manifest, 'source': record(source / 'manifest.json', 'manifest.json')},
                      read(source / 'localization-report.json'))
    publish('5', args.output, args.replace, populate)


if __name__ == '__main__':
    main()
