"""Normalize verified VI captures into the common game dataset contract."""
import argparse
from hashlib import sha256
from pathlib import Path, PurePosixPath
from tools.data.bundle import ROOT, PROFILES, read, publish, record
from tools.data.civ6.chapters import chapter_artwork
from tools.data.civ6.inline_artwork import inline_artwork


def candidate_image(data, reference):
    path = PurePosixPath(reference)
    if path.is_absolute() or len(path.parts) != 2 or path.parts[0] != 'artwork' or path.suffix != '.png' or path.as_posix() != reference:
        raise ValueError('Expected candidate-relative artwork reference: ' + reference)
    file = data / reference
    if data.resolve() not in file.resolve().parents:
        raise ValueError('Artwork must be inside the capture candidate: ' + reference)
    if sha256(file.read_bytes()).hexdigest()[:12] != file.stem.rsplit('-', 1)[-1]:
        raise ValueError('VI image checksum mismatch: ' + reference)
    return file


def normalize(builder, identifier, content, locales, art, expressions, provenance, image_source):
    if content['ruleset'] != identifier:
        raise ValueError('Wrong ruleset: ' + identifier)
    def sprite(cell):
        return builder.image(image_source(cell['src']), cell)
    icons = {key: {size: sprite(cell) for size, cell in variants.items()} for key, variants in art['icons'].items()}
    chapters, chapter_provenance = chapter_artwork(builder, content['sections'])
    portraits = {}
    for entry in content['entries']:
        if entry.get('hidePortrait'):
            continue
        if entry.get('portrait'):
            portraits[entry['key']] = builder.image(image_source(entry['portrait']))
        elif art['entries'].get(entry['key']) in icons:
            portraits[entry['key']] = icons[art['entries'][entry['key']]]['large']
    for key in list(icons):
        if 'RESOURCE_' in key:
            portrait = portraits.get('RESOURCES/' + key.removeprefix('ICON_FONT_').removeprefix('ICON_'))
            if portrait:
                icons[key] = {'small': portrait, 'large': portrait}
    inline_overrides, inline_provenance = inline_artwork(builder, icons.keys())
    for key, sprite in inline_overrides.items():
        icons[key] = {'small': sprite, 'large': sprite}
    builder.profile(identifier, content, locales, {'chapters': chapters, 'icons': icons, 'portraits': portraits},
                    {**provenance, 'chapterArtwork': chapter_provenance, 'inlineArtwork': inline_provenance},
                    len(content['entries']), {'expressions.json': expressions})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for identifier, _ in PROFILES['6']:
        parser.add_argument('--' + identifier, required=True, type=Path)
    parser.add_argument('--output', type=Path, default=ROOT / 'data/civ6')
    parser.add_argument('--replace', action='store_true')
    args = parser.parse_args()
    def populate(builder):
        for identifier, _ in PROFILES['6']:
            source = getattr(args, identifier.replace('-', '_'))
            data = source / 'data'
            content = read(data / 'content.json')
            coverage = read(data / 'localization-coverage.json')
            capture = read(data / 'capture-provenance.json')['capture']
            gameplay_hash = next(row['sha256'] for row in capture['files'] if row['path'] == 'cache/DebugGameplay.sqlite')
            publication = read(data / 'artwork-publication.json')
            audit_file = data / 'artwork-audit.json'
            if publication['auditSha256'] != sha256(audit_file.read_bytes()).hexdigest() or publication['sourceContentSha256'] != read(audit_file)['candidateContentSha256']:
                raise ValueError('VI artwork publication provenance mismatch')
            if capture['profile']['ruleset'] != identifier or gameplay_hash != content['snapshot']['gameplayHash'] or any(coverage['missingReferencedKeys'].values()):
                raise ValueError('Unverified or incomplete VI candidate: ' + identifier)
            locales = {locale['id']: read(data / 'translations' / (locale['id'] + '.json')) for locale in content['locales']}
            if set(coverage['missingReferencedKeys']) != set(locales):
                raise ValueError('Incomplete VI localization audit')
            normalize(builder, identifier, content, locales, read(data / 'ui-art.json'),
                      read(data / 'native-fact-expressions.json'),
                      {'capture': capture, 'content': record(data / 'content.json', 'data/content.json'), 'artwork': publication}, lambda reference: candidate_image(data, reference))
    publish('6', args.output, args.replace, populate)


if __name__ == '__main__':
    main()
