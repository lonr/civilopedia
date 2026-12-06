"""Publish a candidate's audited native VI artwork without a preview frontend."""
import argparse
from hashlib import sha256
import json
from pathlib import Path


def publish(candidate, extracted):
    data = candidate / 'data'
    source = (data / 'content.json').read_bytes()
    content = json.loads(source)
    audit_file = data / 'artwork-audit.json'
    audit = json.loads(audit_file.read_text())
    if audit['ruleset'] != content['ruleset'] or audit.get('candidateContentSha256') != sha256(source).hexdigest():
        raise ValueError('Artwork audit does not match this candidate; rerun the native artwork audit')
    pending, source_images, source_hashes = {}, {}, {}
    def sprite(mapping):
        if mapping['status'] != 'mapped':
            raise ValueError('Unresolved native artwork: ' + str(mapping))
        texture = mapping['texture']
        path = extracted / texture['png']
        if path not in source_hashes:
            source_hashes[path] = sha256(path.read_bytes()).hexdigest()
        if source_hashes[path] != texture['sha256']:
            raise ValueError('Extracted image checksum mismatch: ' + str(path))
        if path not in source_images:
            source_images[path] = path.read_bytes()
        encoded = source_images[path]
        name = path.stem + '-' + sha256(encoded).hexdigest()[:12] + '.png'
        pending[name] = encoded
        result = {'src': 'artwork/' + name}
        if 'cell' in mapping:
            result.update({key: mapping[key] for key in ['cell', 'x', 'y']})
            result.update({key: texture[key] for key in ['width', 'height']})
        return result
    icons = {}
    for name, mapping in audit['portraitAndSidebarIcons'].items():
        cell = sprite(mapping)
        icons[name] = {'small': cell, 'large': cell}
    for mapping in audit['chapterIcons'].values():
        cell = sprite(mapping)
        icons[mapping['name']] = {'small': cell, 'large': cell}
    for token, mapping in audit['inlineIcons'].items():
        cell = sprite(mapping)
        icons['ICON_FONT_' + token.removeprefix('ICON_')] = {'small': cell, 'large': cell}
    entries = {}
    by_key = {entry['key']: entry for entry in content['entries']}
    for key, mapping in audit['portraits'].items():
        cell = sprite(mapping)
        if 'cell' in cell:
            name = 'ICON_PORTRAIT_' + by_key[key]['id']
            icons[name] = {'small': cell, 'large': cell}
            entries[key] = name
        else:
            by_key[key]['portrait'] = cell['src']
    # Everything resolves before any candidate outputs are changed.
    output = data / 'artwork'
    output.mkdir(exist_ok=True)
    for name, encoded in pending.items():
        (output / name).write_bytes(encoded)
    (data / 'ui-art.json').write_text(json.dumps({'schemaVersion': 1, 'icons': icons, 'entries': entries}, separators=(',', ':')) + '\n')
    (data / 'content.json').write_text(json.dumps(content, separators=(',', ':')) + '\n')
    (data / 'artwork-publication.json').write_text(json.dumps({'auditSha256': sha256(audit_file.read_bytes()).hexdigest(),
        'sourceContentSha256': sha256(source).hexdigest(), 'images': len(pending)}, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--candidate', required=True, type=Path)
    parser.add_argument('--extracted', required=True, type=Path)
    args = parser.parse_args()
    publish(args.candidate, args.extracted)
