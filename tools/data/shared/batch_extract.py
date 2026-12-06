#!/usr/bin/env python3
"""Extract the installed game's UI BLP packages, keeping DLC namespaces separate."""
import argparse
import hashlib
import json
from pathlib import Path
from tools.data.shared.extract_blp import extract


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--assets', type=Path, required=True)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    packages = sorted(p for p in args.assets.rglob('*.blp') if p.parent.name.casefold() == 'ui')
    if not packages:
        parser.error('No UI/*.blp packages found under the supplied Assets folder')
    summary = {'scope': 'UI BLP packages', 'assetsRoot': str(args.assets.resolve()), 'packages': [], 'errors': []}
    for index, package in enumerate(packages, 1):
        relative = package.relative_to(args.assets)
        output = args.out / relative.with_suffix('')
        try:
            previous = output / 'extraction.json'
            report = None
            if previous.exists():
                saved = json.loads(previous.read_text())
                if not saved['unsupported'] and saved['textures'] and all((output / t['file']).is_file() and hashlib.sha256((output / t['file']).read_bytes()).hexdigest() == t['sha256'] for t in saved['textures']):
                    with package.open('rb') as file:
                        digest = hashlib.sha256()
                        for chunk in iter(lambda: file.read(1024 * 1024), b''):
                            digest.update(chunk)
                    if digest.hexdigest() == saved['sha256']:
                        report = saved
            if report is None:
                report = extract(package, output)
            summary['packages'].append({'package': str(relative), 'report': str(output / 'extraction.json'), 'sha256': report['sha256'], 'textures': len(report['textures']), 'unsupported': report['unsupported']})
            print(f"[{index}/{len(packages)}] {relative}: {len(report['textures'])} PNGs, {len(report['unsupported'])} unsupported", flush=True)
        except (ValueError, OSError) as error:
            summary['errors'].append({'package': str(relative), 'error': str(error)})
            print(f'[{index}/{len(packages)}] {relative}: ERROR {error}', flush=True)
    summary['textureCount'] = sum(p['textures'] for p in summary['packages'])
    summary['unsupportedCount'] = sum(len(p['unsupported']) for p in summary['packages'])
    args.out.mkdir(parents=True, exist_ok=True)
    (args.out / 'summary.json').write_text(json.dumps(summary, indent=2) + '\n')
    print(f"Extracted {summary['textureCount']} textures; {summary['unsupportedCount']} unsupported strings; {len(summary['errors'])} package errors. See {args.out / 'summary.json'}", flush=True)


if __name__ == '__main__':
    main()
