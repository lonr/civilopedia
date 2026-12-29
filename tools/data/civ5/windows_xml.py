"""Supplement the captured V profiles from a private Windows localization export."""
from collections import defaultdict
from hashlib import sha256
import json
import xml.etree.ElementTree as ET
from zipfile import ZipFile

from tools.data.bundle import REQUIRED_LOCALES
from tools.data.civ5.content import LOCALES, coverage

LANGUAGES = {name.lower().replace('-', '_'): name.replace('-', '_') for name in REQUIRED_LOCALES['5']}
LAYERS = {
    'base': ('base', 'dlc'),
    'gods-and-kings': ('base', 'dlc', 'Expansion'),
    'brave-new-world': ('base', 'dlc', 'Expansion', 'Expansion2'),
}


def read_windows_xml(path):
    layers = defaultdict(lambda: defaultdict(set))
    with ZipFile(path) as archive:
        raw = archive.read('manifest.json')
        manifest = json.loads(raw)
        if (manifest['app'], manifest['os'], manifest['kind']) != (8930, 'windows', 'private-xml-only'):
            raise ValueError('Expected Civ V Windows XML')
        sources = manifest['sources']
        if sorted(archive.namelist()) != sorted([*sources, 'manifest.json']):
            raise ValueError('Windows XML inventory differs from manifest')
        for name, meta in sources.items():
            data = archive.read(name)
            if sha256(data).hexdigest() != meta['sha256']:
                raise ValueError('Windows XML checksum mismatch: ' + name)
            # Alternate English map packs are outside the captured profiles.
            if name.startswith('map-packs/'):
                continue
            if name.startswith('base/Assets/Gameplay/XML/NewText/'):
                layer = 'base'
            elif name.startswith('dlc/Assets/DLC/'):
                package = name.split('/')[3]
                layer = package if package in ('Expansion', 'Expansion2') else 'dlc'
            else:
                raise ValueError('Unknown localization package: ' + name)
            for table in ET.fromstring(data):
                if not table.tag.lower().startswith('language_'):
                    continue  # Language definitions
                locale = LANGUAGES[table.tag.lower().removeprefix('language_')]
                if '/' + locale.lower() + '/' not in name.lower():
                    raise ValueError('Mismatched XML locale: ' + name)
                for row in table.findall('Row'):
                    layers[layer][locale, row.attrib['Tag']].add((
                        row.findtext('Text', '').strip(), row.findtext('Gender'), row.findtext('Plurality')))
    provenance = {
        'kind': manifest['kind'], 'buildId': manifest['buildId'], 'cacheVerified': False,
        'manifestSha256': sha256(raw).hexdigest(), 'files': len(sources),
        'depotManifests': sorted({item['depotManifest'] for meta in sources.values() for item in meta['steam']}),
    }
    return layers, provenance


def supplement(profile, content, captured, layers):
    if set(captured) != set(LOCALES):
        raise ValueError('Expected all five V capture languages')
    # Higher layers replace lower ones. Never resolve a tie by ZIP entry order.
    selected = {}
    for layer in LAYERS[profile]:
        selected.update(layers[layer])
    result = captured.copy()
    keys = sorted(captured['en_US'])
    for locale in LANGUAGES.values():
        rows = {}
        for key in keys:
            choices = selected.get((locale, key), set())
            if len(choices) != 1:
                raise ValueError(f'{profile}/{locale}: missing or ambiguous XML for {key}')
            text, gender, plurality = next(iter(choices))
            if not text:
                raise ValueError(f'{profile}/{locale}: blank XML for {key}')
            rows[key] = {'text': text, 'gender': gender, 'plurality': plurality}
        if locale in captured:
            if rows != captured[locale]:
                raise ValueError(f'{profile}/{locale}: Windows XML differs from captured localization')
        else:
            result[locale] = rows
    required, audit = coverage(content, result)
    if required != set(keys):
        raise ValueError(f'{profile}: XML references differ from the captured key inventory')
    return result, audit
