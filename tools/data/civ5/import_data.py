"""Normalize verified V captures into the common game dataset contract."""
import argparse
from pathlib import Path
from tools.data.bundle import ROOT, PROFILES, read, check, publish, record


def normalize(builder, identifier, content, locales, portraits, chapter, provenance, audit):
    chapter_file, chapter_report = chapter
    chapters = {key: builder.image(chapter_file, cell) for key, cell in chapter_report['sections'].items()}
    mapped, icons = {}, {}
    for key, (source, row) in portraits.items():
        sprite = builder.image(source, row.get('sprite'))
        if key.startswith('icons/'):
            icons[key[6:]] = {'small': sprite, 'large': sprite}
        else:
            mapped[key] = sprite
    builder.profile(identifier, content, locales, {'chapters': chapters, 'icons': icons, 'portraits': mapped},
                    provenance, len(content['pages']), {'audit.json': audit})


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
    portraits, audits = {}, {}
    for directory in args.artwork:
        for key, row in read(directory / 'artwork-report.json').items():
            if key in portraits:
                raise ValueError('Duplicate V artwork reference: ' + key)
            image = row['sprite']['image'] if row.get('sprite') else row['image']
            portraits[key] = (check(directory, image), row)
        audit = read(directory / 'artwork-coverage.json')
        source = getattr(args, audit['profile'].replace('-', '_'))
        check(source, audit['candidate'])
        audits[audit['profile']] = audit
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
            selected = {key[len(identifier) + 1:]: value for key, value in portraits.items() if key.startswith(identifier + '/')}
            normalize(builder, identifier, content, locales, selected, (args.chapter_image, chapters),
                      {'capture': manifest, 'source': record(source / 'manifest.json', 'manifest.json')},
                      read(source / 'localization-report.json'))
    publish('5', args.output, args.replace, populate)


if __name__ == '__main__':
    main()
