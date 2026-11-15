"""Trace a private Civ VI candidate's artwork to the applied XML and extracted BLPs."""
import argparse
from collections import Counter, defaultdict
import json
import re
from pathlib import Path, PurePosixPath
import sqlite3
import xml.etree.ElementTree as ET

from tools.data.civ6.localization import component_sources, logged_loads
from tools.data.capture.snapshots import component_evidence, sha256, verify

TABLE_KEYS = {
    'IconDefinitions': ('name', 'atlas'),
    'IconAliases': ('name',),
    'IconTextureAtlases': ('name', 'iconsize'),
}
EXPANSIONS = {'standard': None, 'rise-and-fall': 'Expansion1', 'gathering-storm': 'Expansion2'}


def icon_changes(path):
    for table in ET.parse(path).getroot():
        if len(table) == 0:
            continue
        keys = TABLE_KEYS.get(table.tag)
        if keys is None:
            raise ValueError(f'Unsupported icon table {table.tag}')
        for row in table:
            fields = {k.lower(): v for k, v in row.attrib.items()}
            fields.update({child.tag.lower(): child.text for child in row})
            if row.tag == 'Delete' and set(fields) == {'name'}:
                yield table.tag, row.tag, (fields['name'],), fields
            elif row.tag in {'Row', 'Replace'} and all(fields.get(key) for key in keys):
                yield table.tag, row.tag, tuple(fields[key] for key in keys), fields
            else:
                raise ValueError(f'Unsupported icon operation {table.tag}/{row.tag}: {fields}')


def read_icons(assets, log, expansion):
    targets = {x['id'].strip('{}').lower() for x in component_evidence(log)['targetPackages']}
    owners = component_sources(assets, targets, 'UpdateIcons')
    tables = {name: {} for name in TABLE_KEYS}
    duplicates = []
    loads = []

    def apply(source, package, load):
        load.update(source=source.relative_to(assets).as_posix(), package=package)
        try:
            changes = list(icon_changes(source))
        except (ET.ParseError, ValueError) as error:
            load.update(status='unsupported-file', detail=str(error))
            return
        load.update(status='replayed', sha256=sha256(source))
        for table, action, key, fields in changes:
            records = tables[table]
            if action == 'Delete':
                for current in [current for current in records if current[0] == key[0]]:
                    del records[current]
            elif action == 'Row' and key in records:
                if records[key]['fields'] != fields:
                    duplicates.append({'table': table, 'key': key, 'ignoredSource': load['source']})
            else:
                records[key] = {'fields': fields, 'source': load['source'], 'package': package}

    for source in sorted((assets / 'Base/Assets/UI/Icons').glob('*.xml')):
        record = {}
        apply(source, 'Base', record)
        loads.append(record)
    for load in logged_loads(log, 'UpdateIcons', 'UpdateIcons'):
        loads.append(load)
        if 'status' in load:
            continue
        file = PurePosixPath(load['file'])
        matches = owners[load['component'], load['file']]
        # Both expansions declare Expansion1Icons, with mutually exclusive GameCore criteria.
        if load['component'] == 'Expansion1Icons' and len(matches) > 1:
            matches = [(package, p) for package, p in matches if p.parent.name == expansion]
        if file.is_absolute() or '..' in file.parts or len(matches) != 1:
            load['status'] = 'unresolved-owner'
            continue
        manifest = matches[0][1]
        source = manifest.parent / file
        load.update(source=source.relative_to(assets).as_posix(), package=manifest.parent.name)
        if not source.is_file() or not source.resolve().is_relative_to(manifest.parent.resolve()):
            load['status'] = 'unavailable-file'
            continue
        apply(source, manifest.parent.name, load)
    return tables, loads, duplicates


def texture_index(assets, extracted, active_packages):
    index = defaultdict(list)
    for manifest in sorted(extracted.rglob('extraction.json')):
        data = json.loads(manifest.read_text())
        package = Path(data['package']).relative_to(assets)
        owner = package.parts[1] if package.parts[0] == 'DLC' else package.parts[0]
        if owner not in active_packages:
            continue
        for texture in data['textures']:
            index[texture['name'].casefold()].append({
                'package': owner, 'blp': package.as_posix(), 'blpHash': data['sha256'],
                'png': (manifest.parent / texture['file']).relative_to(extracted).as_posix(),
                **{key: texture[key] for key in ('width', 'height', 'sha256')},
            })
    return index


def resolve_texture(index, name, owner):
    variants = index[Path(name).stem.casefold()]
    owned = [variant for variant in variants if variant['package'] == owner]
    candidates = owned or variants
    hashes = {variant['sha256'] for variant in candidates}
    if len(hashes) == 1:
        return {'status': 'mapped', 'texture': candidates[0]}
    return {'status': 'ambiguous-texture', 'variants': candidates} if hashes else {'status': 'missing-texture'}


def resolve_icon(tables, index, name, *, chapter=False, font=False, inline=False):
    definitions = tables['IconDefinitions']
    atlases = tables['IconTextureAtlases']
    aliases = tables['IconAliases']
    current = name
    visited = set()
    choices = []
    rejected = []
    while current not in visited:
        visited.add(current)
        for (icon, atlas), definition in definitions.items():
            if icon != current or (font and 'fonticons' not in Path(definition['source']).stem.lower()):
                continue
            for (atlas_name, _), record in atlases.items():
                fields = record['fields']
                if atlas != atlas_name:
                    continue
                if inline and 'baseline' not in fields:
                    continue
                cell = int(fields['iconsize'])
                if chapter and cell != 32:
                    continue
                match = resolve_texture(index, fields['filename'], record['package'])
                if match['status'] != 'mapped':
                    rejected.append({'atlas': atlas, 'file': fields['filename'], **match})
                    continue
                texture = match['texture']
                number = int(definition['fields'].get('index', 0))
                columns = int(fields.get('iconsperrow', 1))
                x = number % columns * cell + int(fields.get('offseth', 0))
                y = number // columns * cell + int(fields.get('offsetv', 0))
                if x < 0 or y < 0 or x + cell > texture['width'] or y + cell > texture['height']:
                    rejected.append({'atlas': atlas, 'file': fields['filename'], 'status': 'cell-outside-texture'})
                    continue
                choices.append({'cell': cell, 'x': x, 'y': y, 'texture': texture,
                                'definition': definition['source'], 'atlas': record['source']})
        if choices or (current,) not in aliases:
            break
        current = aliases[current,]['fields']['othername']
    if choices:
        largest = max(choice['cell'] for choice in choices)
        best = [choice for choice in choices if choice['cell'] == largest]
        variants = {(choice['texture']['sha256'], choice['x'], choice['y']) for choice in best}
        if len(variants) == 1:
            return {'status': 'mapped', 'resolvedIcon': current, **best[0]}
        return {'status': 'ambiguous-atlas', 'variants': best}
    return {'status': 'unresolved-icon', 'attempted': rejected, 'names': sorted(visited)}


def standalone_unit_icons(assets, index, packages, names):
    """Read standalone unit symbols from the enabled packages' icon references."""
    choices = defaultdict(list)
    for package in sorted(packages - {'Base'}):
        source = assets / 'DLC' / package / 'ArtDefs/IconReferences.artdef'
        if not source.is_file():
            continue
        for collection in ET.parse(source).getroot().findall('./m_RootCollections/Element'):
            if collection.find('m_CollectionName').get('text') != 'Icons':
                continue
            for icon in collection.findall('Element'):
                name = icon.find('m_Name').get('text')
                if name not in names:
                    continue
                for fields in icon.findall('./m_ChildCollections/Element/Element/m_Fields/m_Values'):
                    values = {field.find('m_ParamName').get('text'): field for field in fields}
                    if 'Texture' not in values or 'Size' not in values:
                        continue
                    filename = values['Texture'].find('m_EntryName').get('text')
                    cell = int(values['Size'].findtext('m_nValue'))
                    match = resolve_texture(index, filename, package)
                    if match['status'] != 'mapped':
                        continue
                    texture = match['texture']
                    if texture['package'] == package and texture['width'] == texture['height'] == cell:
                        choices[name].append({**match, 'resolvedIcon': name, 'cell': cell, 'x': 0, 'y': 0,
                                              'definition': source.relative_to(assets).as_posix()})
    resolved = {}
    for name, variants in choices.items():
        largest = max(variant['cell'] for variant in variants)
        best = [variant for variant in variants if variant['cell'] == largest]
        if len({variant['texture']['sha256'] for variant in best}) == 1:
            resolved[name] = best[0]
    return resolved


def apply_portrait_review(page_art, tables, index, review):
    for key, decision in review.items():
        portrait = page_art[key]
        if 'definition' in decision and portrait['status'] == 'ambiguous-atlas':
            matches = [variant for variant in portrait['variants'] if variant['definition'] == decision['definition']]
            if len(matches) != 1:
                raise ValueError(f'Reviewed definition is no longer an unambiguous option for {key}')
            mapping = matches[0]
        elif 'icon' in decision and portrait['status'] == 'unresolved-icon':
            mapping = resolve_icon(tables, index, decision['icon'])
            if mapping['status'] != 'mapped':
                raise ValueError(f'Reviewed fallback does not resolve for {key}')
        else:
            raise ValueError(f'Portrait review does not match the current audit for {key}')
        page_art[key] = {
            'kind': portrait['kind'], 'name': portrait['name'], **mapping,
            'status': 'mapped', 'review': decision,
        }


def inline_tokens(data):
    """Find glyphs in captured article keys and their localization dependency closure."""
    content = (data / 'content.json').read_text()
    expressions = (data / 'native-fact-expressions.json').read_text()
    roots = set(re.findall(r'\bLOC_[A-Za-z0-9_]+', content + expressions))
    tokens = set(re.findall(r'\[(ICON_\w+)\]', content + expressions, re.IGNORECASE))
    files = sorted((data / 'translations').glob('*.json'))
    if not files:
        raise ValueError('Candidate translations are missing')
    english = json.loads((data / 'translations/en_US.json').read_text())['entries']
    for path in files:
        rows = json.loads(path.read_text())['entries']
        pending, seen = list(roots), set()
        while pending:
            key = pending.pop()
            if key in seen:
                continue
            seen.add(key)
            text = (rows.get(key) or english.get(key) or {}).get('Text') or ''
            tokens.update(re.findall(r'\[(ICON_\w+)\]', text, re.IGNORECASE))
            pending.extend(re.findall(r'\bLOC_[A-Za-z0-9_]+', text))
    return {token.upper() for token in tokens}


def resolve_inline_icon(tables, index, token):
    # Inline definitions may be unprefixed (Turn, FAVOR) and can live in Yields
    # files rather than FontIcons files. Baseline-bearing atlases identify them.
    names = {name.casefold(): name for name, _ in tables['IconDefinitions']}
    for candidate in (token.removeprefix('ICON_'), token):
        name = names.get(candidate.casefold())
        if name:
            mapping = resolve_icon(tables, index, name, inline=True)
            if mapping['status'] != 'unresolved-icon':
                return mapping
    return resolve_icon(tables, index, names.get(token.casefold(), token))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('assets', 'snapshot', 'candidate', 'extracted', 'output'):
        parser.add_argument(f'--{name}', type=Path, required=True)
    parser.add_argument('--portrait-review', type=Path)
    args = parser.parse_args()
    assets = args.assets.resolve()
    snapshot = verify(args.snapshot)
    data = args.candidate / 'data'
    provenance = json.loads((data / 'capture-provenance.json').read_text())
    if provenance['capture'] != snapshot or snapshot['game'] != 'civ6':
        raise ValueError('Candidate and snapshot provenance do not match')
    content = json.loads((data / 'content.json').read_text())
    expansion = EXPANSIONS[content['ruleset']]
    if snapshot['profile']['ruleset'] != content['ruleset']:
        raise ValueError('Candidate ruleset does not match the snapshot')
    log = (args.snapshot / 'Modding.log').read_text(errors='replace')
    tables, loads, duplicates = read_icons(assets, log, expansion)
    packages = {'Base', *(load['package'] for load in loads if load['status'] == 'replayed')}
    index = texture_index(assets, args.extracted, packages)
    portraits = json.loads((data / 'native-portraits.json').read_text())
    icon_names = set()
    for page in content['entries']:
        for box in page.get('nativeSidebar', []):
            for item in box.get('items', []):
                refs = item.get('icons', []) + ([item['icon']] if item.get('icon') else [])
                icon_names.update(ref['icon'] for ref in refs)
    with sqlite3.connect((args.snapshot / 'cache/DebugGameplay.sqlite').resolve().as_uri() + '?mode=ro', uri=True) as db:
        sections = dict(db.execute('SELECT SectionId, Icon FROM CivilopediaSections'))
    chapter_icons = {s['id']: sections[s['id']] for s in content['sections'] if sections[s['id']]}
    icon_names.update(p['name'] for p in portraits.values() if p['kind'] != 'texture')
    icons = {name: resolve_icon(tables, index, name) for name in sorted(icon_names)}
    unresolved_units = {p['name'] for key, p in portraits.items()
                        if key.startswith('UNITS/') and p['kind'] == 'icon'
                        and icons[p['name']]['status'] == 'unresolved-icon'}
    icons.update(standalone_unit_icons(assets, index, packages, unresolved_units))
    chapters = {key: {'name': name, **resolve_icon(tables, index, name, chapter=True)}
                for key, name in chapter_icons.items()}
    page_art = {key: {**p, **(resolve_texture(index, p['name'], expansion) if p['kind'] == 'texture'
                            else icons[p['name']])} for key, p in sorted(portraits.items())}
    if args.portrait_review:
        review = json.loads(args.portrait_review.read_text())
        if review['ruleset'] != content['ruleset'] or review['gameplayHash'] != content['snapshot']['gameplayHash']:
            raise ValueError('Portrait review does not match the candidate capture')
        apply_portrait_review(page_art, tables, index, review['portraits'])
    font_names = {name for (name, _), definition in tables['IconDefinitions'].items()
                  if definition['package'] != 'Base' and 'fonticons' in Path(definition['source']).stem.lower()}
    font_icons = {name: resolve_icon(tables, index, name, font=True) for name in sorted(font_names)}
    inline_icons = {name: resolve_inline_icon(tables, index, name) for name in sorted(inline_tokens(data))}
    verified = set()
    for mapping in [*icons.values(), *page_art.values(), *chapters.values(), *font_icons.values(), *inline_icons.values()]:
        if mapping['status'] != 'mapped':
            continue
        texture = mapping['texture']
        if texture['png'] not in verified:
            if sha256(args.extracted / texture['png']) != texture['sha256']:
                raise ValueError(f"Extracted PNG hash mismatch: {texture['png']}")
            verified.add(texture['png'])
    result = {
        'status': 'candidate-artwork-audit',
        'candidateContentSha256': sha256(data / 'content.json'),
        'ruleset': content['ruleset'],
        'counts': {
            'portraits': dict(Counter(record['status'] for record in page_art.values())),
            'chapterIcons': dict(Counter(record['status'] for record in chapters.values())),
            'portraitAndSidebarIcons': dict(Counter(record['status'] for record in icons.values())),
            'expansionFontIcons': dict(Counter(record['status'] for record in font_icons.values())),
            'inlineIcons': dict(Counter(record['status'] for record in inline_icons.values())),
            'sourceFiles': dict(Counter(record['status'] for record in loads)),
            'verifiedTextures': len(verified),
        },
        'portraits': page_art,
        'chapterIcons': chapters,
        'expansionFontIcons': font_icons,
        'inlineIcons': inline_icons,
        'portraitAndSidebarIcons': icons,
        'sourceFiles': loads,
        'conflictingInserts': duplicates,
        'limitations': ['Uses Base and the final logged gameplay UpdateIcons actions. Implicit and frontend-only loads are outside this replay.',
                        'Texture ownership and the largest valid atlas cell are used to propose matches. Engine size selection and art overrides need live comparison.'],
    }
    with args.output.open('x') as file:
        json.dump(result, file, indent=2)
        file.write('\n')
    print(json.dumps(result['counts']))


if __name__ == '__main__':
    main()
