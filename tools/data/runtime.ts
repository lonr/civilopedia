import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectRoot } from '../paths.ts';
import type { GameData, Artwork, SourceImage } from '../../src/lib/game-data.ts';
import type { Article, Catalog, Game, Profile, Image } from '../../src/app/model.ts';

export type Dataset = { game: Game; profile: Profile; catalogs: Catalog[]; articles: Map<string, Article>[]; sources: string[] };
export type Media = { url: string; source: string; bytes: number; sha256: string };
export const media = new Map<string, Media>();
const imageCache = new Map<string, Image>();
export const read = <T = any>(file: string): T => JSON.parse(readFileSync(file, 'utf8'));
export const readArtwork = (bundle: GameData, profile: string) => read<Artwork>(join(bundle.directory, 'profiles', profile, 'artwork.json'));

export function resetArtwork() {
  media.clear();
  imageCache.clear();
}

export function nativeImage(bundle: GameData, sprite: SourceImage | undefined): Image | undefined {
  if (!sprite) return;
  if (!bundle.files.has(sprite.src)) throw new Error(`Unregistered artwork: ${bundle.manifest.game}/${sprite.src}`);
  const source = resolve(bundle.directory, sprite.src), game = bundle.manifest.game;
  const key = game + ':' + source;
  if (!imageCache.has(key)) {
    const bytes = readFileSync(source), sha256 = createHash('sha256').update(bytes).digest('hex');
    const url = `/media/${game}/${sha256}.${source.split('.').at(-1)}`;
    media.set(url, { url, source, bytes: bytes.length, sha256 });
    imageCache.set(key, { src: url });
  }
  return { ...sprite, src: imageCache.get(key)!.src };
}

export function datasetSources(bundle: GameData, adapter: string, ...dependencies: string[]) {
  return [join(bundle.directory, 'manifest.json'), 'src/lib/game-data.ts',
    'tools/data/runtime.ts', 'tools/paths.ts', relative(projectRoot, fileURLToPath(adapter)), ...dependencies];
}
