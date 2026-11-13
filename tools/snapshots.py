#!/usr/bin/env python3
"""Private, read-only game capture and reproducible encyclopedia inventories.

No game installation is required for baseline, compare, verify, or fixture tests.
Captures are observations, not certification of a publishable gameplay profile.
"""
import argparse
from collections import Counter
from datetime import datetime, timezone
import hashlib
import json
from pathlib import Path
import re
import shutil
import sqlite3
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
GAMES = {
    'civ5': {'app': '8930', 'cache': "Sid Meier's Civilization 5/cache",
             'gameplay': 'Civ5DebugDatabase.db', 'localization': 'Localization-Merged.db'},
    'civ6': {'app': '289070', 'cache': "Sid Meier's Civilization VI/Firaxis Games/Sid Meier's Civilization VI/Cache",
             'gameplay': 'DebugGameplay.sqlite', 'localization': 'DebugLocalization.sqlite'},
    'civ7': {'app': '1295660', 'cache': 'Civilization VII/Debug',
             'gameplay': 'gameplay-copy.sqlite', 'localization': 'localization-copy.sqlite'},
}


def sha256(path):
    digest = hashlib.sha256()
    with Path(path).open('rb') as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b''):
            digest.update(block)
    return digest.hexdigest()


def write_json(path, value):
    Path(path).write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def connect(path):
    db = sqlite3.connect(Path(path).resolve().as_uri() + '?mode=ro', uri=True)
    db.row_factory = sqlite3.Row
    db.execute('PRAGMA query_only=ON')
    return db


def rows(db, table):
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type IN ('table','view') AND name=?", (table,)).fetchone():
        return []
    return [dict(row) for row in db.execute('SELECT * FROM "' + table.replace('"', '""') + '"')]


def lower(row):
    return {key.lower(): value for key, value in row.items()}


def inventory(path, game):
    """Execute shipped page discovery, never infer page count from entity counts."""
    db = connect(path)
    try:
        tables = [row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        if game == 'civ5':
            return {'status': 'requires-native-lua-adapter', 'pageCount': None,
                    'tableCount': len(tables), 'pages': [],
                    'limitations': ['Entity row counts are not a native Civilopedia page inventory.']}
        age = None
        if game == 'civ7':
            active = [r['AgeType'] for r in rows(db, 'Ages') if r.get('Active') == 1]
            if len(active) != 1:
                raise ValueError('VII capture must identify exactly one active Age; capture an in-game cache.')
            age = active[0]
        sections = {lower(r)['sectionid'] for r in rows(db, 'CivilopediaSections')}
        sections -= {lower(r)['sectionid'] for r in rows(db, 'CivilopediaSectionExcludes')}
        if not sections:
            raise ValueError('No active Civilopedia sections found')
        excluded_pages = {(lower(r)['sectionid'], lower(r)['pageid']) for r in rows(db, 'CivilopediaPageExcludes')}
        excluded_groups = {(lower(r)['sectionid'], lower(r)['pagegroupid']) for r in rows(db, 'CivilopediaPageGroupExcludes')}
        layouts = {lower(r)['pagelayoutid']: r.get('ScriptTemplate') for r in rows(db, 'CivilopediaPageLayouts')}
        candidates = [lower(r) for r in rows(db, 'CivilopediaPages')]
        queries = rows(db, 'CivilopediaPageQueries')
        for query in queries:
            sql = query['SQL']
            if game == 'civ7':
                # SQLite reports whether this particular shipped query accepts the Age argument.
                try:
                    result = db.execute(sql, (age,))
                except sqlite3.ProgrammingError as error:
                    if 'uses 0' not in str(error):
                        raise
                    result = db.execute(sql)
                for raw in result:
                    r = lower(dict(raw))
                    if all(isinstance(r.get(key), str) for key in ('pageid', 'name', 'pagelayoutid')):
                        candidates.append(dict(r, sectionid=query['SectionID']))
            else:
                for raw in db.execute(sql):
                    r = dict(raw)
                    candidates.append({
                        'sectionid': query['SectionId'], 'pageid': r[query['PageIdColumn']],
                        'pagegroupid': r.get(query.get('PageGroupIdColumn')),
                        'pagelayoutid': r[query['PageLayoutIdColumn']], 'name': r[query['NameColumn']],
                    })
        pages = {}
        rejected = Counter()
        for row in candidates:
            section, page = row['sectionid'], row['pageid']
            if section not in sections:
                rejected['inactiveSection'] += 1
                continue
            if (section, page) in excluded_pages or (section, row.get('pagegroupid')) in excluded_groups:
                rejected['pageOrGroupExclusion'] += 1
                continue
            key = section + '/' + page
            if key in pages:
                raise ValueError('Duplicate page identity: ' + key)
            layout = row.get('pagelayoutid')
            pages[key] = {'key': key, 'section': section, 'id': page,
                          'layout': layouts.get(layout) or layout, 'name': row.get('name')}
        return {'status': 'database-inventory', 'age': age, 'pageCount': len(pages),
                'sectionCount': len(sections), 'queryCount': len(queries),
                'sections': dict(sorted(Counter(p['section'] for p in pages.values()).items())),
                'rejectedRows': dict(rejected), 'pages': [pages[k] for k in sorted(pages)],
                'limitations': ['Native fact capture and in-game verification are still required.'] +
                (['Runtime SSO exclusions and further UI duplicate handling are not applied.'] if game == 'civ7' else [])}
    finally:
        db.close()


def localization(path, pages):
    db = connect(path)
    try:
        columns = {r[1] for r in db.execute('PRAGMA table_info(LocalizedText)')}
        if not {'Language', 'Tag', 'Text'} <= columns:
            raise ValueError('Unsupported localization schema')
        names = {p['name'] for p in pages if p.get('name')}
        locales = {}
        for locale, count in db.execute('SELECT Language, count(*) FROM LocalizedText GROUP BY Language'):
            available = {r[0] for r in db.execute("SELECT Tag FROM LocalizedText WHERE Language=? AND Text IS NOT NULL AND trim(Text)<>''", (locale,))}
            locales[locale] = {'rows': count, 'missingArticleNameKeys': sorted(names - available)}
        return {'locales': locales, 'requiredArticleNameKeys': len(names),
                'limitations': ['Name coverage only; prose, grammatical formatting and installed XML supplements require a separate audit.']}
    finally:
        db.close()


def component_evidence(text):
    # The last successfully applied sequence is relevant; earlier launches are not.
    start = text.rfind('Target Mods (in no particular order):')
    if start < 0:
        return {'targetPackages': [], 'appliedComponents': [], 'completed': False}
    tail = text[start:]
    complete = 'Applied all components of enabled mods.' in tail
    packages = []
    for line in tail.splitlines()[1:]:
        package = re.fullmatch(r'\[[^\]]+\]\s+([\w{}-]+)\s+\((.*)\)', line)
        if not package:
            break
        packages.append(package.groups())
    no_active_mods = re.search(
        r'Target in-game actions \(in order of application\):\s*\[[^\]]+\] No active mods\.',
        tail.split('Applied all components of enabled mods.', 1)[0],
    ) is not None
    components = re.findall(r'Applying Component - ([^\r\n]+)', tail)
    return {'targetPackages': [{'id': key, 'name': name} for key, name in packages],
            'appliedComponents': list(dict.fromkeys(components)), 'completed': complete,
            'noActiveGameplayMods': no_active_mods}


def observed_profile(path, game, evidence, age):
    db = connect(path)
    try:
        tables = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    finally:
        db.close()
    ruleset = None
    signals = []
    if game == 'civ6':
        applied = '\n'.join(evidence.get('appliedComponents', []))
        if 'Units_XP2' in tables and 'Expansion2' in applied and evidence.get('completed'):
            ruleset = 'gathering-storm'
            signals = ['Units_XP2 table', 'Completed log sequence with Expansion2 components']
        elif 'Governors' in tables and 'Expansion1' in applied and evidence.get('completed'):
            ruleset = 'rise-and-fall'
            signals = ['Governors table', 'Completed log sequence with Expansion1 components']
        elif (evidence.get('completed') and evidence.get('noActiveGameplayMods')
              and not applied and not {'Governors', 'Units_XP2'} & tables):
            config = connect(path.with_name('DebugConfiguration.sqlite'))
            try:
                available = config.execute('SELECT RulesetType FROM Rulesets').fetchall()
            finally:
                config.close()
            if [row[0] for row in available] == ['RULESET_STANDARD']:
                ruleset = 'standard'
                signals = ['Only Standard ruleset in configuration', 'Completed gameplay log with no active mods',
                           'No expansion gameplay tables']
    return {'game': game, 'ruleset': ruleset, 'age': age,
            'verification': 'observed-not-certified', 'evidence': signals,
            'modes': None, 'scenario': None,
            'limitations': ['Available rulesets and installed packages do not establish active settings.',
                            'Modes/scenario and correspondence between the log and cache need capture-session verification.']}


def file_record(path, relative):
    return {'path': relative, 'bytes': path.stat().st_size, 'sha256': sha256(path)}


def signatures(paths):
    return {str(p): (p.stat().st_size, p.stat().st_mtime_ns, sha256(p)) for p in paths if p.exists()}


def snapshot_database(source, target):
    src = connect(source)
    dst = sqlite3.connect(target)
    try:
        deadline = time.monotonic() + 30
        def progress(_status, _remaining, _total):
            if time.monotonic() > deadline:
                raise ValueError('Database backup timed out; close the game and retry: ' + str(source))
        src.backup(dst, pages=256, progress=progress)
        result = dst.execute('PRAGMA quick_check').fetchall()
        if result != [('ok',)]:
            raise ValueError('SQLite integrity check failed: ' + str(source))
    finally:
        dst.close()
        src.close()


def capture(game, cache, destination, log=None, steam_manifest=None):
    cache, destination = Path(cache).resolve(), Path(destination).resolve()
    if destination.exists():
        raise ValueError('Destination already exists; choose a new capture directory')
    if destination.is_relative_to(cache):
        raise ValueError('Capture output must be outside the source cache')
    config = GAMES[game]
    for name in (config['gameplay'], config['localization']):
        if not (cache / name).is_file():
            raise ValueError('Missing required database: ' + str(cache / name))
    sources = sorted(p for p in cache.iterdir() if p.suffix.lower() in ('.sqlite', '.db'))
    extras = [Path(p).resolve() for p in (log, steam_manifest) if p is not None]
    watched = sources + [Path(str(p) + suffix) for p in sources for suffix in ('-wal', '-journal')] + extras
    before = signatures(watched)
    destination.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix='.capture-', dir=destination.parent))
    try:
        (stage / 'cache').mkdir()
        files = []
        for source in sources:
            target = stage / 'cache' / source.name
            snapshot_database(source, target)
            files.append(file_record(target, 'cache/' + source.name))
        evidence = component_evidence(Path(log).read_text(errors='replace')) if log else component_evidence('')
        build_id = None
        for source, name in ((log, 'Modding.log'), (steam_manifest, 'steam-appmanifest.acf')):
            if source:
                target = stage / name
                shutil.copyfile(source, target)
                files.append(file_record(target, name))
                if name.endswith('.acf'):
                    match = re.search(r'"buildid"\s+"(\d+)"', target.read_text())
                    build_id = match.group(1) if match else None
        if before != signatures(watched) or sources != sorted(p for p in cache.iterdir() if p.suffix.lower() in ('.sqlite', '.db')):
            raise ValueError('Source files changed during capture. Close the game and retry.')
        found = inventory(stage / 'cache' / config['gameplay'], game)
        loc = localization(stage / 'cache' / config['localization'], found['pages'])
        profile = observed_profile(stage / 'cache' / config['gameplay'], game, evidence, found.get('age'))
        for name, value in [('inventory.json', found), ('localization-report.json', loc), ('component-evidence.json', evidence)]:
            write_json(stage / name, value)
            files.append(file_record(stage / name, name))
        manifest = {'schemaVersion': 1, 'kind': 'game-cache-capture',
                    'capturedAt': datetime.now(timezone.utc).isoformat(), 'game': game,
                    'steamBuildId': build_id, 'sourceCache': str(cache), 'profile': profile,
                    'files': files, 'sourceHashes': {str(p.relative_to(cache)): before[str(p)][2] for p in sources},
                    'sourceModifiedAt': {p.name: datetime.fromtimestamp(before[str(p)][1] / 1e9, timezone.utc).isoformat() for p in sources},
                    'consistency': 'SQLite backup API; database/WAL/journal/log hashes unchanged during capture'}
        write_json(stage / 'manifest.json', manifest)
        stage.rename(destination)
        return manifest
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def baseline(destination):
    destination = Path(destination).resolve()
    if destination.exists():
        raise ValueError('Baseline destination already exists')
    selected = subprocess.check_output(['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], cwd=ROOT).decode().split('\0')
    selected = sorted({name for name in selected if name and (ROOT / name).is_file()})
    if destination == ROOT or any((ROOT / name).is_relative_to(destination) for name in selected):
        raise ValueError('Baseline output overlaps source files')
    destination.parent.mkdir(parents=True, exist_ok=True)
    stage = Path(tempfile.mkdtemp(prefix='.baseline-', dir=destination.parent))
    try:
        records = []
        for name in selected:
            source, target = ROOT / name, stage / name
            if source.is_symlink():
                raise ValueError('Baseline does not follow symlinks: ' + name)
            target.parent.mkdir(parents=True, exist_ok=True)
            original_hash = sha256(source)
            shutil.copyfile(source, target)
            record = file_record(target, name)
            if record['sha256'] != original_hash or sha256(source) != original_hash:
                raise ValueError('Source changed while preserving baseline: ' + name)
            records.append(record)
        manifest = {'schemaVersion': 1, 'kind': 'working-checkout-baseline',
                    'capturedAt': datetime.now(timezone.utc).isoformat(),
                    'gitHead': subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=ROOT).decode().strip(),
                    'gitStatus': subprocess.check_output(['git', 'status', '--short'], cwd=ROOT).decode(),
                    'files': records}
        write_json(stage / 'baseline-manifest.json', manifest)
        stage.rename(destination)
        return manifest
    finally:
        if stage.exists():
            shutil.rmtree(stage)


def verify(directory):
    directory = Path(directory).resolve()
    manifest_path = directory / 'manifest.json'
    if not manifest_path.exists():
        manifest_path = directory / 'baseline-manifest.json'
    manifest = json.loads(manifest_path.read_text())
    for record in manifest['files']:
        path = (directory / record['path']).resolve()
        if not path.is_relative_to(directory) or not path.is_file():
            raise ValueError('Missing or unsafe artifact: ' + record['path'])
        if path.stat().st_size != record['bytes'] or sha256(path) != record['sha256']:
            raise ValueError('Artifact checksum mismatch: ' + record['path'])
    return manifest


def compare(before, after):
    def load(path):
        value = json.loads(Path(path).read_text())
        if value.get('pageCount', 0) is None:
            raise ValueError('Cannot compare an unimplemented native page inventory')
        return {p['key']: p for p in value.get('entries', value.get('pages', []))}
    old, new = load(before), load(after)
    added, removed = set(new) - set(old), set(old) - set(new)
    # Intro/generic pages have no globally meaningful entity identity.
    def identity(p):
        return (p.get('layout'), p['id']) if p.get('layout') not in ('Simple', 'FrontPage', None) else None
    old_entities, new_entities = {}, {}
    for source, keys, target in ((old, removed, old_entities), (new, added, new_entities)):
        for key in keys:
            entity = identity(source[key])
            if entity:
                target.setdefault(entity, []).append(key)
    moved = [{'from': old_entities[key][0], 'to': new_entities[key][0]}
             for key in sorted(old_entities.keys() & new_entities.keys())
             if len(old_entities[key]) == len(new_entities[key]) == 1]
    return {'beforePages': len(old), 'afterPages': len(new), 'netIncrement': len(new) - len(old),
            'addedRoutes': sorted(added), 'removedRoutes': sorted(removed), 'movedEntities': moved,
            'limitations': ['Route inventory comparison only; additions include moves and introductions.',
                            'Does not compare article facts/prose or establish DLC attribution.']}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    save = commands.add_parser('baseline')
    save.add_argument('--output', required=True)
    take = commands.add_parser('capture')
    take.add_argument('--game', choices=GAMES, required=True)
    take.add_argument('--cache')
    take.add_argument('--log')
    take.add_argument('--steam-manifest')
    take.add_argument('--output', required=True)
    check = commands.add_parser('verify')
    check.add_argument('directory')
    diff = commands.add_parser('compare')
    diff.add_argument('--before', required=True)
    diff.add_argument('--after', required=True)
    diff.add_argument('--output', required=True)
    args = parser.parse_args()
    if args.command == 'baseline':
        result = baseline(args.output)
    elif args.command == 'capture':
        support = Path.home() / 'Library/Application Support'
        cache = Path(args.cache) if args.cache else support / GAMES[args.game]['cache']
        log = Path(args.log) if args.log else cache.parent / 'Logs/Modding.log'
        steam = Path(args.steam_manifest) if args.steam_manifest else support / 'Steam/steamapps' / ('appmanifest_' + GAMES[args.game]['app'] + '.acf')
        for explicit, source in ((args.log, log), (args.steam_manifest, steam)):
            if explicit and not source.is_file():
                raise ValueError('Explicit source file does not exist: ' + str(source))
        result = capture(args.game, cache, args.output, log if log.is_file() else None, steam if steam.is_file() else None)
    elif args.command == 'verify':
        result = verify(args.directory)
    else:
        result = compare(args.before, args.after)
        output = Path(args.output)
        if output.exists():
            raise ValueError('Comparison destination already exists')
        output.parent.mkdir(parents=True, exist_ok=True)
        write_json(output, result)
    summary = {k: v for k, v in result.items() if k not in ('files', 'gitStatus', 'sourceHashes', 'addedRoutes', 'removedRoutes', 'movedEntities')}
    for key in ('addedRoutes', 'removedRoutes', 'movedEntities'):
        if key in result:
            summary[key] = len(result[key])
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
