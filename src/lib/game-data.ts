import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Game, Profile, Image } from '../app/model.ts';
import requiredLocales from './required-locales.json' with { type: 'json' };

export const gameProfiles = {
  '5': ['base', 'gods-and-kings', 'brave-new-world'],
  '6': ['standard', 'rise-and-fall', 'gathering-storm'],
  '7': ['antiquity', 'exploration', 'modern'],
} as const;
export type FileRecord = { path: string; bytes: number; sha256: string };
export type SourceImage = Omit<Image, 'src'> & { src: string };
export type Artwork = { chapters: Record<string, SourceImage>; icons: Record<string, { small: SourceImage; large: SourceImage }>; portraits: Record<string, SourceImage> };
export type ImageEncoding = { format: 'webp'; mode: 'lossy'; quality: number; qualityOverrides: Record<string, number>; sources: Record<string, { path: string; quality: number }> };
export type GameData = { directory: string; manifest: { schemaVersion: number; game: Game; profiles: Profile[]; files: FileRecord[]; imageEncoding: ImageEncoding }; files: Map<string, FileRecord> };
export const readJSON = <T = any>(file: string): T => JSON.parse(readFileSync(file, 'utf8'));

function isLossyWebP(bytes: Buffer) {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return false;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const type = bytes.toString('ascii', offset, offset + 4), size = bytes.readUInt32LE(offset + 4);
    if (offset + 8 + size > bytes.length) return false;
    if (type === 'VP8 ') return true;
    if (type === 'VP8L') return false;
    offset += 8 + size + size % 2;
  }
  return false;
}

export function loadGameData(game: Game, root = 'data'): GameData {
  const directory = join(root, 'civ' + game), manifestFile = join(directory, 'manifest.json');
  if (!existsSync(manifestFile)) throw new Error(`Missing Civilization ${game} dataset: ${manifestFile}. Import the complete game dataset before building.`);
  const manifest = readJSON<GameData['manifest']>(manifestFile);
  if (manifest.schemaVersion !== 2 || manifest.game !== game || !Array.isArray(manifest.files) || !Array.isArray(manifest.profiles) ||
      JSON.stringify(manifest.profiles.map(profile => profile.id)) !== JSON.stringify(gameProfiles[game])) throw new Error(`Invalid Civilization ${game} dataset manifest`);
  const encoding = manifest.imageEncoding;
  if (!encoding || encoding.format !== 'webp' || encoding.mode !== 'lossy' || !Number.isInteger(encoding.quality) || encoding.quality < 1 || encoding.quality > 100 || !encoding.qualityOverrides || !encoding.sources) throw new Error(`Invalid image encoding policy: Civilization ${game}`);
  for (const [source, quality] of Object.entries(encoding.qualityOverrides)) {
    if (!/^[a-f0-9]{64}$/.test(source) || !Number.isInteger(quality) || quality < encoding.quality || quality > 100) throw new Error(`Invalid image quality override: ${source}`);
  }
  const files = new Map<string, FileRecord>();
  const allowed = /^(?:images\/[a-f0-9]{64}\.webp|profiles\/[a-z0-9-]+\/(?:content|artwork|provenance|expressions|audit)\.json|profiles\/[a-z0-9-]+\/locales\/[a-z]{2,3}(?:-[A-Za-z0-9]+)*\.json)$/;
  for (const record of manifest.files) {
    if (!allowed.test(record.path) || files.has(record.path) || !Number.isSafeInteger(record.bytes) || record.bytes <= 0 || !/^[a-f0-9]{64}$/.test(record.sha256)) throw new Error(`Invalid dataset file record: ${record.path}`);
    const bytes = readFileSync(join(directory, record.path));
    if (bytes.length !== record.bytes || createHash('sha256').update(bytes).digest('hex') !== record.sha256) throw new Error(`Dataset checksum mismatch: civ${game}/${record.path}`);
    if (record.path.startsWith('images/') && record.path.split('/')[1].split('.')[0] !== record.sha256) throw new Error(`Image filename does not match checksum: ${record.path}`);
    if (record.path.startsWith('images/') && !isLossyWebP(bytes)) throw new Error(`Prepared artwork must be lossy WebP: ${record.path}`);
    files.set(record.path, record);
  }
  const encoded = new Set<string>();
  for (const [source, image] of Object.entries(encoding.sources)) {
    if (!/^[a-f0-9]{64}$/.test(source) || !image.path.startsWith('images/') || !files.has(image.path) || image.quality !== (encoding.qualityOverrides[source] ?? encoding.quality)) throw new Error(`Invalid image encoding provenance: ${source}`);
    encoded.add(image.path);
  }
  if ([...files.keys()].some(file => file.startsWith('images/') && !encoded.has(file))) throw new Error(`Missing image encoding provenance: Civilization ${game}`);
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory() || entry.name === '.DS_Store') continue;
    const relative = join(entry.parentPath, entry.name).slice(directory.length + 1).replaceAll('\\', '/');
    if (!entry.isFile() || relative !== 'manifest.json' && !files.has(relative)) throw new Error(`Unlisted dataset file: civ${game}/${relative}`);
  }
  const declared = new Set<string>();
  for (const profile of manifest.profiles) {
    if (!Number.isSafeInteger(profile.articles) || profile.articles <= 0 || !['pilot', 'verified'].includes(profile.status) || !Array.isArray(profile.locales) || !profile.locales.length) throw new Error(`Invalid profile metadata: ${game}/${profile.id}`);
    const locales = profile.locales.map(locale => locale.id);
    const required = requiredLocales[game];
    const declaredLocales = new Set(locales);
    if (locales.length !== required.length || !required.every(id => declaredLocales.has(id))) throw new Error(`Incomplete locale set: ${game}/${profile.id}`);
    const prefix = `profiles/${profile.id}/`;
    const localeFiles = new Set(required.map(locale => `locales/${locale}.json`));
    for (const name of ['content.json', 'artwork.json', 'provenance.json', ...(game === '6' ? ['expressions.json'] : []), ...localeFiles]) {
      if (!files.has(prefix + name)) throw new Error(`Missing dataset file: civ${game}/${prefix}${name}`);
    }
    for (const file of files.keys()) {
      if (!file.startsWith(prefix)) continue;
      const name = file.slice(prefix.length);
      if (name.startsWith('locales/') && !localeFiles.has(name)) throw new Error(`Unexpected locale file: civ${game}/${file}`);
      declared.add(file);
    }
    const artwork = readJSON<Artwork>(join(directory, prefix, 'artwork.json'));
    if (!artwork.chapters || !artwork.icons || !artwork.portraits) throw new Error(`Invalid artwork map: ${game}/${profile.id}`);
    const sprites = [...Object.values(artwork.chapters), ...Object.values(artwork.portraits), ...Object.values(artwork.icons).flatMap(variants => [variants.small, variants.large])];
    for (const sprite of sprites) {
      if (!sprite || !sprite.src.startsWith('images/') || !files.has(sprite.src)) throw new Error(`Missing registered artwork: ${game}/${profile.id}: ${sprite?.src}`);
      if (sprite.cell !== undefined && (![sprite.cell, sprite.x, sprite.y, sprite.width, sprite.height].every(Number.isSafeInteger) || sprite.cell <= 0 || sprite.x! < 0 || sprite.y! < 0 || sprite.x! + sprite.cell > sprite.width! || sprite.y! + sprite.cell > sprite.height!)) throw new Error(`Invalid sprite geometry: ${game}/${profile.id}: ${sprite.src}`);
    }
  }
  if ([...files.keys()].some(file => file.startsWith('profiles/') && !declared.has(file))) throw new Error(`Undeclared profile files in Civilization ${game}`);
  return { directory, manifest, files };
}

export function profileFile(data: GameData, profile: string, file: string) {
  const relative = `profiles/${profile}/${file}`;
  if (!data.files.has(relative)) throw new Error(`Missing registered profile file: ${relative}`);
  return resolve(data.directory, relative);
}
