"""Record the shipped Civilopedia's visible static sidebar panels, in XML order."""
from collections import Counter
from pathlib import Path
import re
import xml.etree.ElementTree as ET

from tools.data.capture.snapshots import ROOT


class NativePanels:
    def __init__(self, english):
        self.english = english
        self.expressions = {}
        self.active = False
        self.counts = Counter()
        self.artwork = {}

    def configure(self, lua, db):
        self.lua = lua
        g = lua.globals()
        def text(key, *args):
            key = str(key) if key is not None else ''
            if not args:
                return '{' + key + '}' if self.active and key.startswith('TXT_KEY_') else key
            marker = 'TXT_KEY_NATIVE_EXPR_' + str(len(self.expressions))
            self.expressions[marker] = {'key': key, 'args': list(args)}
            return '{' + marker + '}'
        g.capture_text = text
        g.capture_has_text = lambda key: key in self.english
        g.GameDefines = lua.table_from({row['Name']: row['Value'] for row in db.execute('SELECT * FROM Defines')})
        yields = {row['Type']: row['ID'] for row in db.execute('SELECT * FROM Yields')}
        g.YieldTypes = lua.table_from({'NUM_YIELD_TYPES': len(yields), **yields})
        g.GameInfoTypes = lua.table_from(yields)
        lua.execute((ROOT / 'tools/data/civ5/panels.lua').read_text())

    def install(self, categories, xml):
        self.active = True
        self.lua.globals().install_native_capture(categories)
        root = ET.parse(xml).getroot()
        stack = root.find('.//Stack[@ID="NarrowStack"]')
        if stack is None:
            raise ValueError('Native sidebar stack unavailable')
        self.frames = []
        for frame in stack:
            labels = list(frame.iter('Label'))
            if frame.tag != 'Grid' or not labels:
                continue
            heading = labels[0]
            self.frames.append((frame.get('ID'), heading.get('String', ''), heading.get('ID'),
                                [label.get('ID') for label in labels[1:] if label.get('ID')],
                                {element.get('ID') for element in frame.iter() if element.get('ID')}))

    def capture(self, page, category, native_id, db, article_source, sections):
        self.expressions = {}
        if category == 1:
            page['nativeSidebar'] = []
            page['nativeExpressions'] = {}
            return
        capture = self.lua.globals().begin_native_article(category, native_id)
        controls = {key: dict(value) for key, value in capture.controls.items()}
        if page['layout'] == 'Resolutions':
            page['artwork'] = {'texture': controls['Portrait']['texture']}
        if page['layout'] == 'LeagueProjects':
            summary = controls.get('SummaryLabel', {}).get('text', '')
            # The native summary separates reward expressions with blank lines.
            summary = summary.replace('[NEWLINE][NEWLINE]', '[NEWLINE]')
            page['chapters'] = [{'title': '', 'paragraphs': [summary]}] if summary else []
        buttons = [dict(value) for _, value in sorted(capture.buttons.items())]
        boxes = []
        for frame, title, heading_id, value_ids, descendants in self.frames:
            if controls.get(frame, {}).get('hidden') is not False:
                continue
            title = controls.get(heading_id, {}).get('text', title)
            rows = [{'text': controls[label]['text']} for label in value_ids
                    if controls.get(label, {}).get('text')]
            links = []
            for button in buttons:
                if button.get('panel') not in descendants:
                    continue
                if button.get('category') is None:
                    if button.get('name'):
                        links.append({'text': button['name']})
                    continue
                target_category = int(button['category'])
                table, record = article_source(db, sections[target_category - 1], button['id'])
                key = sections[target_category - 1] + '/' + record['Type']
                name = button.get('name') or record.get('ShortDescription') or record.get('Description')
                if not name:
                    raise ValueError('Native sidebar link has no label: ' + key)
                link = {'text': name, 'target': key}
                if record.get('IconAtlas') and record.get('PortraitIndex') is not None:
                    link['artwork'] = key
                    self.artwork[key] = {'key': key, 'id': record['Type'], 'artwork': {'atlas': record['IconAtlas'], 'index': record['PortraitIndex']}}
                links.append(link)
            if links:
                rows.append({'links': links})
            if not rows:
                # Hidden/empty control groups are intentionally omitted.
                continue
            boxes.append({'id': frame, 'title': title, 'rows': rows})
        page['nativeSidebar'] = boxes
        page['nativeExpressions'] = dict(self.expressions)
        self.counts[page['layout']] += len(boxes)

    def capture_homepage(self, page, category):
        capture = self.lua.globals().begin_native_homepage(category)

        def key(value):
            if value is None:
                return ''
            match = re.fullmatch(r'\{(TXT_KEY_\w+)\}', value)
            if not match:
                raise ValueError(f'Unrecognized native V introduction text: {value}')
            return match[1]

        page['textFields']['Quote'] = key(capture.controls.HomePageBlurbLabel.text)
        chapters = []
        for _, block in sorted(capture.homepageBlocks.items()):
            chapters.append({'title': key(block.BBTextHeader.text), 'paragraphs': [key(block.BBTextLabel.text)]})
        page['chapters'] = chapters
        if capture.portraitSource:
            return capture.portraitSource
        if capture.portrait:
            page['artwork'] = dict(capture.portrait)
        elif capture.controls.Portrait and capture.controls.Portrait.texture:
            page['artwork'] = {'texture': capture.controls.Portrait.texture}
        else:
            raise ValueError(f'No native V home portrait: {page["key"]}')


def localization_sources(page):
    """Collect real keys from control strings and positional templates, never markers."""
    strings = []
    for box in page.get('nativeSidebar', []):
        strings.append(box['title'])
        for row in box['rows']:
            strings.append(row.get('text', ''))
            for link in row.get('links', []):
                strings.append(link['text'])
    for expression in page.get('nativeExpressions', {}).values():
        strings.append(expression['key'])
        strings.extend(value for value in expression['args'] if isinstance(value, str))
    result = set()
    for text in strings:
        result.update(re.findall(r'TXT_KEY_\w+', text))
    return {key for key in result if not key.startswith('TXT_KEY_NATIVE_EXPR_')}
