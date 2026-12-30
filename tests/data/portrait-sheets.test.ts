import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { preparePortraits } from '../../tools/data/portrait-sheets.ts';
import type { Dataset, Media } from '../../tools/data/runtime.ts';
import type { Image } from '../../src/app/model.ts';

test('Civ V keeps small native sheets and individual portraits, and Civ VII Units keep native artwork', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'civilopedia-small-portraits-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const media = new Map<string, Media>();
  async function image(game: string, width: number) {
    const bytes = await sharp({ create: { width, height: 128, channels: 4, background: '#227799' } })
      .webp({ lossless: true }).toBuffer();
    assert.ok(bytes.length < 32 * 1024);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const url = '/media/' + game + '/' + sha256 + '.webp';
    const source = join(dir, game + '-' + sha256 + '.webp');
    writeFileSync(source, bytes);
    media.set(url, { url, source, sha256, bytes: bytes.length });
    return width === 128 ? { src: url } : { src: url, x: 128, y: 0, cell: 128, width, height: 128 };
  }
  function dataset(game: string, portraits: Image[]) {
    const items = portraits.map((portrait, i) => ({ path: 'units/' + i, portrait }));
    const articles = new Map(items.map(({ path, portrait }) => [path, { path, portrait, icons: {}, facts: [] }]));
    return { game, profile: { id: 'base' }, catalogs: [{ locale: 'en-US', sections: [{ id: 'units', items }] }],
      articles: [articles] } as unknown as Dataset;
  }
  const originals = [await image('5', 256), await image('5', 128)];
  const v = dataset('5', originals);
  const vii = dataset('7', [await image('7', 256)]);
  const unchanged = structuredClone(vii);
  const output = await preparePortraits([v, vii], media);
  assert.deepEqual(vii, unchanged);
  for (const [url, file] of media) assert.equal(output.get(url), file);
  assert.equal(output.size, media.size + 1);
  for (const [index, item] of v.catalogs[0].sections[0].items.entries()) {
    assert.deepEqual(v.articles[0].get(item.path)?.portrait, originals[index]);
    assert.equal(item.portrait?.cell, 80);
    assert.equal(item.portrait.x, 80 * index);
    assert.ok(output.has(item.portrait.src) && !media.has(item.portrait.src));
  }
});

test('Civ VII thumbnails stay within the selected chapters even when artwork is shared', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'civilopedia-vii-portraits-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const data = await sharp({ create: { width: 160, height: 128, channels: 4, background: '#227799' } }).webp().toBuffer();
  const source = join(dir, 'portrait.webp');
  writeFileSync(source, data);
  const sha256 = createHash('sha256').update(data).digest('hex');
  const url = '/media/7/' + sha256 + '.webp';
  const media = new Map([[url, { url, source, sha256, bytes: data.length }]]);
  const portrait = { src: url };
  const sections = ['units', 'buildings', 'wonders', 'improvements', 'technologies'].map(id => ({
    id, icon: portrait, items: [{ path: id + '/one', portrait }, { path: id + '/two' }],
  }));
  const datasets = ['antiquity', 'exploration'].map(id => ({
    game: '7', profile: { id }, catalogs: [{ locale: 'en-US', sections: structuredClone(sections) }],
    articles: [new Map(sections.flatMap(section => section.items.map(item => [item.path, {
      ...item, icons: { shared: portrait }, portraitChoices: [portrait], facts: [],
    }] as const)))],
  })) as unknown as Dataset[];
  const before = structuredClone(datasets);
  const output = await preparePortraits(datasets, media);
  assert.equal(output.get(url), media.get(url));
  assert.equal(output.size, 2);
  const thumbnail = datasets[0].catalogs[0].sections[1].items[0].portrait!;
  assert.equal(thumbnail.cell, 64);
  assert.ok(output.has(thumbnail.src) && thumbnail.src !== url);
  for (const [i, dataset] of datasets.entries()) {
    assert.deepEqual(dataset.articles, before[i].articles);
    for (const section of dataset.catalogs[0].sections) {
      assert.deepEqual(section.icon, portrait);
      const native = section.id === 'units' || section.id === 'technologies';
      assert.deepEqual(section.items[0].portrait, native ? portrait : thumbnail);
      assert.equal(section.items[1].portrait, undefined);
    }
  }
});

test('artwork groups follow chapter order across languages, preserving native crops and sharing thumbnails', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'civilopedia-portrait-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  // Each source cell has a distinct shade. Vary the alpha edges so the WebP is large enough to split.
  const cell = 128, width = cell * 16;
  const raw = Buffer.alloc(width * cell * 4);
  let noise = 42;
  for (let i = 0; i < width * cell; i++) {
    const col = (i % width) % cell;
    const shade = Math.floor((i % width) / cell) * 15;
    noise = (Math.imul(noise, 1664525) + 1013904223) >>> 0;
    const alpha = col < 32 ? noise >>> 24 : 255;
    raw.writeUInt32BE(shade * 0x01010100 + alpha, i * 4);
  }
  const bytes = await sharp(raw, { raw: { width, height: cell, channels: 4 } }).webp({ lossless: true }).toBuffer();
  assert.ok(bytes.length > 32 * 1024);
  const source = join(dir, 'input.webp');
  writeFileSync(source, bytes);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  const url = '/media/6/' + sha256 + '.webp';
  const media = new Map([[url, { url, source, sha256, bytes: bytes.length }]]);
  const original = (i: number) => ({ src: url, x: cell * i, y: 0, cell, width, height: cell });
  const items = Array.from({ length: 15 }, (_, i) => ({ path: 'units/' + i, portrait: original(14 - i) }));
  const catalogs = ['fr-FR', 'en-US'].map(locale => ({ locale, sections: [
    { id: 'units', items: structuredClone(locale === 'en-US' ? items : items.toReversed()) },
  ] }));
  const articles = catalogs.map(() => new Map(items.map(({ path, portrait }) => [path, {
    path, portrait, icons: { shared: original(14) }, portraitChoices: [portrait],
    facts: [{ rows: [{ images: [original(15)], links: [{ image: original(14) }] }] }],
  }])));
  const dataset = { game: '6', profile: { id: 'standard' }, catalogs, articles } as unknown as Dataset;
  const output = await preparePortraits([dataset], media);
  assert.ok(!output.has(url) && media.has(url));
  const en = catalogs[1].sections[0].items.map(i => i.portrait);
  assert.deepEqual(catalogs[0].sections[0].items.map(i => i.portrait).reverse(), en);
  assert.equal(en[0].src, en[11].src);
  assert.notEqual(en[0].src, en[12].src);
  assert.equal(en[0].cell, 64);
  const first = articles[1].get('units/0')!;
  assert.equal(first.portrait.cell, cell);
  assert.equal(first.portrait.src, articles[1].get('units/3')!.portrait.src);
  assert.notEqual(first.portrait.src, articles[1].get('units/4')!.portrait.src);
  assert.deepEqual(first.portraitChoices[0], first.portrait);
  assert.deepEqual(first.icons.shared, en[0]);
  assert.deepEqual(first.facts[0].rows[0].links[0].image, en[0]);
  assert.ok(output.has(first.facts[0].rows[0].images[0].src));
  async function checkCrop(image: Image, shade: number) {
    const file = output.get(image.src);
    assert.ok(file && 'data' in file);
    assert.equal(createHash('sha256').update(file.data).digest('hex'), file.sha256);
    const { data, info } = await sharp(file.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    assert.deepEqual([info.width, info.height], [image.width, image.height]);
    const middle = image.cell! / 2;
    const offset = 4 * (info.width * (image.y! + middle) + image.x! + middle);
    assert.ok(Math.abs(data[offset] - shade) < 5 && data[offset + 3] === 255);
  }
  for (const i of [0, 3, 11, 12, 14]) {
    await checkCrop(en[i], (14 - i) * 15);
    await checkCrop(articles[1].get('units/' + i)!.portrait, (14 - i) * 15);
  }
});
