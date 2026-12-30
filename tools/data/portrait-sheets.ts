import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import type { Article, Catalog, Game, Image } from '../../src/app/model.ts';
import type { Dataset, Media } from './runtime.ts';

type Output = Media | (Omit<Media, 'source'> & { data: Buffer });
type Tile = { original: Image; chapter: string; profiles: Set<string>; detail?: Image; thumbnail?: Image; pixels?: Buffer };

const key = (image: Image) => [image.src, image.x, image.y, image.cell].join(':');
const viiThumbnailChapters = new Set(['buildings', 'wonders', 'improvements']);

// Small references on an article can use the same atlas as a main portrait.
// Leaving one of these untouched would still fetch the original atlas.
function mapSmallImages(article: Article, map: (image: Image) => Image) {
  for (const name in article.icons) article.icons[name] = map(article.icons[name]);
  for (const group of article.facts) for (const row of group.rows) {
    if (row.images) for (const [i, image] of row.images.entries()) row.images[i] = map(image);
    for (const link of row.links ?? []) if (link.image) link.image = map(link.image);
  }
}

function groupBy<T>(items: Iterable<T>, group: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = group(item);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(item);
  }
  return groups.values();
}

async function encode(game: Game, batch: Tile[], tier: 'detail' | 'thumbnail', output: Map<string, Output>) {
  const small = tier === 'thumbnail';
  const cell = small ? (game === '5' ? 80 : 64) : batch[0].original.cell!;
  const columns = Math.min(small ? 4 : 2, batch.length);
  const width = columns * cell, height = Math.ceil(batch.length / columns) * cell;
  const sheet = Buffer.alloc(width * height * 4);
  for (const [i, tile] of batch.entries()) {
    const x = (i % columns) * cell, y = Math.floor(i / columns) * cell;
    let pixels = tile.pixels!;
    if (small) {
      // Resize each isolated crop so neighboring colors cannot bleed across cells.
      const native = tile.original.cell;
      const input = native ? sharp(pixels, { raw: { width: native, height: native, channels: 4 } }) : sharp(pixels);
      pixels = await input.resize(cell, cell, { fit: 'contain', background: '#00000000' }).ensureAlpha().raw().toBuffer();
    }
    for (let row = 0; row < cell; row++) {
      pixels.copy(sheet, ((row + y) * width + x) * 4, row * cell * 4, (row + 1) * cell * 4);
    }
    tile[tier] = { src: '', cell, x, y, width, height };
  }
  const data = await sharp(sheet, { raw: { width, height, channels: 4 } })
    .webp({ quality: small ? 80 : 85, alphaQuality: 100, effort: 5 }).toBuffer();
  const sha256 = createHash('sha256').update(data).digest('hex');
  const url = '/media/' + game + '/' + sha256 + '.webp';
  output.set(url, { url, sha256, bytes: data.length, data });
  for (const tile of batch) tile[tier]!.src = url;
}

async function pack(game: Game, datasets: Dataset[], sources: Map<string, Media>, output: Map<string, Output>) {
  // Select by chapter even when the same image occurs elsewhere in the catalog.
  const sections = (catalog: Catalog) => game === '7'
    ? catalog.sections.filter(section => viiThumbnailChapters.has(section.id))
    : catalog.sections;
  const tiles = new Map<string, Tile>();
  const repacked = new Set<string>();
  function register(image: Image, chapter: string, profile: string) {
    const id = key(image);
    const tile = tiles.get(id);
    if (tile) {
      tile.profiles.add(profile);
      return;
    }
    // Isolated portraits and already small sheets can keep their exact original bytes.
    const split = game !== '7' && image.cell && (image.width !== image.cell || image.height !== image.cell)
      && sources.get(image.src)!.bytes > 32 * 1024;
    if (split) repacked.add(image.src);
    tiles.set(id, { original: image, chapter, profiles: new Set([profile]), detail: split ? undefined : image });
  }

  // English reading order gives shared crops one stable address across locales.
  for (const dataset of datasets) {
    const catalogs = [...dataset.catalogs].sort((a, b) => Number(b.locale === 'en-US') - Number(a.locale === 'en-US'));
    for (const catalog of catalogs) for (const section of sections(catalog)) for (const item of section.items) {
      if (item.portrait) register(item.portrait, section.id, dataset.profile.id);
    }
  }
  if (game !== '7') {
    for (const dataset of datasets) for (const articles of dataset.articles) for (const article of articles.values()) {
      for (const choice of article.portraitChoices ?? []) register(choice, article.path.split('/')[0], dataset.profile.id);
    }
  }
  // Some sheets also contain icons without a corresponding article. Only
  // those crops need an extra thumbnail, never a full-size detail image.
  const details = [...tiles.values()].filter(tile => !tile.detail);
  if (repacked.size) {
    for (const dataset of datasets) for (const articles of dataset.articles) for (const article of articles.values()) {
      mapSmallImages(article, image => {
        if (repacked.has(image.src) && !tiles.has(key(image))) register(image, 'icons', dataset.profile.id);
        return image;
      });
    }
  }

  // Decode large sources once, releasing each raster after taking its crops.
  for (const sameSource of groupBy(tiles.values(), tile => tile.original.cell ? tile.original.src : key(tile.original))) {
    const file = sources.get(sameSource[0].original.src)!;
    if (!sameSource[0].original.cell) {
      sameSource[0].pixels = readFileSync(file.source);
      continue;
    }
    const { data, info } = await sharp(file.source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const tile of sameSource) {
      const { cell, x, y, width, height } = tile.original;
      if (!cell || width !== info.width || height !== info.height) throw new Error('Wrong atlas dimensions: ' + file.url);
      const pixels = Buffer.alloc(cell * cell * 4);
      for (let row = 0; row < cell; row++) {
        const offset = ((row + y!) * width + x!) * 4;
        data.copy(pixels, row * cell * 4, offset, offset + cell * 4);
      }
      tile.pixels = pixels;
    }
  }

  for (const tier of ['detail', 'thumbnail'] as const) {
    const size = tier === 'detail' ? 4 : 12;
    // Group detail sheets by edition membership as well so saving the base
    // edition doesn't download expansion-only portraits alongside shared ones.
    const groups = groupBy(tier === 'detail' ? details : tiles.values(),
      tile => tier === 'detail' ? [tile.chapter, tile.original.cell, ...tile.profiles].join('/') : tile.chapter);
    const batches: Tile[][] = [];
    for (const group of groups) for (let i = 0; i < group.length; i += size) batches.push(group.slice(i, i + size));
    for (let i = 0; i < batches.length; i += 4) {
      await Promise.all(batches.slice(i, i + 4).map(batch => encode(game, batch, tier, output)));
    }
  }
  for (const url of repacked) output.delete(url);
  const detail = (image: Image) => tiles.get(key(image))!.detail!;
  const thumbnail = (image: Image) => tiles.get(key(image))?.thumbnail ?? image;
  for (const dataset of datasets) for (const [index, catalog] of dataset.catalogs.entries()) {
    for (const section of sections(catalog)) for (const item of section.items) {
      if (item.portrait) item.portrait = thumbnail(item.portrait);
      if (game === '7') continue; // Full portraits and inline art keep their native files.
      const article = dataset.articles[index].get(item.path)!;
      if (article.portrait) article.portrait = detail(article.portrait);
      if (article.portraitChoices) article.portraitChoices = article.portraitChoices.map(detail);
      mapSmallImages(article, thumbnail);
    }
  }
}

/** Derive delivery assets from validated native images, leaving the source datasets untouched. */
export async function preparePortraits(datasets: Dataset[], sources: Map<string, Media>) {
  const output = new Map<string, Output>(sources);
  for (const game of ['5', '6', '7'] as const) {
    const profiles = datasets.filter(dataset => dataset.game === game);
    // Pack V and VI from the most complete edition, VII in chronological Age order.
    if (game !== '7') profiles.reverse();
    if (profiles.length) await pack(game, profiles, sources, output);
  }
  return output;
}
