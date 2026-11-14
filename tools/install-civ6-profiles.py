"""Install the three normalized Civ VI bundles without copying preview code or raw captures."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil
import tempfile


def read(path):
    return json.loads(path.read_text())


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def install(destination, inputs):
    base = Path('public/images/game')
    for ruleset, source in inputs.items():
        data = source / 'data'
        target = destination / ruleset
        target.mkdir()
        content = read(data / 'content.json')
        coverage = read(data / 'localization-coverage.json')
        provenance = read(data / 'capture-provenance.json')['capture']
        if content['ruleset'] != ruleset or provenance['profile']['ruleset'] != ruleset:
            raise ValueError(f'{source} is not a {ruleset} bundle')
        locales = [locale['id'] for locale in content['locales']]
        if set(coverage['missingReferencedKeys']) != set(locales) or any(coverage['missingReferencedKeys'].values()):
            raise ValueError(f'Incomplete localization coverage in {source}')
        files = ['content.json', 'native-fact-expressions.json']
        if (data / 'inline-artwork.json').is_file():
            files.append('inline-artwork.json')
        files += [f'translations/{locale}.json' for locale in locales]
        for name in files:
            output = target / name
            output.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(data / name, output)
        art = data / 'ui-art.json'
        shutil.copyfile(art if art.is_file() else Path('data/ui-art.json'), target / 'ui-art.json')
        files.append('ui-art.json')
        art_data = read(target / 'ui-art.json')
        urls = {sprite['src'] for variants in art_data['icons'].values() for sprite in variants.values()}
        urls.update(art_data['chrome'].values())
        urls.update(entry['portrait'] for entry in content['entries'] if entry.get('portrait'))
        for url in sorted(urls):
            if not re.fullmatch(r'/images/game/[\w.-]+-[0-9a-f]{12}\.webp', url, re.ASCII):
                raise ValueError(f'Unexpected artwork path {url}')
            name = url.rsplit('/', 1)[1]
            asset = source / 'public' / url.lstrip('/')
            if not asset.is_file():
                asset = data / 'artwork' / name
            if not asset.is_file():
                asset = base / name
            if not asset.is_file() or sha256(asset)[:12] != name[-17:-5]:
                raise ValueError(f'Missing or invalid artwork {asset}')
            if not (base / name).is_file():
                relative = f'artwork/{name}'
                (target / relative).parent.mkdir(exist_ok=True)
                shutil.copyfile(asset, target / relative)
                files.append(relative)
        replay = data / 'localization-replay.json'
        text_packages = sorted({row['manifest'] for row in read(replay)['loads']
                                if row['status'] == 'replayed'}) if replay.is_file() else []
        manifest = {
            'schemaVersion': 1,
            'ruleset': ruleset,
            'steamBuildId': provenance['steamBuildId'],
            'capture': {key: provenance['profile'][key] for key in ('verification', 'evidence', 'modes', 'scenario')},
            'sourceHashes': {file['path']: file['sha256'] for file in provenance['files']},
            'replayedTextPackages': text_packages,
            'articleCount': len(content['entries']),
            'locales': locales,
            'auditedKeysPerLocale': coverage['referencedKeyCount'],
            'files': {name: sha256(target / name) for name in files},
        }
        (target / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
        print(f'{ruleset}: {manifest["articleCount"]} articles, {len(locales)} locales')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('standard', type=Path)
    parser.add_argument('rise_and_fall', type=Path)
    parser.add_argument('gathering_storm', type=Path)
    args = parser.parse_args()
    destination = Path('data/profiles')
    if destination.exists():
        parser.error(f'{destination} already exists. Move it aside to install a new set.')
    with tempfile.TemporaryDirectory(prefix='.profiles-', dir=destination.parent) as staging:
        profiles = Path(staging) / 'profiles'
        profiles.mkdir()
        install(profiles, {'standard': args.standard, 'rise-and-fall': args.rise_and_fall,
                           'gathering-storm': args.gathering_storm})
        profiles.rename(destination)


if __name__ == '__main__':
    main()
