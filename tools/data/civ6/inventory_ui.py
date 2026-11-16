"""Inventory native Civilopedia artwork; reads game XML and existing extraction manifests."""
import argparse
import json
import re
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--game-assets', type=Path, required=True)
    parser.add_argument('--extracted', type=Path, default=Path('artifacts/blp'))
    parser.add_argument('--output', type=Path, default=Path('docs/reference/native-civilopedia-assets'))
    args = parser.parse_args()
    game = args.game_assets.resolve()
    ui = game / 'Base/Assets/UI'
    screen = ui / 'Civilopedia/CivilopediaScreen.xml'
    styles_file = ui / 'Civ6_Styles.xml'
    styles = defaultdict(list)
    for node in ET.parse(styles_file).getroot():
        styles[node.tag].append(node)
    references = defaultdict(list)
    visited = set()

    def visit(node, source, context):
        if 'Texture' in node.attrib:
            name = re.sub(r'\.(dds|png)$', '', node.attrib['Texture'], flags=re.I)
            lines = source.read_text().splitlines()
            evidence = next((i for i, line in enumerate(lines, 1)
                             if 'Texture="' + node.attrib['Texture'] + '"' in line
                             and (node.tag in line)), None)
            references[name].append({'source': str(source.relative_to(game)), 'line': evidence,
                                     'context': context, 'element': node.tag,
                                     'attributes': dict(node.attrib)})
        style = node.get('Style')
        if style and style not in visited:
            visited.add(style)
            for definition in styles[style]:
                visit(definition, styles_file, style)
        for child in node:
            visit(child, source, context)

    visit(ET.parse(screen).getroot(), screen, 'CivilopediaScreen')
    # Include all named Civilopedia styles, including conditional page controls.
    for name, definitions in styles.items():
        if name.startswith('Civilopedia_'):
            for definition in definitions:
                visit(definition, styles_file, name)
    extracted = defaultdict(list)
    for manifest in sorted(args.extracted.rglob('extraction.json')):
        data = json.loads(manifest.read_text())
        for texture in data['textures']:
            name = texture['name']
            if name in references or 'civilopedia' in name.lower():
                extracted[name].append({
                    'package': str(Path(data['package']).relative_to(game)),
                    'png': '<extracted>/' + str((manifest.parent / texture['file']).relative_to(args.extracted)),
                    'width': texture['width'], 'height': texture['height'],
                    'sha256': texture['sha256'],
                })
    assets = [{'name': name, 'references': references[name], 'variants': extracted[name],
               'status': 'extracted' if extracted[name] else 'unresolved'}
              for name in sorted(set(references) | set(extracted))]
    report = {'gameAssets': '<game Assets directory>', 'screen': str(screen.relative_to(game)), 'styles': str(styles_file.relative_to(game)),
              'assets': assets}
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.with_suffix('.json').write_text(json.dumps(report, indent=2) + '\n')
    md = ['# Native Civilopedia asset inventory', '',
          'This inventories native game sources; it is not the application publication manifest. See `docs/game-assets.md` for the normalized artwork workflow.', '',
          'Generated only from the installed game XML and local BLP extraction manifests. No third-party repository code or images are included.', '',
          f'- Native screen layout: `{screen.relative_to(game)}`',
          f'- Native shared styles: `{styles_file.relative_to(game)}`',
          '- Native page construction helpers: `Base/Assets/UI/Civilopedia/CivilopediaSupport.lua`',
          '- Chapter icon atlas definitions: `Base/Assets/UI/Icons/Icons_Civilopedia.xml`',
          '- Inline font icon definitions: `Base/Assets/UI/Icons/FontIcons.xml`', '',
          'Paths below are relative to the installed game Assets directory; `<extracted>` denotes the extraction output root. Game source and extraction output are not included in this document.', '',
          '## Texture locations', '',
          'Every package variant found is listed; this does not assert DLC load precedence. Textures without a direct XML reference are supplemental Civilopedia-named artwork. PNG dimensions are source pixels.', '',
          '| Texture | Dimensions | Source BLP | Extracted PNG |',
          '|---|---|---|---|']
    for asset in assets:
        if not asset['variants']:
            md.append(f'| `{asset["name"]}` | — | Unresolved | — |')
        for variant in asset['variants']:
            package = Path(variant['package'])
            md.append(f'| `{asset["name"]}` | {variant["width"]} × {variant["height"]} | `{package}` | `{variant["png"]}` |')
    md += ['', '## Native geometry and state definitions', '',
           'These are native XML attributes, not CSS declarations. Preserve source-pixel slicing separately from displayed dimensions. StateOffsetIncrement is the native sprite step; it does not by itself establish which row corresponds to each browser interaction state. Colors include native alpha/tint.', '']
    for asset in assets:
        if not asset['references']:
            continue
        md += [f'### {asset["name"]}', '']
        seen = set()
        for ref in asset['references']:
            signature = (ref['context'], json.dumps(ref['attributes'], sort_keys=True))
            if signature in seen:
                continue
            seen.add(signature)
            target = ref['source'] + (':' + str(ref['line']) if ref['line'] else '')
            attrs = '; '.join(f'{key}={value}' for key, value in ref['attributes'].items()
                              if key not in ('Texture', 'String'))
            md.append(f'- {ref["context"]} / {ref["element"]} (`{target}`): `{attrs}`')
        md.append('')
    md += ['## Layout facts for independent implementation', '',
           '- Native window: 1024 × 765; page list: 250px; article frame: 742px.',
           '- Two-column pages: left column 450px, remaining width assigned to the right column. Statistics frame: 260px.',
           '- Chapter buttons: 51 × 51 with 32 × 32 icons and a separate 67 × 68 selection overlay.',
           '- Article and statistics use the same 34 × 34 frame texture, with 17px corners and native alpha 128/255.',
           '- Portrait source dimensions and displayed dimensions differ: the XML requests 298 × 295 for the standard frame, with a centered 256 × 256 icon. Keep this distinction explicit.',
           '- The parchment is tiled. The burgundy backing is a solid XML color (46,16,20,255), not a missing image.',
           '- Stat separators are solid translucent boxes (0,20,20,70), not texture assets.',
           '- Entity portraits/icons are selected at runtime by the Civilopedia page Lua helpers and icon atlas definitions; this inventory focuses on shared UI artwork.', '',
           '## Rebuild the inventory', '', '```sh',
           'python3 -m tools.data.civ6.inventory_ui --game-assets "<Civ6.app>/Contents/Assets"',
           '```', '',
           'Requires Python 3 standard library only and the existing extracted PNG manifests. No SDK, Java, DDS converter, or additional software is needed to use these PNGs.', '']
    args.output.with_suffix('.md').write_text('\n'.join(md))
    print(json.dumps({'textures': len(assets), 'variants': sum(len(a['variants']) for a in assets),
                      'unresolved': [a['name'] for a in assets if a['status'] == 'unresolved'],
                      'report': str(args.output.with_suffix('.md').resolve())}, indent=2))


if __name__ == '__main__':
    main()
