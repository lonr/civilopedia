"""The shared, versioned normalized-input contract for every game importer."""
from hashlib import sha256
import json
from pathlib import Path
import subprocess
import tempfile

from tools.paths import ROOT
from tools.data.shared.webp import encoding_policy, encode_webp
LOCALES = {'en-US': 'English', 'de-DE': 'Deutsch', 'fr-FR': 'Français', 'it-IT': 'Italiano', 'es-ES': 'Español', 'ja-JP': '日本語', 'ko-KR': '한국어', 'pl-PL': 'Polski', 'pt-BR': 'Português', 'ru-RU': 'Русский', 'zh-Hans-CN': '简体中文', 'zh-Hant-HK': '繁體中文'}

PROFILES = {
    '5': [('base', 'Base'), ('gods-and-kings', 'Gods & Kings'), ('brave-new-world', 'Brave New World')],
    '6': [('standard', 'Standard'), ('rise-and-fall', 'Rise and Fall'), ('gathering-storm', 'Gathering Storm')],
    '7': [('antiquity', 'Antiquity'), ('exploration', 'Exploration'), ('modern', 'Modern')],
}


def read(path):
    return json.loads(Path(path).read_text())


REQUIRED_LOCALES = read(ROOT / 'src/lib/required-locales.json')


def record(path, relative):
    data = Path(path).read_bytes()
    return {'path': relative, 'bytes': len(data), 'sha256': sha256(data).hexdigest()}


def check(directory, image):
    path = (Path(directory) / image['path']).resolve()
    if Path(directory).resolve() not in path.parents or record(path, image['path']) != image:
        raise ValueError('Invalid source checksum or path: ' + image['path'])
    return path


class Bundle:
    def __init__(self, game, directory):
        self.game, self.directory, self.profiles = str(game), Path(directory), []
        self.directory.mkdir(parents=True)
        self.encoding = encoding_policy()
        self.encoding['sources'] = {}
        self.source_cache, self.encoded_cache = {}, {}

    def json(self, relative, value):
        path = self.directory / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n')

    def image(self, source, geometry=None):
        if geometry and (geometry['cell'] <= 0 or geometry['x'] < 0 or geometry['y'] < 0 or
                         geometry['x'] + geometry['cell'] > geometry['width'] or geometry['y'] + geometry['cell'] > geometry['height']):
            raise ValueError('Sprite cell is outside its image')
        source = Path(source).resolve()
        if source.suffix.lower() != '.png':
            raise ValueError('Import decoded original PNGs; do not recompress existing lossy WebP files')
        info = source.stat()
        stamp = (info.st_size, info.st_mtime_ns)
        if source in self.source_cache:
            previous, relative = self.source_cache[source]
            if previous != stamp:
                raise ValueError('Image source changed during import: ' + str(source))
        else:
            raw = source.read_bytes()
            if not raw.startswith(b'\x89PNG\r\n\x1a\n'):
                raise ValueError('Invalid PNG image source: ' + str(source))
            digest = sha256(raw).hexdigest()
            if digest not in self.encoded_cache:
                quality = self.encoding['qualityOverrides'].get(digest, self.encoding['quality'])
                encoded = encode_webp(source, quality=quality)
                relative = 'images/' + sha256(encoded).hexdigest() + '.webp'
                target = self.directory / relative
                target.parent.mkdir(exist_ok=True)
                target.write_bytes(encoded)
                self.encoded_cache[digest] = relative
                self.encoding['sources'][digest] = {'path': relative, 'quality': quality}
            relative = self.encoded_cache[digest]
            self.source_cache[source] = (stamp, relative)
        sprite = {'src': relative}
        if geometry:
            sprite.update({key: geometry[key] for key in ['cell', 'x', 'y', 'width', 'height']})
        return sprite

    def profile(self, identifier, content, locales, artwork, provenance, articles, extra=None):
        names = dict(PROFILES[self.game])
        if identifier not in names or identifier in [p['id'] for p in self.profiles] or articles <= 0:
            raise ValueError('Invalid or duplicate profile: ' + identifier)
        prefix = 'profiles/' + identifier + '/'
        normalized = {locale.replace('_', '-'): rows for locale, rows in locales.items()}
        required = set(REQUIRED_LOCALES[self.game])
        if len(normalized) != len(locales) or set(normalized) != required:
            raise ValueError('Invalid locales for profile: ' + identifier)
        self.json(prefix + 'content.json', content)
        self.json(prefix + 'artwork.json', artwork)
        self.json(prefix + 'provenance.json', provenance)
        for locale, rows in sorted(normalized.items()):
            self.json(prefix + 'locales/' + locale + '.json', rows)
        for name, value in (extra or {}).items():
            if name not in ['expressions.json', 'audit.json']:
                raise ValueError('Unexpected normalized profile file: ' + name)
            self.json(prefix + name, value)
        self.profiles.append({'id': identifier, 'name': names[identifier], 'articles': articles,
                              'locales': [{'id': locale, 'name': LOCALES[locale]} for locale in sorted(normalized)],
                              'status': 'pilot' if self.game == '5' else 'verified'})

    def finish(self):
        expected = [identifier for identifier, _ in PROFILES[self.game]]
        if [profile['id'] for profile in self.profiles] != expected:
            raise ValueError('Every game requires its complete ordered profile/Age set')
        files = [record(path, path.relative_to(self.directory).as_posix())
                 for path in sorted(self.directory.rglob('*')) if path.is_file() and path.name != '.DS_Store']
        self.json('manifest.json', {'schemaVersion': 2, 'game': self.game, 'profiles': self.profiles, 'files': files, 'imageEncoding': self.encoding})


def publish(game, destination, replace, populate):
    destination = Path(destination)
    if destination.exists() and not replace:
        raise ValueError(f'{destination} exists; use --replace to replace the complete game dataset')
    destination.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.dataset-', dir=destination.parent) as directory:
        builder = Bundle(game, Path(directory) / ('civ' + str(game)))
        populate(builder)
        builder.finish()
        # Import and build use the exact same schema/checksum validator.
        subprocess.run(['node', '--input-type=module', '-e',
                        "import {loadGameData} from './src/lib/game-data.ts'; loadGameData(process.argv[1],process.argv[2]);",
                        str(game), str(Path(directory).resolve())], cwd=ROOT, check=True)
        backup = Path(directory) / 'previous'
        if destination.exists():
            destination.rename(backup)
        try:
            builder.directory.rename(destination)
        except BaseException:
            if backup.exists():
                backup.rename(destination)
            raise
