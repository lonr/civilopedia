import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectRoot } from '../paths.ts';
import type { GameData, Artwork, SourceImage } from '../../src/lib/game-data.ts';
import type { Article, Catalog, Game, Profile, Image } from '../../src/app/model.ts';

export type Dataset = { game: Game; profile: Profile; catalogs: Catalog[]; articles: Map<string, Article>[]; sources: string[] };
export type Media = { url: string; source: string; bytes: number; sha256: string };
export const media = new Map<string, Media>();
export const read = <T = any>(file: string): T => JSON.parse(readFileSync(file, 'utf8'));
export const readArtwork = (bundle: GameData, profile: string) => read<Artwork>(join(bundle.directory, 'profiles', profile, 'artwork.json'));

export function nativeImage(bundle: GameData, sprite: SourceImage | undefined): Image | undefined {
  if (!sprite) return;
  const file = bundle.files.get(sprite.src);
  if (!file) throw new Error(`Unregistered artwork: ${bundle.manifest.game}/${sprite.src}`);
  const { bytes, sha256 } = file;
  const url = `/media/${bundle.manifest.game}/${sha256}.webp`;
  if (!media.has(url)) media.set(url, { url, source: resolve(bundle.directory, file.path), bytes, sha256 });
  return { ...sprite, src: url };
}

export function datasetSources(bundle: GameData, adapter: string, ...dependencies: string[]) {
  return [join(bundle.directory, 'manifest.json'), 'src/lib/game-data.ts',
    'tools/data/runtime.ts', 'tools/paths.ts', relative(projectRoot, fileURLToPath(adapter)), ...dependencies];
}
