"""Normalize verified VII captures into the common game dataset contract."""
import argparse
from pathlib import Path
from tools.data.bundle import ROOT, PROFILES, read, check, record, publish
from tools.data.capture.snapshots import verify


def normalize(builder, identifier, content, locales, image_source, chapters, inline, provenance):
    if any(type(group.get('sort')) is not int for group in content['groups']):
        raise ValueError('Missing native VII group order; re-export the Age: ' + identifier)
    chapter_file, chapter_report = chapters
    inline_file, inline_report = inline
    chapter_map = {}
    for section in content['sections']:
        mapping = chapter_report['sections'][section['id'].lower().replace('_', '-')]
        if mapping['icon'] != section['icon']:
            raise ValueError('Mismatched native VII chapter icon: ' + section['id'])
        chapter_map[section['id'].lower().replace('_', '-')] = builder.image(chapter_file, mapping)
    icons = {}
    for key, mapping in inline_report['icons'].items():
        sprite = builder.image(inline_file, mapping)
        icons[key] = {'small': sprite, 'large': sprite}
    portraits = {page['key']: builder.image(image_source(page['portrait'])) for page in content['pages'] if page['portrait']}
    builder.profile(identifier, content, locales, {'chapters': chapter_map, 'icons': icons, 'portraits': portraits}, provenance, len(content['pages']))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--artwork', required=True, type=Path)
    for kind in ['chapter', 'inline']:
        parser.add_argument('--' + kind + '-manifest', required=True, type=Path)
        parser.add_argument('--' + kind + '-image', required=True, type=Path)
    parser.add_argument('--output', type=Path, default=ROOT / 'data/civ7')
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    source = verify(args.candidate)
    if source.get('kind') != 'private-civ7-pilot':
        raise ValueError('Expected a verified VII candidate')
    report = read(args.artwork / 'artwork-report.json')
    if report['candidate'] != record(args.candidate / 'manifest.json', 'manifest.json'):
        raise ValueError('Artwork belongs to a different VII candidate')
    images = {key: row['image'] for key, row in report['portraits'].items() if row['status'] == 'extracted'}
    chapter, inline = read(args.chapter_manifest), read(args.inline_manifest)
    for path, manifest in [(args.chapter_image, chapter), (args.inline_image, inline)]:
        if record(path, manifest['image']['path']) != manifest['image']:
            raise ValueError('Invalid VII sprite checksum')
    def populate(builder):
        for identifier, _ in PROFILES['7']:
            directory = args.candidate / ('AGE_' + identifier.upper())
            content = read(directory / 'inventory.json')['withSSO']
            for page in content['pages']:
                native = page['portrait'] or {}
                references = [native['path']] if 'path' in native else [row['Path'] for row in sorted(native.get('definitions', []), key=lambda row: row['IconSize'], reverse=True)]
                if any(reference not in images for reference in references):
                    raise ValueError('Missing VII portrait: ' + page['key'])
                page['portrait'] = references[0] if references else None
            locales = {file.stem: read(file) for file in sorted((directory / 'locales').glob('*.json'))}
            normalize(builder, identifier, content, locales, lambda ref: check(args.artwork, images[ref]),
                      (args.chapter_image, chapter), (args.inline_image, inline),
                      {'capture': source, 'candidate': report['candidate'], 'artwork': record(args.artwork / 'artwork-report.json', 'artwork-report.json')})
    publish('7', args.output, args.replace, populate)


if __name__ == '__main__':
    main()
